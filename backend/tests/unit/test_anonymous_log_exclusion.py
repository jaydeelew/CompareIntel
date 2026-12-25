"""Query-time exclusion of historical anonymous usage_logs from analytics."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi import status

from app.anonymous_log_exclusions import is_ip_excluded_from_anonymous_logging
from app.config import settings
from app.models import AppSettings, UsageLog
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


def test_shared_helper_matches_write_time_logic():
    entries = ["203.0.113.10", "198.51.100.0/24"]
    assert is_ip_excluded_from_anonymous_logging("203.0.113.10", entries)
    assert is_ip_excluded_from_anonymous_logging("198.51.100.77", entries)
    assert not is_ip_excluded_from_anonymous_logging("192.0.2.8", entries)


def test_shared_helper_does_not_match_across_ip_versions():
    assert not is_ip_excluded_from_anonymous_logging("2001:db8::1", ["203.0.113.0/24"])
    assert not is_ip_excluded_from_anonymous_logging("203.0.113.10", ["2001:db8::/32"])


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
