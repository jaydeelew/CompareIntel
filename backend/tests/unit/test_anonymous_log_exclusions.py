"""Unit tests for anonymous usage-log IP exclusions and admin settings."""

from unittest.mock import patch

import pytest

pytestmark = pytest.mark.unit

from fastapi import status

from app.anonymous_log_exclusions import (
    InvalidExcludedIpError,
    canonicalize_excluded_ip_entry,
    ip_matches_excluded_entries,
    normalize_excluded_ip_entries,
    should_skip_anonymous_usage_log,
)
from app.cache import invalidate_app_settings_cache
from app.llm.registry import UNREGISTERED_TIER_MODELS
from app.models import AdminActionLog, AppSettings, UsageLog


@pytest.fixture(autouse=True)
def _clear_app_settings_cache():
    invalidate_app_settings_cache()
    yield
    invalidate_app_settings_cache()


def _login_admin(client, admin) -> None:
    login_response = client.post(
        "/api/auth/login", json={"email": admin.email, "password": "secret"}
    )
    assert login_response.status_code == status.HTTP_200_OK
    token = login_response.json()["access_token"]
    client.headers = {"Authorization": f"Bearer {token}"}


def _unregistered_model_id() -> str:
    assert UNREGISTERED_TIER_MODELS
    return next(iter(UNREGISTERED_TIER_MODELS))


class TestExcludedIpMatching:
    def test_exact_ipv4_match(self):
        assert ip_matches_excluded_entries("203.0.113.10", ["203.0.113.10"]) is True
        assert ip_matches_excluded_entries("203.0.113.11", ["203.0.113.10"]) is False

    def test_ipv4_cidr_match(self):
        assert ip_matches_excluded_entries("203.0.113.40", ["203.0.113.0/24"]) is True
        assert ip_matches_excluded_entries("198.51.100.40", ["203.0.113.0/24"]) is False

    def test_exact_ipv6_match(self):
        assert ip_matches_excluded_entries("2001:db8::1", ["2001:db8::1"]) is True
        assert ip_matches_excluded_entries("2001:db8::2", ["2001:db8::1"]) is False

    def test_ipv6_cidr_match(self):
        assert ip_matches_excluded_entries("2001:db8::abcd", ["2001:db8::/32"]) is True
        assert ip_matches_excluded_entries("2001:db9::1", ["2001:db8::/32"]) is False

    def test_invalid_client_ip_does_not_match(self):
        assert ip_matches_excluded_entries("unknown", ["203.0.113.10"]) is False
        assert ip_matches_excluded_entries("testclient", ["127.0.0.1"]) is False

    def test_canonicalize_and_deduplicate(self):
        assert canonicalize_excluded_ip_entry(" 203.0.113.10 ") == "203.0.113.10"
        assert canonicalize_excluded_ip_entry("203.0.113.5/24") == "203.0.113.0/24"
        assert normalize_excluded_ip_entries(["203.0.113.10", "203.0.113.10", "2001:db8::1"]) == [
            "203.0.113.10",
            "2001:db8::1",
        ]

    def test_invalid_entry_raises(self):
        with pytest.raises(InvalidExcludedIpError, match="Invalid IP or CIDR"):
            canonicalize_excluded_ip_entry("not-an-ip")


class TestSkipAnonymousUsageLog:
    def test_skips_anonymous_excluded_ip(self, db_session):
        db_session.add(
            AppSettings(
                anonymous_mock_mode_enabled=False,
                excluded_anonymous_ips="203.0.113.10,2001:db8::/32",
            )
        )
        db_session.commit()

        assert should_skip_anonymous_usage_log(None, "203.0.113.10", db_session) is True
        assert should_skip_anonymous_usage_log(None, "2001:db8::99", db_session) is True
        assert should_skip_anonymous_usage_log(None, "198.51.100.20", db_session) is False

    def test_authenticated_users_are_never_skipped(self, db_session):
        db_session.add(AppSettings(excluded_anonymous_ips="203.0.113.10"))
        db_session.commit()
        assert should_skip_anonymous_usage_log(42, "203.0.113.10", db_session) is False

    def test_env_and_db_lists_are_unioned(self, db_session, monkeypatch):
        db_session.add(AppSettings(excluded_anonymous_ips="203.0.113.10"))
        db_session.commit()
        monkeypatch.setattr(
            "app.anonymous_log_exclusions.settings.anonymous_log_excluded_ips",
            "198.51.100.0/24",
        )
        assert should_skip_anonymous_usage_log(None, "198.51.100.8", db_session) is True
        assert should_skip_anonymous_usage_log(None, "203.0.113.10", db_session) is True


