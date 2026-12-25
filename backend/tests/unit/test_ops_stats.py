"""Unit tests for GET /internal/ops-stats."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import pytest

from app.config import settings
from app.models import Conversation, ConversationMessage, User
from app.ops_stats import (
    OPS_STATS_PER_MINUTE,
    collect_redis_stats,
    consume_ops_stats_rate_limit,
    database_size_bytes,
    parse_redis_info,
    reset_ops_stats_rate_limits,
)

pytestmark = pytest.mark.unit

TOKEN = "ops-stats-test-token-not-a-secret"
PATH = "/internal/ops-stats"
PII_EMAIL = "pii-ops-stats-user@example.com"
PII_PROMPT = "pii-prompt-do-not-leak-ops-stats"
PII_MESSAGE = "pii-message-do-not-leak-ops-stats"

REDIS_FIELDS = (
    "used_memory",
    "used_memory_peak",
    "maxmemory",
    "evicted_keys",
    "connected_clients",
)


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    reset_ops_stats_rate_limits()
    yield
    reset_ops_stats_rate_limits()


def _auth(token: str = TOKEN) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


class TestParseRedisInfo:
    def test_parses_info_dict(self):
        parsed = parse_redis_info(
            {
                "used_memory": 10,
                "used_memory_peak": 20,
                "maxmemory": 0,
                "evicted_keys": 4,
                "connected_clients": 5,
                "db0": {"keys": 1},
            }
        )
        assert parsed == {
            "used_memory": 10,
            "used_memory_peak": 20,
            "maxmemory": 0,
            "evicted_keys": 4,
            "connected_clients": 5,
        }

    def test_parses_info_text(self):
        parsed = parse_redis_info(
            "# Memory\nused_memory:11\nused_memory_peak:22\nmaxmemory:33\n"
            "# Stats\nevicted_keys:1\n# Clients\nconnected_clients:2\n"
        )
        assert parsed["used_memory"] == 11
        assert parsed["connected_clients"] == 2
        assert parsed["evicted_keys"] == 1


class TestDatabaseSize:
    def test_postgres_uses_pg_database_size(self):
        from unittest.mock import MagicMock

        db = MagicMock()
        db.get_bind.return_value.dialect.name = "postgresql"
        db.execute.return_value.scalar.return_value = 4096
        assert database_size_bytes(db) == 4096
        statement = db.execute.call_args.args[0]
        assert "pg_database_size(current_database())" in str(statement)

    def test_sqlite_uses_page_count_times_page_size(self, db_session):
        size = database_size_bytes(db_session)
        assert isinstance(size, int)
        assert size > 0


class TestUsersCreatedAtIndex:
    def test_created_at_is_indexed(self):
        names = {index.name for index in User.__table__.indexes}
        assert "ix_users_created_at" in names


class TestRateLimit:
    def test_allows_a_few_then_rejects(self, monkeypatch):
        monkeypatch.setattr("app.ops_stats.OPS_STATS_PER_MINUTE", 2)
        assert consume_ops_stats_rate_limit("10.0.0.1", now=1000.0) is True
        assert consume_ops_stats_rate_limit("10.0.0.1", now=1001.0) is True
        assert consume_ops_stats_rate_limit("10.0.0.1", now=1002.0) is False
        assert consume_ops_stats_rate_limit("10.0.0.2", now=1002.0) is True

    def test_window_expires(self, monkeypatch):
        monkeypatch.setattr("app.ops_stats.OPS_STATS_PER_MINUTE", 1)
        assert consume_ops_stats_rate_limit("10.0.0.9", now=5000.0) is True
        assert consume_ops_stats_rate_limit("10.0.0.9", now=5059.0) is False
        assert consume_ops_stats_rate_limit("10.0.0.9", now=5060.0) is True

    def test_default_budget_is_a_few_per_minute(self):
        assert OPS_STATS_PER_MINUTE <= 10


class TestOpsStatsEndpoint:
    def test_unset_token_returns_404(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", None)
        response = client.get(PATH)
        assert response.status_code == 404

    def test_unset_token_returns_404_even_with_bearer(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", None)
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 404

    def test_empty_token_returns_404(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", "")
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 404

    def test_disabled_route_stays_404_when_polled(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", None)
        monkeypatch.setattr("app.ops_stats.OPS_STATS_PER_MINUTE", 1)
        statuses = [client.get(PATH).status_code for _ in range(4)]
        assert statuses == [404, 404, 404, 404]

    def test_missing_header_returns_401(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get(PATH)
        assert response.status_code == 401

    def test_wrong_token_returns_401(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get(PATH, headers=_auth("definitely-the-wrong-token"))
        assert response.status_code == 401

    def test_wrong_length_token_returns_401(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get(PATH, headers=_auth("short"))
        assert response.status_code == 401

    def test_non_bearer_scheme_returns_401(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get(PATH, headers={"Authorization": f"Basic {TOKEN}"})
        assert response.status_code == 401

    def test_api_prefixed_path_is_not_mounted(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get("/api/internal/ops-stats", headers=_auth())
        assert response.status_code == 404

    def test_valid_token_returns_expected_keys(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        monkeypatch.setattr("app.ops_stats.get_redis_client", lambda: None)
        monkeypatch.delenv("GIT_SHA", raising=False)
        monkeypatch.delenv("SENTRY_RELEASE", raising=False)
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        data = response.json()
        assert set(data) == {
            "redis",
            "database",
            "tables",
            "users",
            "anonymous_comparisons",
            "version",
        }
        assert set(data["anonymous_comparisons"]) == {
            "runs_24h",
            "unique_ips_24h",
            "runs_7d",
            "unique_ips_7d",
            "runs_30d",
            "unique_ips_30d",
            "runs_all",
            "unique_ips_all",
            "unique_devices_all",
        }
        assert set(data["redis"]) == set(REDIS_FIELDS) | {"error"}
        assert set(data["database"]) == {"size_bytes"}
        assert set(data["tables"]) == {"conversations", "conversation_messages"}
        assert set(data["users"]) == {"total", "signups_24h", "signups_7d"}
        assert set(data["version"]) == {"app", "git_commit", "server_time"}
        assert data["version"]["app"] == "1.0.0"
        assert data["version"]["git_commit"] is None
        server_time = datetime.fromisoformat(data["version"]["server_time"])
        assert server_time.tzinfo is not None
        assert server_time.utcoffset() == timedelta(0)
        assert isinstance(data["database"]["size_bytes"], int)
        assert data["database"]["size_bytes"] > 0
        for name in REDIS_FIELDS:
            assert data["redis"][name] is None
        assert isinstance(data["redis"]["error"], str)
        assert data["redis"]["error"]

    def test_git_sha_is_reported(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        monkeypatch.setenv("GIT_SHA", "abc1234def")
        monkeypatch.setenv("SENTRY_RELEASE", "should-not-override-git-sha")
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        assert response.json()["version"]["git_commit"] == "abc1234def"

    def test_bearer_scheme_is_case_insensitive(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        response = client.get(PATH, headers={"Authorization": f"bearer {TOKEN}"})
        assert response.status_code == 200

    def test_counts_and_no_pii(self, client, db_session, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        now = datetime.now(UTC).replace(tzinfo=None)
        recent = User(
            email=PII_EMAIL,
            password_hash="not-a-real-hash",
            created_at=now,
        )
        two_days = User(
            email="older-ops-stats@example.com",
            password_hash="not-a-real-hash",
            created_at=now - timedelta(days=2),
        )
        eight_days = User(
            email="ancient-ops-stats@example.com",
            password_hash="not-a-real-hash",
            created_at=now - timedelta(days=8),
        )
        db_session.add_all([recent, two_days, eight_days])
        db_session.commit()

        conversation = Conversation(
            user_id=recent.id,
            title="pii-title-do-not-leak",
            input_data=PII_PROMPT,
            models_used='["pii-model"]',
        )
        db_session.add(conversation)
        db_session.commit()
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="user",
                content=PII_MESSAGE,
            )
        )
        db_session.commit()

        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        data = response.json()
        assert data["users"] == {"total": 3, "signups_24h": 1, "signups_7d": 2}
        assert data["tables"] == {"conversations": 1, "conversation_messages": 1}

        body = response.text
        for secret in (
            PII_EMAIL,
            PII_PROMPT,
            PII_MESSAGE,
            "pii-title-do-not-leak",
            "older-ops-stats@example.com",
            "ancient-ops-stats@example.com",
            "not-a-real-hash",
        ):
            assert secret not in body
        encoded = json.dumps(data)
        assert "email" not in encoded
        assert "password" not in encoded
        assert "prompt" not in encoded
        assert "content" not in encoded
        assert "input_data" not in encoded

    def test_redis_down_returns_nulls_and_error(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        monkeypatch.setattr("app.ops_stats.get_redis_client", lambda: None)
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        redis_stats = response.json()["redis"]
        assert redis_stats["error"] == "redis unavailable"
        for name in REDIS_FIELDS:
            assert redis_stats[name] is None

    def test_redis_info_error_degrades(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)

        class BoomClient:
            is_available = True

            def get_sync_client(self):
                raise RuntimeError("connection refused to redis://secret")

        monkeypatch.setattr("app.ops_stats.get_redis_client", lambda: BoomClient())
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        body = response.text
        assert "secret" not in body
        assert "connection refused" not in body
        redis_stats = response.json()["redis"]
        assert redis_stats["error"] == "redis unavailable"
        for name in REDIS_FIELDS:
            assert redis_stats[name] is None

    def test_redis_info_values_are_returned(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)

        class FakeConn:
            def info(self):
                return {
                    "used_memory": 100,
                    "used_memory_peak": 200,
                    "maxmemory": 300,
                    "evicted_keys": 4,
                    "connected_clients": 5,
                }

        class FakeClient:
            is_available = True

            def get_sync_client(self):
                return FakeConn()

        monkeypatch.setattr("app.ops_stats.get_redis_client", lambda: FakeClient())
        response = client.get(PATH, headers=_auth())
        assert response.status_code == 200
        assert response.json()["redis"] == {
            "used_memory": 100,
            "used_memory_peak": 200,
            "maxmemory": 300,
            "evicted_keys": 4,
            "connected_clients": 5,
            "error": None,
        }

    def test_direct_collector_when_client_missing(self, monkeypatch):
        monkeypatch.setattr("app.ops_stats.get_redis_client", lambda: None)
        stats = collect_redis_stats()
        assert stats["error"] == "redis unavailable"

    def test_rate_limit_returns_429(self, client, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", TOKEN)
        monkeypatch.setattr("app.ops_stats.OPS_STATS_PER_MINUTE", 2)
        first = client.get(PATH, headers=_auth())
        second = client.get(PATH, headers=_auth())
        third = client.get(PATH, headers=_auth())
        assert first.status_code == 200
        assert second.status_code == 200
        assert third.status_code == 429
        assert "used_memory" not in third.text

    def test_endpoint_hidden_from_openapi(self, client):
        response = client.get("/openapi.json")
        assert response.status_code == 200
        paths = response.json().get("paths", {})
        assert PATH not in paths
        assert "/api/internal/ops-stats" not in paths
        assert not any("ops-stats" in path for path in paths)
