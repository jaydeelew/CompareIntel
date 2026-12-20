"""Stripe subscription.deleted after the account row is already gone."""

from __future__ import annotations

import logging
from unittest.mock import MagicMock, patch

import pytest
from fastapi import status

pytestmark = pytest.mark.unit


def _post_subscription_deleted(client, monkeypatch, event: dict) -> object:
    from app.config.settings import settings

    monkeypatch.setattr(settings, "stripe_webhook_secret", "whsec_test", raising=False)
    stripe_mod = MagicMock()
    stripe_mod.Webhook.construct_event.return_value = event
    with patch("app.routers.billing._require_stripe", return_value=stripe_mod):
        return client.post(
            "/api/billing/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "t=1,v1=test"},
        )


def test_subscription_deleted_for_missing_user_is_a_noop(client, db_session, monkeypatch, caplog):
    """Account deletion removes the user before this webhook arrives."""
    event = {
        "id": "evt_deleted_missing_user",
        "type": "customer.subscription.deleted",
        "data": {"object": {"id": "sub_already_gone"}},
    }
    with caplog.at_level(logging.INFO, logger="app.routers.billing"):
        response = _post_subscription_deleted(client, monkeypatch, event)

    assert response.status_code == status.HTTP_200_OK
    assert response.json()["status"] == "ok"
    assert "no user for Stripe subscription sub_already_gone" in caplog.text
    assert "Webhook processing failed" not in caplog.text


def test_subscription_deleted_still_downgrades_a_user_who_remains(
    client, db_session, monkeypatch, caplog
):
    """A portal cancellation that still has a user row downgrades that account."""
    from app.models import User
    from tests.factories import create_user

    user = create_user(
        db_session,
        email="still-here@example.com",
        is_verified=True,
        subscription_tier="pro",
        subscription_status="active",
        stripe_subscription_id="sub_still_here",
        overage_enabled=True,
        overage_spend_limit_cents=500,
        overage_credits_used_this_period=3,
    )
    event = {
        "id": "evt_deleted_still_here",
        "type": "customer.subscription.deleted",
        "data": {"object": {"id": "sub_still_here"}},
    }
    with caplog.at_level(logging.INFO, logger="app.routers.billing"):
        response = _post_subscription_deleted(client, monkeypatch, event)

    assert response.status_code == status.HTTP_200_OK
    db_session.expire_all()
    refreshed = db_session.query(User).filter(User.id == user.id).first()
    assert refreshed is not None
    assert refreshed.subscription_tier == "free"
    assert refreshed.stripe_subscription_id is None
    assert refreshed.overage_enabled is False
    assert refreshed.overage_spend_limit_cents is None
    assert "downgraded to free tier" in caplog.text