class TestAdminExcludedAnonymousIps:
    def test_get_settings_includes_current_ip_and_lists(self, client, test_user_admin, db_session):
        db_session.add(
            AppSettings(
                anonymous_mock_mode_enabled=False,
                excluded_anonymous_ips="203.0.113.10",
            )
        )
        db_session.commit()
        invalidate_app_settings_cache()
        _login_admin(client, test_user_admin)

        response = client.get("/api/admin/settings", headers={"X-Real-IP": "198.51.100.20"})
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["excluded_anonymous_ips"] == ["203.0.113.10"]
        assert data["current_client_ip"] == "198.51.100.20"
        assert data["anonymous_log_excluded_ips_from_env"] == []
        assert "anonymous_users_with_usage" not in data
        assert "anonymous_db_usage_count" not in data

    def test_put_settings_persists_deduplicated_ips(self, client, test_user_admin, db_session):
        _login_admin(client, test_user_admin)
        response = client.put(
            "/api/admin/settings",
            json={
                "excluded_anonymous_ips": [
                    "203.0.113.10",
                    "203.0.113.10",
                    "2001:db8::1",
                    "203.0.113.5/24",
                ]
            },
        )
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["excluded_anonymous_ips"] == [
            "203.0.113.10",
            "2001:db8::1",
            "203.0.113.0/24",
        ]

        stored = db_session.query(AppSettings).first()
        assert stored is not None
        assert stored.excluded_anonymous_ips == "203.0.113.10,2001:db8::1,203.0.113.0/24"

        log = (
            db_session.query(AdminActionLog)
            .filter(AdminActionLog.action_type == "update_excluded_anonymous_ips")
            .first()
        )
        assert log is not None

        get_response = client.get("/api/admin/settings")
        assert get_response.json()["excluded_anonymous_ips"] == data["excluded_anonymous_ips"]

    def test_put_settings_rejects_invalid_ip(self, client, test_user_admin):
        _login_admin(client, test_user_admin)
        response = client.put(
            "/api/admin/settings",
            json={"excluded_anonymous_ips": ["203.0.113.10", "not-an-ip"]},
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST
        assert "Invalid IP or CIDR" in response.json()["detail"]
        assert "not-an-ip" in response.json()["detail"]

    def test_reset_anonymous_credits_endpoint_is_gone(self, client, test_user_admin):
        _login_admin(client, test_user_admin)
        response = client.post("/api/admin/settings/zero-anonymous-usage")
        assert response.status_code in {
            status.HTTP_404_NOT_FOUND,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        }


class TestCompareStreamUsageLogExclusion:
    def _stream_anonymous(self, client, ip: str):
        with patch(
            "app.services.comparison_stream.call_openrouter_streaming",
            return_value=iter(["mocked anonymous reply"]),
        ):
            return client.post(
                "/api/compare-stream",
                json={"input_data": "Hello", "models": [_unregistered_model_id()]},
                headers={"X-Real-IP": ip},
            )

    def test_excluded_anonymous_ip_skips_usage_log(self, client, db_session):
        db_session.add(AppSettings(excluded_anonymous_ips="203.0.113.10"))
        db_session.commit()
        invalidate_app_settings_cache()

        with patch("app.spend_cap.record_openrouter_spend") as record_spend:
            response = self._stream_anonymous(client, "203.0.113.10")

        assert response.status_code == status.HTTP_200_OK
        assert "mocked anonymous reply" in response.text
        assert "credits_remaining" in response.text
        assert db_session.query(UsageLog).filter(UsageLog.user_id.is_(None)).count() == 0
        # Spend tracking still runs for real (non-mock) comparisons.
        assert record_spend.called

    def test_non_excluded_anonymous_ip_is_logged(self, client, db_session):
        db_session.add(AppSettings(excluded_anonymous_ips="203.0.113.10"))
        db_session.commit()
        invalidate_app_settings_cache()

        response = self._stream_anonymous(client, "198.51.100.20")
        assert response.status_code == status.HTTP_200_OK
        logs = db_session.query(UsageLog).filter(UsageLog.user_id.is_(None)).all()
        assert len(logs) == 1
        assert logs[0].ip_address == "198.51.100.20"

    def test_authenticated_excluded_ip_is_still_logged(self, authenticated_client, db_session):
        client, user, _token, _refresh = authenticated_client
        user.mock_mode_enabled = True
        db_session.add(AppSettings(excluded_anonymous_ips="203.0.113.10"))
        db_session.commit()
        invalidate_app_settings_cache()

        with patch(
            "app.services.comparison_stream.call_openrouter_streaming",
            return_value=iter(["mocked authenticated reply"]),
        ):
            response = client.post(
                "/api/compare-stream",
                json={"input_data": "Hello", "models": [_unregistered_model_id()]},
                headers={"X-Real-IP": "203.0.113.10"},
            )

        assert response.status_code == status.HTTP_200_OK
        logs = db_session.query(UsageLog).filter(UsageLog.user_id == user.id).all()
        assert len(logs) == 1
        assert logs[0].ip_address == "203.0.113.10"
