"""Unit tests for anonymous log IP exclusion, admin settings, and analytics filters."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import status

from app.anonymous_log_exclusion import (
    is_ip_excluded_from_anonymous_logging,
    normalize_ip_or_cidr,
    should_skip_anonymous_usage_log,
    validate_and_dedupe_ip_entries,
)
from app.config import settings
from app.models import AdminActionLog, AppSettings, UsageLog
from tests.factories import create_app_settings, create_usage_log

pytestmark = pytest.mark.unit


def _login_admin(client, admin_email: str, password: str = "secret") -> None:
    from app.routers.auth import failed_login_attempts

    failed_login_attempts.clear()
    response = client.post(
        "/api/auth/login",
        json={"email": admin_email, "password": password},
    )
    assert response.status_code == status.HTTP_200_OK, response.text
    token = response.json()["access_token"]
    client.headers = {"Authorization": f"Bearer {token}"}


class TestIpCidrMatching:
    def test_exact_ipv4_and_ipv6_match(self):
        entries = ["203.0.113.10", "2001:db8::1"]
        assert is_ip_excluded_from_anonymous_logging("203.0.113.10", entries)
        assert is_ip_excluded_from_anonymous_logging("2001:db8::1", entries)
        assert not is_ip_excluded_from_anonymous_logging("203.0.113.11", entries)

    def test_cidr_ipv4_and_ipv6_match(self):
        entries = ["198.51.100.0/24", "2001:db8:abcd::/48"]
        assert is_ip_excluded_from_anonymous_logging("198.51.100.77", entries)
        assert is_ip_excluded_from_anonymous_logging("2001:db8:abcd::99", entries)
        assert not is_ip_excluded_from_anonymous_logging("198.51.101.1", entries)
        assert not is_ip_excluded_from_anonymous_logging("2001:db8:abce::1", entries)

    def test_invalid_client_ip_does_not_match(self):
        assert not is_ip_excluded_from_anonymous_logging("unknown", ["203.0.113.10"])
        assert not is_ip_excluded_from_anonymous_logging("testclient", ["127.0.0.1"])

    def test_normalize_and_dedupe(self):
        assert normalize_ip_or_cidr("198.51.100.7/24") == "198.51.100.0/24"
        assert validate_and_dedupe_ip_entries(
            ["203.0.113.10", "203.0.113.10", "198.51.100.7/24"]
        ) == ["203.0.113.10", "198.51.100.0/24"]

    def test_invalid_entry_raises(self):
        with pytest.raises(ValueError, match="Invalid IP or CIDR"):
            validate_and_dedupe_ip_entries(["not-an-ip"])


class TestSkipAnonymousUsageLog:
    def test_skips_anonymous_excluded_ip(self, db_session):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10,198.51.100.0/24"
        db_session.commit()

        assert should_skip_anonymous_usage_log(None, "203.0.113.10", db=db_session)
        assert should_skip_anonymous_usage_log(None, "198.51.100.20", db=db_session)

    def test_logs_non_excluded_anonymous_ip(self, db_session):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10"
        db_session.commit()

        assert not should_skip_anonymous_usage_log(None, "192.0.2.8", db=db_session)

    def test_authenticated_users_are_never_skipped(self, db_session):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10"
        db_session.commit()

        assert not should_skip_anonymous_usage_log(42, "203.0.113.10", db=db_session)

    def test_env_and_db_lists_are_unioned(self, db_session, monkeypatch):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10"
        db_session.commit()
        monkeypatch.setattr(settings, "anonymous_log_excluded_ips", "198.51.100.0/24")

        assert should_skip_anonymous_usage_log(None, "203.0.113.10", db=db_session)
        assert should_skip_anonymous_usage_log(None, "198.51.100.9", db=db_session)

    def test_excluded_anonymous_run_does_not_insert_usage_log(self, db_session):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10"
        db_session.commit()

        if not should_skip_anonymous_usage_log(None, "203.0.113.10", db=db_session):
            create_usage_log(db_session, user=None, ip_address="203.0.113.10")
        if not should_skip_anonymous_usage_log(None, "192.0.2.8", db=db_session):
            create_usage_log(db_session, user=None, ip_address="192.0.2.8")

        ips = {row.ip_address for row in db_session.query(UsageLog).all()}
        assert "203.0.113.10" not in ips
        assert "192.0.2.8" in ips


class TestAdminSettingsExcludedIps:
    def test_get_settings_includes_current_ip_and_lists(self, client, test_user_admin, db_session):
        create_app_settings(db_session)
        _login_admin(client, test_user_admin.email)

        response = client.get("/api/admin/settings")
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "current_client_ip" in data
        assert data["excluded_anonymous_ips"] == []
        assert data["excluded_anonymous_ips_env"] == []

    def test_put_settings_validates_persists_and_logs(self, client, test_user_admin, db_session):
        create_app_settings(db_session)
        _login_admin(client, test_user_admin.email)

        bad = client.put(
            "/api/admin/settings",
            json={"excluded_anonymous_ips": ["not-an-ip"]},
        )
        assert bad.status_code == status.HTTP_400_BAD_REQUEST
        assert "Invalid IP or CIDR" in bad.json()["detail"]

        ok = client.put(
            "/api/admin/settings",
            json={
                "excluded_anonymous_ips": [
                    "203.0.113.10",
                    "203.0.113.10",
                    "198.51.100.7/24",
                    "2001:db8::1",
                ]
            },
        )
        assert ok.status_code == status.HTTP_200_OK
        data = ok.json()
        assert data["excluded_anonymous_ips"] == [
            "203.0.113.10",
            "198.51.100.0/24",
            "2001:db8::1",
        ]

        stored = db_session.query(AppSettings).first()
        db_session.refresh(stored)
        assert stored.excluded_anonymous_ips == "203.0.113.10,198.51.100.0/24,2001:db8::1"

        log = (
            db_session.query(AdminActionLog)
            .filter(AdminActionLog.action_type == "update_excluded_anonymous_ips")
            .first()
        )
        assert log is not None

        get_again = client.get("/api/admin/settings")
        assert get_again.json()["excluded_anonymous_ips"] == data["excluded_anonymous_ips"]

    def test_reset_anonymous_credits_endpoint_is_gone(self, client, test_user_admin):
        _login_admin(client, test_user_admin.email)
        response = client.post("/api/admin/settings/zero-anonymous-usage")
        assert response.status_code in {
            status.HTTP_404_NOT_FOUND,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        }


def _add_usage(
    db_session,
    *,
    ip_address: str,
    user=None,
    fingerprint: str | None = None,
    created_at: datetime | None = None,
) -> UsageLog:
    log = create_usage_log(
        db_session,
        user=user,
        ip_address=ip_address,
        browser_fingerprint=fingerprint,
    )
    if created_at is not None:
        log.created_at = created_at
        db_session.commit()
        db_session.refresh(log)
    return log


class TestAnalyticsAndOpsStatsExclusion:
    def test_visitor_analytics_filters_excluded_anonymous_rows(
        self, client, test_user_admin, test_user, db_session
    ):
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "203.0.113.10"
        db_session.commit()

        now = datetime.now(UTC).replace(tzinfo=None)
        _add_usage(
            db_session,
            ip_address="203.0.113.10",
            fingerprint="excluded-device",
            created_at=now,
        )
        _add_usage(
            db_session,
            ip_address="192.0.2.8",
            fingerprint="guest-device",
            created_at=now,
        )
        _add_usage(
            db_session,
            ip_address="203.0.113.10",
            user=test_user,
            fingerprint="auth-device",
            created_at=now,
        )
        _add_usage(
            db_session,
            ip_address="192.0.2.9",
            fingerprint="old-guest",
            created_at=now - timedelta(days=40),
        )

        _login_admin(client, test_user_admin.email)
        response = client.get("/api/admin/analytics/visitors")
        assert response.status_code == status.HTTP_200_OK
        data = response.json()

        assert data["anonymous_visitors"] == 2
        assert data["anonymous_unique_ips_all"] == 2
        assert data["anonymous_comparisons_all"] == 2
        assert data["anonymous_unique_devices_all"] == 2
        assert data["anonymous_comparisons_today"] == 1
        assert data["anonymous_unique_ips_today"] == 1
        today = now.date().isoformat()
        today_row = next(day for day in data["daily_breakdown"] if day["date"] == today)
        assert today_row["anonymous_comparisons"] == 1
        assert today_row["anonymous_unique_visitors"] == 1

    def test_ops_stats_filters_excluded_anonymous_rows(self, client, db_session, monkeypatch):
        monkeypatch.setattr(settings, "ops_stats_token", "ops-stats-test-token-not-a-secret")
        create_app_settings(db_session)
        settings_row = db_session.query(AppSettings).first()
        settings_row.excluded_anonymous_ips = "198.51.100.0/24"
        db_session.commit()

        now = datetime.now(UTC).replace(tzinfo=None)
        _add_usage(
            db_session,
            ip_address="198.51.100.20",
            fingerprint="owner-phone",
            created_at=now,
        )
        _add_usage(
            db_session,
            ip_address="192.0.2.50",
            fingerprint="real-guest",
            created_at=now,
        )

        response = client.get(
            "/internal/ops-stats",
            headers={"Authorization": "Bearer ops-stats-test-token-not-a-secret"},
        )
        assert response.status_code == status.HTTP_200_OK
        anon = response.json()["anonymous_comparisons"]
        assert anon["runs_all"] == 1
        assert anon["unique_ips_all"] == 1
        assert anon["unique_devices_all"] == 1
        assert anon["runs_24h"] == 1
        assert anon["unique_ips_24h"] == 1
