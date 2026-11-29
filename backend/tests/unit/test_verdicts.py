"""Best Response persistence: flag, ownership, latest-wins, clear, anonymize."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from fastapi import status
from sqlalchemy import inspect, text

from app.config.settings import Settings, settings
from app.models import ComparisonVerdict, Conversation, ConversationMessage, User
from app.services import verdict_rate_limit
from app.services.verdict_category import cheap_category
from app.services.verdict_tokens import (
    attach_verdict_metadata,
    comparison_id_for,
    decode_verdict_token,
    mint_verdict_token,
)
from tests.factories import DEFAULT_TEST_PASSWORD, create_free_user

pytestmark = pytest.mark.unit

REPO_ROOT = Path(__file__).resolve().parents[3]
MODEL_A = "openai/alpha"
MODEL_B = "openai/beta"
MODEL_C = "openai/gamma"


@pytest.fixture
def verdicts_on(monkeypatch):
    monkeypatch.setattr(settings, "verdict_v2_enabled", True)
    verdict_rate_limit.reset_verdict_rate_limits()
    yield
    verdict_rate_limit.reset_verdict_rate_limits()


def _enable_sqlite_fks(db_session) -> None:
    db_session.execute(text("PRAGMA foreign_keys=ON"))
    db_session.commit()


def _conversation(db_session, user, prompt: str = "Write a python function") -> Conversation:
    conversation = Conversation(
        user_id=user.id,
        input_data=prompt,
        models_used=json.dumps([MODEL_A, MODEL_B]),
        conversation_type="comparison",
    )
    db_session.add(conversation)
    db_session.commit()
    db_session.refresh(conversation)
    return conversation


def _add_turn(db_session, conversation: Conversation, prompt: str, replies: dict[str, str]) -> None:
    db_session.add(
        ConversationMessage(
            conversation_id=conversation.id,
            role="user",
            content=prompt,
            model_id=None,
            success=True,
        )
    )
    for model_id, content in replies.items():
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="assistant",
                content=content,
                model_id=model_id,
                success=not content.startswith("Error:"),
            )
        )
    db_session.commit()


def _put(client, conversation_id: int, turn_index: int, winner: str | None, **extra):
    body = {
        "conversation_id": conversation_id,
        "turn_index": turn_index,
        "winner_model_id": winner,
        **extra,
    }
    return client.put("/api/verdicts", json=body)


def _rows(db_session, conversation_id: int) -> list[ComparisonVerdict]:
    return (
        db_session.query(ComparisonVerdict)
        .filter(ComparisonVerdict.conversation_id == conversation_id)
        .order_by(ComparisonVerdict.turn_index)
        .all()
    )


class TestVerdictFlag:
    def test_endpoints_404_when_flag_off(self, client):
        assert settings.verdict_v2_enabled is False
        put = client.put(
            "/api/verdicts",
            json={"conversation_id": 1, "turn_index": 0, "winner_model_id": MODEL_A},
        )
        assert put.status_code == status.HTTP_404_NOT_FOUND
        get = client.get("/api/verdicts/abb24325-7889-c4c5-2b90-3281a08d102c")
        assert get.status_code == status.HTTP_404_NOT_FOUND

    def test_setting_defaults_off(self):
        assert Settings.model_fields["verdict_v2_enabled"].default is False

    def test_complete_metadata_omits_token_when_flag_off(self):
        metadata: dict = {}
        attach_verdict_metadata(
            metadata,
            results={MODEL_A: "one", MODEL_B: "two"},
            images={},
            conversation_id=1,
            turn_index=0,
            prompt="Write a python function",
        )
        assert "verdict_token" not in metadata
        assert "comparison_id" not in metadata

    def test_complete_metadata_includes_token_when_flag_on(self, verdicts_on):
        metadata: dict = {}
        attach_verdict_metadata(
            metadata,
            results={MODEL_A: "one", MODEL_B: "two", "openai/bad": "Error: no"},
            images={},
            conversation_id=12,
            turn_index=0,
            prompt="Write a python function",
        )
        assert metadata["comparison_id"] == comparison_id_for(12, 0)
        payload = decode_verdict_token(metadata["verdict_token"])
        assert payload["models"] == [MODEL_A, MODEL_B]
        assert payload["category"] == "coding"
        assert "prompt" not in payload
        assert payload["conversation_id"] == 12

    def test_single_success_does_not_mint_a_token(self, verdicts_on):
        metadata: dict = {}
        attach_verdict_metadata(
            metadata,
            results={MODEL_A: "only"},
            images={},
            conversation_id=1,
            turn_index=0,
            prompt="hello",
        )
        assert metadata == {}


class TestVerdictUpsertAndHistory:
    def test_upsert_clear_and_history_restore(self, verdicts_on, authenticated_client, db_session):
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})

        first = _put(client, conversation.id, 0, MODEL_A)
        assert first.status_code == status.HTTP_200_OK
        body = first.json()
        assert body["winner_model_id"] == MODEL_A
        assert body["counts_for_ranking"] is True
        assert body["is_anonymous"] is False
        assert body["selection_changes"] == 0
        assert body["category"] == "coding"
        assert body["category_source"] == "heuristic"
        assert body["comparison_id"] == comparison_id_for(conversation.id, 0)

        again = _put(client, conversation.id, 0, MODEL_A)
        assert again.status_code == status.HTTP_200_OK
        assert again.json()["selection_changes"] == 0

        switched = _put(client, conversation.id, 0, MODEL_B)
        assert switched.status_code == status.HTTP_200_OK
        assert switched.json()["winner_model_id"] == MODEL_B
        assert switched.json()["selection_changes"] == 1
        assert len(_rows(db_session, conversation.id)) == 1

        restored = client.get(f"/api/verdicts/{body['comparison_id']}")
        assert restored.status_code == status.HTTP_200_OK
        assert restored.json()["winner_model_id"] == MODEL_B

        cleared = _put(client, conversation.id, 0, None)
        assert cleared.status_code == status.HTTP_200_OK
        assert cleared.json()["winner_model_id"] is None
        assert cleared.json()["counts_for_ranking"] is False
        assert cleared.json()["selection_changes"] == 2
        assert (
            client.get(f"/api/verdicts/{body['comparison_id']}").json()["winner_model_id"] is None
        )

    def test_reopen_history_continue_and_latest_pick_replaces_old(
        self, verdicts_on, authenticated_client, db_session
    ):
        """Continuing a saved conversation and picking again replaces the counted vote.

        The older turn keeps its highlight for restore. Only the latest turn's
        pick counts, and clearing that latest pick does not resurrect the old one.
        """
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user, prompt="Write a python function")
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})

        first = _put(client, conversation.id, 0, MODEL_A)
        assert first.status_code == status.HTTP_200_OK
        first_id = first.json()["comparison_id"]

        # Reopen from history: GET restores the stored highlight.
        reopened = client.get(f"/api/verdicts/{first_id}")
        assert reopened.status_code == status.HTTP_200_OK
        assert reopened.json()["winner_model_id"] == MODEL_A
        assert reopened.json()["counts_for_ranking"] is True

        # Continue the conversation with a new turn and pick a different model.
        _add_turn(
            db_session,
            conversation,
            "Now compare them",
            {MODEL_A: "A2", MODEL_B: "B2"},
        )
        second = _put(client, conversation.id, 1, MODEL_B)
        assert second.status_code == status.HTTP_200_OK
        second_body = second.json()
        assert second_body["winner_model_id"] == MODEL_B
        assert second_body["counts_for_ranking"] is True
        assert second_body["comparison_id"] != first_id

        db_session.expire_all()
        stored = _rows(db_session, conversation.id)
        assert [row.turn_index for row in stored] == [0, 1]
        assert stored[0].winner_model_id == MODEL_A
        assert stored[0].counts_for_ranking is False
        assert stored[1].winner_model_id == MODEL_B
        assert stored[1].counts_for_ranking is True

        # The old turn still restores its own highlight.
        assert client.get(f"/api/verdicts/{first_id}").json()["winner_model_id"] == MODEL_A
        # The continued turn restores the replacement pick.
        assert (
            client.get(f"/api/verdicts/{second_body['comparison_id']}").json()["winner_model_id"]
            == MODEL_B
        )

        counted = [row for row in stored if row.counts_for_ranking]
        assert len(counted) == 1
        assert counted[0].winner_model_id == MODEL_B

        cleared = _put(client, conversation.id, 1, None)
        assert cleared.status_code == status.HTTP_200_OK
        db_session.expire_all()
        after_clear = _rows(db_session, conversation.id)
        assert after_clear[0].winner_model_id == MODEL_A
        assert after_clear[0].counts_for_ranking is False
        assert after_clear[1].winner_model_id is None
        assert after_clear[1].counts_for_ranking is False
        assert not any(row.counts_for_ranking for row in after_clear)

    def test_model_must_belong_to_the_turn(self, verdicts_on, authenticated_client, db_session):
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user, prompt="hello there")
        _add_turn(
            db_session,
            conversation,
            "hello there",
            {MODEL_A: "A", MODEL_B: "Error: failed", MODEL_C: "C"},
        )
        missing = _put(client, conversation.id, 0, "openai/not-in-turn")
        assert missing.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
        failed = _put(client, conversation.id, 0, MODEL_B)
        assert failed.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
        wrong_turn = _put(client, conversation.id, 3, MODEL_A)
        assert wrong_turn.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
        ok = _put(client, conversation.id, 0, MODEL_C)
        assert ok.status_code == status.HTTP_200_OK
        assert ok.json()["category"] is None

    def test_image_only_success_counts(self, verdicts_on, authenticated_client, db_session):
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user, prompt="draw a cat")
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="user",
                content="draw a cat",
                success=True,
            )
        )
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="assistant",
                content="",
                model_id=MODEL_A,
                success=True,
                images=json.dumps(["https://example.com/a.png"]),
            )
        )
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="assistant",
                content="caption",
                model_id=MODEL_B,
                success=True,
            )
        )
        db_session.commit()
        response = _put(client, conversation.id, 0, MODEL_A)
        assert response.status_code == status.HTTP_200_OK
        assert response.json()["category"] == "image-generation"


class TestVerdictOwnership:
    def test_registered_user_cannot_read_or_write_someone_elses_vote(
        self, verdicts_on, authenticated_client, db_session
    ):
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})
        saved = _put(client, conversation.id, 0, MODEL_A)
        comparison_id = saved.json()["comparison_id"]

        other = create_free_user(db_session, email="other-verdict@example.com")
        login = client.post(
            "/api/auth/login",
            json={"email": other.email, "password": DEFAULT_TEST_PASSWORD},
        )
        assert login.status_code == status.HTTP_200_OK
        other_headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        assert (
            client.get(f"/api/verdicts/{comparison_id}", headers=other_headers).status_code
            == status.HTTP_404_NOT_FOUND
        )
        stolen = client.put(
            "/api/verdicts",
            headers=other_headers,
            json={"conversation_id": conversation.id, "turn_index": 0, "winner_model_id": MODEL_B},
        )
        assert stolen.status_code == status.HTTP_404_NOT_FOUND
        db_session.expire_all()
        row = db_session.query(ComparisonVerdict).one()
        assert row.user_id == user.id
        assert row.winner_model_id == MODEL_A

    def test_anonymous_vote_is_stored_and_not_counted(self, verdicts_on, client, db_session):
        token = mint_verdict_token(
            comparison_id=comparison_id_for(99, 0),
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category="coding",
        )
        anon = "anon-token-value-0001"
        saved = client.put(
            "/api/verdicts",
            json={"verdict_token": token, "winner_model_id": MODEL_A, "anon_token": anon},
        )
        assert saved.status_code == status.HTTP_200_OK
        body = saved.json()
        assert body["is_anonymous"] is True
        assert body["counts_for_ranking"] is False
        assert body["conversation_id"] is None
        assert body["winner_model_id"] == MODEL_A

        row = db_session.query(ComparisonVerdict).one()
        assert row.user_id is None
        assert row.is_anonymous is True
        assert row.voter_weight == 0.0
        assert anon not in (row.anon_key or "")
        assert anon not in row.voter_key

        restored = client.get(
            f"/api/verdicts/{body['comparison_id']}",
            headers={"X-Verdict-Anon-Token": anon},
        )
        assert restored.status_code == status.HTTP_200_OK
        assert restored.json()["winner_model_id"] == MODEL_A

        other = client.get(
            f"/api/verdicts/{body['comparison_id']}",
            headers={"X-Verdict-Anon-Token": "someone-else-token-22"},
        )
        assert other.status_code == status.HTTP_404_NOT_FOUND

        unauthenticated = client.get(f"/api/verdicts/{body['comparison_id']}")
        assert unauthenticated.status_code == status.HTTP_404_NOT_FOUND

    def test_anonymous_cannot_attach_a_vote_to_a_conversation(self, verdicts_on, client):
        response = client.put(
            "/api/verdicts",
            json={"conversation_id": 1, "turn_index": 0, "winner_model_id": MODEL_A},
        )
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_tampered_and_expired_tokens_rejected(self, verdicts_on, client):
        token = mint_verdict_token(
            comparison_id=comparison_id_for(1, 0),
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category="coding",
        )
        body, signature = token.split(".", 1)
        tampered = client.put(
            "/api/verdicts",
            json={
                "verdict_token": f"{body}.{signature[:-1]}{'0' if signature[-1] != '0' else '1'}",
                "winner_model_id": MODEL_A,
                "anon_token": "anon-token-value-0001",
            },
        )
        assert tampered.status_code == status.HTTP_400_BAD_REQUEST

        expired = mint_verdict_token(
            comparison_id=comparison_id_for(1, 0),
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category=None,
            ttl_seconds=-10,
        )
        stale = client.put(
            "/api/verdicts",
            json={
                "verdict_token": expired,
                "winner_model_id": MODEL_A,
                "anon_token": "anon-token-value-0001",
            },
        )
        assert stale.status_code == status.HTTP_400_BAD_REQUEST
        assert "expired" in stale.json()["detail"].lower()

    def test_anonymous_model_must_be_in_the_token(self, verdicts_on, client):
        token = mint_verdict_token(
            comparison_id=comparison_id_for(3, 1),
            conversation_id=None,
            turn_index=1,
            models=[MODEL_A, MODEL_B],
            category=None,
        )
        response = client.put(
            "/api/verdicts",
            json={
                "verdict_token": token,
                "winner_model_id": MODEL_C,
                "anon_token": "anon-token-value-0001",
            },
        )
        assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

    def test_anonymous_clear_removes_the_counted_pick(self, verdicts_on, client, db_session):
        token = mint_verdict_token(
            comparison_id=comparison_id_for(4, 0),
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category="writing",
        )
        anon = "anon-token-value-0001"
        client.put(
            "/api/verdicts",
            json={"verdict_token": token, "winner_model_id": MODEL_A, "anon_token": anon},
        )
        cleared = client.put(
            "/api/verdicts",
            json={"verdict_token": token, "winner_model_id": None, "anon_token": anon},
        )
        assert cleared.status_code == status.HTTP_200_OK
        assert cleared.json()["winner_model_id"] is None
        assert cleared.json()["counts_for_ranking"] is False
        row = db_session.query(ComparisonVerdict).one()
        assert row.winner_model_id is None
        assert row.is_anonymous is True


class TestVerdictRateLimit:
    def test_write_limit(self, verdicts_on, authenticated_client, db_session, monkeypatch):
        monkeypatch.setattr(verdict_rate_limit, "WRITES_PER_MINUTE", 2)
        monkeypatch.setattr(verdict_rate_limit, "WRITES_PER_DAY", 100)
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})
        assert _put(client, conversation.id, 0, MODEL_A).status_code == status.HTTP_200_OK
        assert _put(client, conversation.id, 0, MODEL_B).status_code == status.HTTP_200_OK
        blocked = _put(client, conversation.id, 0, MODEL_A)
        assert blocked.status_code == status.HTTP_429_TOO_MANY_REQUESTS


class TestVerdictDeletion:
    def test_account_deletion_anonymizes_votes(self, verdicts_on, authenticated_client, db_session):
        _enable_sqlite_fks(db_session)
        client, user, _access, _refresh = authenticated_client
        user_id = user.id
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})
        saved = _put(client, conversation.id, 0, MODEL_A)
        assert saved.status_code == status.HTTP_200_OK
        verdict_id = db_session.query(ComparisonVerdict).one().id

        deleted = client.delete("/api/auth/delete-account")
        assert deleted.status_code == status.HTTP_200_OK

        db_session.expire_all()
        row = db_session.get(ComparisonVerdict, verdict_id)
        assert row is not None
        assert row.user_id is None
        assert row.winner_model_id == MODEL_A
        assert row.voter_key == f"deleted:{verdict_id}"
        assert db_session.get(User, user_id) is None

    def test_conversation_delete_keeps_the_vote(
        self, verdicts_on, authenticated_client, db_session
    ):
        _enable_sqlite_fks(db_session)
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})
        assert _put(client, conversation.id, 0, MODEL_A).status_code == status.HTTP_200_OK
        verdict_id = db_session.query(ComparisonVerdict).one().id

        db_session.delete(conversation)
        db_session.commit()
        db_session.expire_all()
        row = db_session.get(ComparisonVerdict, verdict_id)
        assert row is not None
        assert row.conversation_id is None
        assert row.winner_model_id == MODEL_A
        assert row.user_id == user.id

    def test_foreign_keys_set_null(self, db_session):
        fks = inspect(db_session.bind).get_foreign_keys("comparison_verdicts")
        by_column = {
            tuple(fk["constrained_columns"]): fk.get("options", {}).get("ondelete") for fk in fks
        }
        assert by_column[("user_id",)] == "SET NULL"
        assert by_column[("conversation_id",)] == "SET NULL"


class TestVerdictCategoryAndProdGuard:
    def test_cheap_category_never_returns_attribute_buckets(self):
        assert cheap_category("Write a python function") == "coding"
        assert cheap_category("draw a cat") == "image-generation"
        assert cheap_category("hello there") is None
        assert cheap_category("what is the cheapest model") is None
        assert cheap_category("I need the fastest reply") is None
        assert cheap_category("cheap python code") == "coding"
        assert cheap_category(None) is None
        assert cheap_category("   ") is None

    def test_comparison_id_matches_the_frontend_vector(self):
        assert comparison_id_for(12, 0) == "abb24325-7889-c4c5-2b90-3281a08d102c"

    def test_prod_configs_do_not_enable_verdict_flags(self):
        files = [
            REPO_ROOT / "docker-compose.prod.yml",
            REPO_ROOT / "docker-compose.ssl.yml",
            REPO_ROOT / "deploy-production.sh",
        ]
        assignment = re.compile(
            r"(?i)\b(VERDICT_V2_ENABLED|VITE_ENABLE_VERDICT_PANEL)\s*[:=]\s*['\"]?(true|1|yes)\b"
        )
        for path in files:
            assert path.is_file(), path
            for line_number, line in enumerate(path.read_text().splitlines(), start=1):
                code = "" if line.lstrip().startswith("#") else line.split("#", 1)[0]
                assert assignment.search(code) is None, (
                    f"{path}:{line_number} enables a verdict flag"
                )
