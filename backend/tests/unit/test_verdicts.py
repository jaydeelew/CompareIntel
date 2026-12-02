"""Best Response persistence: flag, ownership, latest-wins, clear, anonymize."""

from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
from pathlib import Path

import pytest
from fastapi import status
from sqlalchemy import event, inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config.settings import Settings, settings
from app.models import ComparisonVerdict, Conversation, ConversationMessage, User
from app.services import verdict_rate_limit, verdict_store
from app.services.verdict_category import cheap_category
from app.services.verdict_tokens import (
    VerdictTokenError,
    attach_verdict_metadata,
    comparison_id_for,
    decode_verdict_token,
    mint_verdict_token,
    warn_if_verdict_enabled_in_production,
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

    def test_invalid_body_is_404_when_flag_off(self, client):
        response = client.put("/api/verdicts", json={"conversation_id": "not-an-int"})
        assert response.status_code == status.HTTP_404_NOT_FOUND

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
        assert ok.json()["category"] == "general"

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
        assert row.comparison_id != comparison_id_for(conversation.id, 0)
        assert row.created_at == row.created_at.replace(hour=0, minute=0, second=0, microsecond=0)
        assert row.updated_at == row.updated_at.replace(hour=0, minute=0, second=0, microsecond=0)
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
        assert cheap_category("hello there") == "general"
        assert cheap_category("what is the cheapest model") == "general"
        assert cheap_category("I need the fastest reply") == "general"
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


class TestVerdictReviewFixes:
    def test_only_the_first_anonymous_claim_is_stored(self, verdicts_on, client, db_session):
        comparison_id = "11111111-1111-4111-8111-111111111111"
        token = mint_verdict_token(
            comparison_id=comparison_id,
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category="coding",
        )
        first = client.put(
            "/api/verdicts",
            json={
                "verdict_token": token,
                "winner_model_id": MODEL_A,
                "anon_token": "anon-token-value-0001",
            },
        )
        assert first.status_code == status.HTTP_200_OK
        second = client.put(
            "/api/verdicts",
            json={
                "verdict_token": token,
                "winner_model_id": MODEL_B,
                "anon_token": "anon-token-value-0002",
            },
        )
        assert second.status_code == status.HTTP_409_CONFLICT
        updated = client.put(
            "/api/verdicts",
            json={
                "verdict_token": token,
                "winner_model_id": MODEL_B,
                "anon_token": "anon-token-value-0001",
            },
        )
        assert updated.status_code == status.HTTP_200_OK
        row = db_session.query(ComparisonVerdict).one()
        assert row.winner_model_id == MODEL_B
        assert row.is_anonymous is True

    def test_partial_unique_index_rejects_a_second_anonymous_insert(self, db_session):
        shared = "22222222-2222-4222-8222-222222222222"

        def add(voter_key: str, *, anonymous: bool) -> None:
            db_session.add(
                ComparisonVerdict(
                    comparison_id=shared,
                    turn_index=0,
                    voter_key=voter_key,
                    is_anonymous=anonymous,
                    successful_model_ids="[]",
                    model_count=2,
                    counts_for_ranking=False,
                    voter_weight=0.0,
                    selection_changes=0,
                    client="web",
                )
            )

        add("a:one", anonymous=True)
        db_session.commit()
        add("a:two", anonymous=True)
        with pytest.raises(IntegrityError):
            db_session.commit()
        db_session.rollback()
        add("u:1", anonymous=False)
        add("u:2", anonymous=False)
        db_session.commit()
        stored = db_session.query(ComparisonVerdict).filter_by(comparison_id=shared).count()
        assert stored == 3

    def test_registered_upsert_locks_the_conversation(
        self, verdicts_on, authenticated_client, db_session
    ):
        client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "Write a python function", {MODEL_A: "A", MODEL_B: "B"})
        locked: list[object] = []

        def receive(orm_execute_state):
            statement = orm_execute_state.statement
            if getattr(statement, "_for_update_arg", None) is not None:
                locked.append(statement)

        event.listen(Session, "do_orm_execute", receive)
        try:
            assert _put(client, conversation.id, 0, MODEL_A).status_code == status.HTTP_200_OK
        finally:
            event.remove(Session, "do_orm_execute", receive)
        assert locked

    def test_conflict_retry_updates_the_same_voter_and_rejects_another_anon(
        self, verdicts_on, client, db_session
    ):
        comparison_id = "33333333-3333-4333-8333-333333333333"
        token = mint_verdict_token(
            comparison_id=comparison_id,
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category=None,
        )
        anon = "anon-token-value-0001"
        assert (
            client.put(
                "/api/verdicts",
                json={"verdict_token": token, "winner_model_id": MODEL_A, "anon_token": anon},
            ).status_code
            == status.HTTP_200_OK
        )
        row = verdict_store._retry_upsert_after_conflict(
            db_session,
            comparison_id=comparison_id,
            conversation_id=None,
            turn_index=0,
            user_id=None,
            anon_key=verdict_store.anon_key_for(anon),
            voter_key=verdict_store.voter_key_for_anon(anon),
            is_anonymous=True,
            winner_model_id=MODEL_B,
            model_ids=[MODEL_A, MODEL_B],
            category=None,
            category_source=None,
            client="web",
        )
        assert row is not None
        assert row.winner_model_id == MODEL_B
        assert row.selection_changes == 1
        with pytest.raises(verdict_store.VerdictRequestError) as caught:
            verdict_store._retry_upsert_after_conflict(
                db_session,
                comparison_id=comparison_id,
                conversation_id=None,
                turn_index=0,
                user_id=None,
                anon_key="f" * 64,
                voter_key="a:" + ("e" * 64),
                is_anonymous=True,
                winner_model_id=MODEL_A,
                model_ids=[MODEL_A, MODEL_B],
                category=None,
                category_source=None,
                client="web",
            )
        assert caught.value.status_code == 409

    def test_signed_in_vote_without_a_conversation_has_zero_weight(
        self, verdicts_on, authenticated_client, db_session
    ):
        client, user, _access, _refresh = authenticated_client
        token = mint_verdict_token(
            comparison_id="44444444-4444-4444-8444-444444444444",
            conversation_id=None,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category="coding",
        )
        saved = client.put(
            "/api/verdicts",
            json={"verdict_token": token, "winner_model_id": MODEL_A},
        )
        assert saved.status_code == status.HTTP_200_OK
        row = db_session.query(ComparisonVerdict).one()
        assert row.user_id == user.id
        assert row.conversation_id is None
        assert row.voter_weight == 0.0
        assert row.counts_for_ranking is False

    def test_conversation_id_above_postgres_integer_is_rejected(
        self, verdicts_on, authenticated_client
    ):
        client, _user, _access, _refresh = authenticated_client
        response = client.put(
            "/api/verdicts",
            json={
                "conversation_id": 2_147_483_648,
                "turn_index": 0,
                "winner_model_id": MODEL_A,
            },
        )
        assert response.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

    def test_token_uses_a_derived_key_and_rejects_oversized_ids(self):
        token = mint_verdict_token(
            comparison_id="55555555-5555-4555-8555-555555555555",
            conversation_id=12,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category=None,
        )
        body, _signature = token.split(".", 1)
        raw = hmac.new(settings.secret_key.encode(), body.encode(), hashlib.sha256).hexdigest()
        assert f"{body}.{raw}" != token
        assert decode_verdict_token(token)["conversation_id"] == 12
        oversized = mint_verdict_token(
            comparison_id="55555555-5555-4555-8555-555555555555",
            conversation_id=2_147_483_648,
            turn_index=0,
            models=[MODEL_A, MODEL_B],
            category=None,
        )
        with pytest.raises(VerdictTokenError):
            decode_verdict_token(oversized)

    def test_stored_turn_index_uses_saved_user_messages(self, authenticated_client, db_session):
        _client, user, _access, _refresh = authenticated_client
        conversation = _conversation(db_session, user)
        _add_turn(db_session, conversation, "first", {MODEL_A: "A", MODEL_B: "B"})
        _add_turn(db_session, conversation, "second", {MODEL_A: "A2", MODEL_B: "B2"})
        assert verdict_store.stored_turn_index(conversation.id) == 1

    def test_production_flag_logs_without_raising(self, monkeypatch, caplog):
        monkeypatch.setattr(settings, "environment", "production")
        monkeypatch.setattr(settings, "verdict_v2_enabled", True)
        with caplog.at_level(logging.ERROR):
            warn_if_verdict_enabled_in_production()
        assert "VERDICT_V2_ENABLED" in caplog.text
        monkeypatch.setattr(settings, "verdict_v2_enabled", False)
        caplog.clear()
        warn_if_verdict_enabled_in_production()
        assert "VERDICT_V2_ENABLED" not in caplog.text

    def test_redis_limiter_rejects_without_using_memory(self, monkeypatch):
        class FakeConn:
            def __init__(self):
                self.calls = 0

            def eval(self, _script, _numkeys, *_rest):
                self.calls += 1
                return 0

        class FakeRedis:
            is_available = True

            def __init__(self, conn):
                self.conn = conn

            def get_sync_client(self):
                return self.conn

        conn = FakeConn()
        monkeypatch.setattr(settings, "redis_enabled", True)
        monkeypatch.setattr(
            "app.redis_client.get_redis_client",
            lambda: FakeRedis(conn),
        )
        verdict_rate_limit.reset_verdict_rate_limits()
        with pytest.raises(ValueError, match="rate_limit"):
            verdict_rate_limit.check_verdict_limit(["ip:1"], write=True)
        assert conn.calls == 1
        assert verdict_rate_limit._buckets == {}

    def test_redis_failure_falls_back_to_memory(self, monkeypatch):
        class FakeRedis:
            is_available = True

            def get_sync_client(self):
                raise RuntimeError("redis down")

        monkeypatch.setattr(settings, "redis_enabled", True)
        monkeypatch.setattr("app.redis_client.get_redis_client", lambda: FakeRedis())
        monkeypatch.setattr(verdict_rate_limit, "WRITES_PER_MINUTE", 1)
        verdict_rate_limit.reset_verdict_rate_limits()
        verdict_rate_limit.check_verdict_limit(["ip:fallback"], write=True)
        with pytest.raises(ValueError, match="rate_limit"):
            verdict_rate_limit.check_verdict_limit(["ip:fallback"], write=True)

    def test_memory_buckets_are_capped(self, monkeypatch):
        monkeypatch.setattr(settings, "redis_enabled", False)
        monkeypatch.setattr(verdict_rate_limit, "_MAX_BUCKETS", 3)
        verdict_rate_limit.reset_verdict_rate_limits()
        for index in range(6):
            verdict_rate_limit.check_verdict_limit([f"ip:{index}"], write=True)
        assert len(verdict_rate_limit._buckets) <= 3
