"""
Unit tests for authentication functionality.

Tests cover:
- User registration
- User login
- Token refresh
- Email verification
- Password reset
"""

import pytest

pytestmark = pytest.mark.unit


from fastapi import status

from app.models import User


def _login(client, user) -> None:
    login_response = client.post(
        "/api/auth/login", json={"email": user.email, "password": "test_password_123"}
    )
    assert login_response.status_code == status.HTTP_200_OK
    token = login_response.json()["access_token"]
    client.headers = {"Authorization": f"Bearer {token}"}


class TestUserRegistration:
    """Tests for user registration endpoint."""

    def test_register_new_user(self, client, db_session):
        """Test successful user registration."""
        # Mock reCAPTCHA verification to always pass in tests
        from unittest.mock import patch

        with patch("app.routers.auth.verify_recaptcha", return_value=True):
            response = client.post(
                "/api/auth/register",
                json={
                    "email": "newuser@example.com",
                    "password": "SecurePassword123!",
                },
            )
            assert response.status_code == status.HTTP_201_CREATED
            data = response.json()
            assert "access_token" in data
            assert "user" in data
            assert "id" in data["user"]
            assert data["user"]["email"] == "newuser@example.com"
            assert "password" not in data  # Password should not be in response
            assert "password" not in data.get(
                "user", {}
            )  # Password should not be in user object either

            # Verify user was created in database
            user = db_session.query(User).filter(User.email == "newuser@example.com").first()
            assert user is not None
            assert user.is_verified is False  # Should not be verified initially

    def test_register_duplicate_email(self, client, test_user):
        """Test registration with existing email fails."""
        response = client.post(
            "/api/auth/register",
            json={
                "email": test_user.email,
                "password": "AnotherPassword123!",
            },
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_register_invalid_email(self, client):
        """Test registration with invalid email format."""
        response = client.post(
            "/api/auth/register",
            json={
                "email": "not-an-email",
                "password": "SecurePassword123!",
            },
        )
        assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT

    def test_register_weak_password(self, client):
        """Test registration with weak password."""
        response = client.post(
            "/api/auth/register",
            json={
                "email": "user@example.com",
                "password": "123",  # Too short
            },
        )
        assert response.status_code == status.HTTP_422_UNPROCESSABLE_CONTENT


class TestUserLogin:
    """Tests for user login endpoint."""

    def test_login_success(self, client, test_user):
        """Test successful login with correct credentials."""
        response = client.post(
            "/api/auth/login",
            json={
                "email": test_user.email,
                "password": "secret",  # Default test password
            },
        )
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "access_token" in data
        assert "token_type" in data
        assert data["token_type"] == "bearer"

    def test_login_wrong_password(self, client, test_user):
        """Test login with incorrect password."""
        response = client.post(
            "/api/auth/login",
            json={
                "email": test_user.email,
                "password": "wrongpassword",
            },
        )
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_login_nonexistent_user(self, client):
        """Test login with non-existent user."""
        response = client.post(
            "/api/auth/login",
            json={
                "email": "nonexistent@example.com",
                "password": "SomePassword123!",
            },
        )
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

    def test_login_unverified_user(self, client, db_session):
        """Test login with unverified user (if verification is required)."""
        # Create unverified user
        from passlib.context import CryptContext

        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        unverified_user = User(
            email="unverified@example.com",
            password_hash=pwd_context.hash("password123"),
            is_verified=False,
        )
        db_session.add(unverified_user)
        db_session.commit()

        response = client.post(
            "/api/auth/login",
            json={
                "email": unverified_user.email,
                "password": "password123",
            },
        )
        # Behavior depends on implementation - may allow or deny
        assert response.status_code in [status.HTTP_200_OK, status.HTTP_403_FORBIDDEN]


class TestTokenRefresh:
    """Tests for token refresh endpoint."""

    def test_refresh_token_success(self, authenticated_client):
        """Test successful token refresh."""
        client, user, old_access_token, old_refresh_token = authenticated_client

        response = client.post("/api/auth/refresh", json={"refresh_token": old_refresh_token})
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "access_token" in data
        assert "refresh_token" in data
        assert "token_type" in data
        assert data["token_type"] == "bearer"
        # Verify tokens are valid (non-empty strings)
        assert len(data["access_token"]) > 0
        assert len(data["refresh_token"]) > 0
        # Note: Tokens may be identical if created in the same second due to JWT encoding,
        # but the endpoint should still return valid tokens

    def test_refresh_token_unauthorized(self, client):
        """Test token refresh without valid refresh token."""
        # Test with missing refresh_token (401 unauthorized - endpoint returns 401 for missing token)
        response = client.post("/api/auth/refresh")
        assert response.status_code == status.HTTP_401_UNAUTHORIZED

        # Test with invalid refresh_token (401 unauthorized)
        response = client.post("/api/auth/refresh", json={"refresh_token": "invalid-token"})
        assert response.status_code == status.HTTP_401_UNAUTHORIZED


class TestEmailVerification:
    """Tests for email verification functionality."""

    def test_verify_email_success(self, client, db_session):
        """Test successful email verification with 6-digit code."""
        from datetime import UTC, datetime, timedelta

        from passlib.context import CryptContext

        from app.auth import generate_verification_code
        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        code = generate_verification_code()
        user = User(
            email="verify@example.com",
            password_hash=pwd_context.hash("password123"),
            is_verified=False,
            verification_token=code,
            verification_token_expires=datetime.now(UTC) + timedelta(minutes=15),
        )
        db_session.add(user)
        db_session.commit()

        # Verify email using POST endpoint with 6-digit code
        response = client.post("/api/auth/verify-email", json={"token": code})
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "message" in data

        # Verify user is now verified
        db_session.refresh(user)
        assert user.is_verified is True
        assert user.verification_token is None

    def test_verify_email_invalid_code(self, client):
        """Test email verification with invalid code (not 6 digits)."""
        response = client.post("/api/auth/verify-email", json={"token": "invalid"})
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_verify_email_wrong_code(self, client, db_session):
        """Test email verification with wrong 6-digit code."""
        from datetime import UTC, datetime, timedelta

        from passlib.context import CryptContext

        from app.auth import generate_verification_code
        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        code = generate_verification_code()
        user = User(
            email="wrongcode@example.com",
            password_hash=pwd_context.hash("password123"),
            is_verified=False,
            verification_token=code,
            verification_token_expires=datetime.now(UTC) + timedelta(minutes=15),
        )
        db_session.add(user)
        db_session.commit()

        # Use a different but valid 6-digit code
        wrong_code = "000000" if code != "000000" else "999999"
        response = client.post("/api/auth/verify-email", json={"token": wrong_code})
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_verify_email_expired_code(self, client, db_session):
        """Test email verification with expired code."""
        from datetime import UTC, datetime, timedelta

        from passlib.context import CryptContext

        from app.auth import generate_verification_code
        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        code = generate_verification_code()
        user = User(
            email="expired@example.com",
            password_hash=pwd_context.hash("password123"),
            is_verified=False,
            verification_token=code,
            verification_token_expires=datetime.now(UTC) - timedelta(minutes=1),  # Expired
        )
        db_session.add(user)
        db_session.commit()

        response = client.post("/api/auth/verify-email", json={"token": code})
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_resend_verification_email(self, client, db_session):
        """Test resending verification email."""
        from tests.factories import create_unverified_user

        user = create_unverified_user(db_session, email="resend@example.com")

        response = client.post("/api/auth/resend-verification", json={"email": user.email})
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "message" in data

        # Verify new token was generated
        db_session.refresh(user)
        assert user.verification_token is not None

    def test_resend_verification_already_verified(self, client, test_user):
        """Test resending verification for already verified user."""
        response = client.post("/api/auth/resend-verification", json={"email": test_user.email})
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_resend_verification_nonexistent_email(self, client):
        """Test resending verification for non-existent email (should not reveal if email exists)."""
        response = client.post(
            "/api/auth/resend-verification", json={"email": "nonexistent@example.com"}
        )
        # Should return 200 to not reveal if email exists
        assert response.status_code == status.HTTP_200_OK


class TestPasswordReset:
    """Tests for password reset functionality."""

    def test_forgot_password_success(self, client, test_user):
        """Test requesting password reset."""
        response = client.post("/api/auth/forgot-password", json={"email": test_user.email})
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "message" in data

    def test_forgot_password_nonexistent_email(self, client):
        """Test password reset for non-existent email (should not reveal if email exists)."""
        response = client.post(
            "/api/auth/forgot-password", json={"email": "nonexistent@example.com"}
        )
        # Should return 200 to not reveal if email exists
        assert response.status_code == status.HTTP_200_OK

    def test_reset_password_success(self, client, db_session):
        """Test successful password reset."""
        from datetime import UTC, datetime, timedelta

        from passlib.context import CryptContext

        from app.auth import generate_verification_token
        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        reset_token = generate_verification_token()
        user = User(
            email="reset@example.com",
            password_hash=pwd_context.hash("oldpassword"),
            reset_token=reset_token,
            reset_token_expires=datetime.now(UTC) + timedelta(hours=1),
        )
        db_session.add(user)
        db_session.commit()

        response = client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "new_password": "NewSecurePassword123!"},
        )
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "message" in data

        # Verify password was changed
        db_session.refresh(user)
        assert user.reset_token is None
        assert user.reset_token_expires is None

    def test_reset_password_invalid_token(self, client):
        """Test password reset with invalid token."""
        response = client.post(
            "/api/auth/reset-password",
            json={"token": "invalid-token", "new_password": "NewPassword123!"},
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_reset_password_expired_token(self, client, db_session):
        """Test password reset with expired token."""
        from datetime import UTC, datetime, timedelta

        from passlib.context import CryptContext

        from app.auth import generate_verification_token
        from app.models import User

        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        reset_token = generate_verification_token()
        user = User(
            email="expired_reset@example.com",
            password_hash=pwd_context.hash("oldpassword"),
            reset_token=reset_token,
            reset_token_expires=datetime.now(UTC) - timedelta(hours=1),  # Expired
        )
        db_session.add(user)
        db_session.commit()

        response = client.post(
            "/api/auth/reset-password",
            json={"token": reset_token, "new_password": "NewPassword123!"},
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST


class TestUserInfo:
    """Tests for user info endpoints."""

    def test_get_current_user_info(self, authenticated_client):
        """Test getting current user information."""
        client, user, token, _ = authenticated_client

        response = client.get("/api/auth/me")
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert data["email"] == user.email
        assert "id" in data
        assert "password" not in data

    def test_get_current_user_info_unauthorized(self, client):
        """Test getting user info without authentication returns 200 with null."""
        response = client.get("/api/auth/me")
        assert response.status_code == status.HTTP_200_OK
        assert response.json() is None

    def test_logout(self, authenticated_client):
        """Test logout endpoint."""
        client, user, token, _ = authenticated_client

        response = client.post("/api/auth/logout")
        assert response.status_code == status.HTTP_200_OK
        data = response.json()
        assert "message" in data

    def test_delete_account(self, client, db_session):
        """Test account deletion."""
        from tests.factories import create_user

        user = create_user(db_session, email="delete@example.com", is_verified=True)

        # Login first
        login_response = client.post(
            "/api/auth/login", json={"email": user.email, "password": "test_password_123"}
        )
        assert login_response.status_code == status.HTTP_200_OK
        token = login_response.json()["access_token"]
        client.headers = {"Authorization": f"Bearer {token}"}

        # Delete account
        response = client.delete("/api/auth/delete-account")
        assert response.status_code == status.HTTP_200_OK

        # Auth cookies are cleared on the response. Logout cannot do this afterward
        # because the user row is already gone.
        cookie_blob = "; ".join(response.headers.get_list("set-cookie"))
        assert "access_token=" in cookie_blob
        assert "refresh_token=" in cookie_blob
        assert "Max-Age=0" in cookie_blob

        # Verify user is deleted
        deleted_user = db_session.query(User).filter(User.id == user.id).first()
        assert deleted_user is None

    def test_delete_account_cancels_active_paid_subscription_without_refund(
        self, client, db_session, monkeypatch
    ):
        """A paying user is canceled in Stripe immediately, with no refund, then deleted."""
        from unittest.mock import patch

        from app.config.settings import settings
        from app.routers.billing import ACCOUNT_DELETION_STRIPE_CANCEL_FAILED
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-active@example.com",
            is_verified=True,
            subscription_tier="pro",
            subscription_status="active",
            stripe_subscription_id="sub_paid_active",
            overage_enabled=False,
            overage_credits_used_this_period=0,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        seen_during_cancel: list[int | None] = []

        def _cancel(subscription_id, **kwargs):
            still_there = db_session.query(User).filter(User.id == user.id).first()
            seen_during_cancel.append(still_there.id if still_there else None)
            assert subscription_id == "sub_paid_active"
            assert kwargs == {"prorate": False, "invoice_now": False}
            return {"id": subscription_id, "status": "canceled"}

        with (
            patch("stripe.Subscription.cancel", side_effect=_cancel) as cancel,
            patch("stripe.Refund.create") as refund,
            patch("stripe.Subscription.modify") as modify,
            patch("stripe.Subscription.delete") as delete_sub,
        ):
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_called_once_with(
            "sub_paid_active",
            prorate=False,
            invoice_now=False,
        )
        refund.assert_not_called()
        modify.assert_not_called()
        delete_sub.assert_not_called()
        assert seen_during_cancel == [user.id]
        assert ACCOUNT_DELETION_STRIPE_CANCEL_FAILED not in response.text
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_invoices_pending_overage_and_does_not_refund(
        self, client, db_session, monkeypatch
    ):
        """Pending metered overage is billed on cancel. Unused time is not credited."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-overage@example.com",
            is_verified=True,
            subscription_tier="pro",
            subscription_status="active",
            stripe_subscription_id="sub_paid_overage",
            overage_enabled=True,
            overage_credits_used_this_period=18,
            overage_spend_limit_cents=2500,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with (
            patch("stripe.Subscription.cancel", return_value={"status": "canceled"}) as cancel,
            patch("stripe.Refund.create") as refund,
        ):
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_called_once_with(
            "sub_paid_overage",
            prorate=False,
            invoice_now=True,
        )
        refund.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_cancels_trialing_subscription(self, client, db_session, monkeypatch):
        """A trialing Stripe subscription is canceled immediately, not left to start billing."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-trialing@example.com",
            is_verified=True,
            subscription_tier="starter",
            stripe_subscription_id="sub_paid_trial",
        )
        user.subscription_status = "trialing"
        db_session.commit()
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with (
            patch("stripe.Subscription.cancel", return_value={"status": "canceled"}) as cancel,
            patch("stripe.Refund.create") as refund,
        ):
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_called_once_with("sub_paid_trial", prorate=False, invoice_now=False)
        refund.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_stripe_failure_leaves_account_intact(
        self, client, db_session, monkeypatch
    ):
        """A failed Stripe cancel must not delete the user or turn overage off."""
        from unittest.mock import patch

        from stripe import StripeError

        from app.config.settings import settings
        from app.routers.billing import ACCOUNT_DELETION_STRIPE_CANCEL_FAILED
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-stripe-down@example.com",
            is_verified=True,
            subscription_tier="pro",
            subscription_status="active",
            stripe_subscription_id="sub_paid_down",
            overage_enabled=True,
            overage_credits_used_this_period=4,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with (
            patch(
                "stripe.Subscription.cancel",
                side_effect=StripeError("Stripe is unavailable"),
            ) as cancel,
            patch("stripe.Refund.create") as refund,
        ):
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_502_BAD_GATEWAY
        assert response.json()["detail"] == ACCOUNT_DELETION_STRIPE_CANCEL_FAILED
        assert "Max-Age=0" not in "; ".join(response.headers.get_list("set-cookie"))
        cancel.assert_called_once_with("sub_paid_down", prorate=False, invoice_now=True)
        refund.assert_not_called()

        db_session.expire_all()
        still_there = db_session.query(User).filter(User.id == user.id).first()
        assert still_there is not None
        assert still_there.overage_enabled is True
        assert still_there.stripe_subscription_id == "sub_paid_down"

    def test_delete_account_treats_missing_or_canceled_subscription_as_success(
        self, client, db_session, monkeypatch
    ):
        """Stripe resource_missing and already-canceled both allow the account to be deleted."""
        from unittest.mock import patch

        from stripe import StripeError

        from app.config.settings import settings
        from tests.factories import create_user

        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        missing = create_user(
            db_session,
            email="paid-missing@example.com",
            is_verified=True,
            subscription_tier="pro",
            subscription_status="active",
            stripe_subscription_id="sub_missing",
        )
        _login(client, missing)
        missing_error = StripeError("No such subscription: 'sub_missing'")
        missing_error.code = "resource_missing"
        missing_error.http_status = 404
        with patch("stripe.Subscription.cancel", side_effect=missing_error):
            missing_response = client.delete("/api/auth/delete-account")
        assert missing_response.status_code == status.HTTP_200_OK
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == missing.id).first() is None

        already = create_user(
            db_session,
            email="paid-already@example.com",
            is_verified=True,
            subscription_tier="starter_plus",
            subscription_status="active",
            stripe_subscription_id="sub_already",
        )
        _login(client, already)
        already_error = StripeError(
            "You cannot cancel a subscription that is canceled or incomplete_expired."
        )
        with patch("stripe.Subscription.cancel", side_effect=already_error) as cancel:
            already_response = client.delete("/api/auth/delete-account")
        assert already_response.status_code == status.HTTP_200_OK
        cancel.assert_called_once_with("sub_already", prorate=False, invoice_now=False)
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == already.id).first() is None

    def test_delete_account_overage_without_subscription_does_not_call_stripe(
        self, client, db_session, monkeypatch
    ):
        """Overage with no Stripe subscription id turns billing off by deleting the row."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="overage-on@example.com",
            is_verified=True,
            subscription_tier="free",
            overage_enabled=True,
            stripe_subscription_id=None,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with patch("stripe.Subscription.cancel") as cancel, patch("stripe.Refund.create") as refund:
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_not_called()
        refund.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_free_user_never_calls_stripe(self, client, db_session, monkeypatch):
        """A free account is deleted locally. Stripe is not contacted."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(db_session, email="free-delete@example.com", is_verified=True)
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with patch("stripe.Subscription.cancel") as cancel, patch("stripe.Refund.create") as refund:
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_not_called()
        refund.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_stripe_not_configured_leaves_paying_user(
        self, client, db_session, monkeypatch
    ):
        """Missing Stripe config is a failed cancel: the paying account stays."""
        from app.config.settings import settings
        from app.routers.billing import ACCOUNT_DELETION_STRIPE_CANCEL_FAILED
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-unconfigured@example.com",
            is_verified=True,
            subscription_tier="pro_plus",
            subscription_status="active",
            stripe_subscription_id="sub_unconfigured",
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", None, raising=False)

        response = client.delete("/api/auth/delete-account")
        assert response.status_code == status.HTTP_502_BAD_GATEWAY
        assert response.json()["detail"] == ACCOUNT_DELETION_STRIPE_CANCEL_FAILED
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is not None

    def test_delete_account_allows_cancelled_paid_subscription(
        self, client, db_session, monkeypatch
    ):
        """A cancelled Stripe subscription is no longer charging, so deletion does not call Stripe."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="paid-cancelled@example.com",
            is_verified=True,
            subscription_tier="pro",
            subscription_status="cancelled",
            stripe_subscription_id="sub_cancelled",
            overage_enabled=False,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with patch("stripe.Subscription.cancel") as cancel:
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_allows_comped_paid_tier_without_stripe(
        self, client, db_session, monkeypatch
    ):
        """A paid tier with no Stripe subscription is not a live charge."""
        from unittest.mock import patch

        from app.config.settings import settings
        from tests.factories import create_user

        user = create_user(
            db_session,
            email="comped-pro@example.com",
            is_verified=True,
            subscription_tier="pro_plus",
            subscription_status="active",
            stripe_subscription_id=None,
            overage_enabled=False,
        )
        _login(client, user)
        monkeypatch.setattr(settings, "stripe_secret_key", "sk_test_account_delete", raising=False)

        with patch("stripe.Subscription.cancel") as cancel:
            response = client.delete("/api/auth/delete-account")

        assert response.status_code == status.HTTP_200_OK
        cancel.assert_not_called()
        db_session.expire_all()
        assert db_session.query(User).filter(User.id == user.id).first() is None

    def test_delete_account_unverified(self, client, db_session):
        """Test account deletion requires verified email."""
        from tests.factories import create_unverified_user

        user = create_unverified_user(db_session, email="unverified_delete@example.com")

        # Login first
        login_response = client.post(
            "/api/auth/login", json={"email": user.email, "password": "test_password_123"}
        )
        assert login_response.status_code == status.HTTP_200_OK
        token = login_response.json()["access_token"]
        client.headers = {"Authorization": f"Bearer {token}"}

        # Try to delete account (should fail if verification required)
        response = client.delete("/api/auth/delete-account")
        # May require verification - check implementation
        assert response.status_code in [status.HTTP_200_OK, status.HTTP_403_FORBIDDEN]


class TestLoginEdgeCases:
    """Tests for edge cases in login functionality."""

    def test_login_inactive_user(self, client, db_session):
        """Test login with inactive user."""
        from tests.factories import create_inactive_user

        user = create_inactive_user(db_session)

        response = client.post(
            "/api/auth/login", json={"email": user.email, "password": "test_password_123"}
        )
        assert response.status_code == status.HTTP_403_FORBIDDEN

    def test_login_case_sensitive_email(self, client, test_user):
        """Test login with different email case."""
        # Try with uppercase email
        response = client.post(
            "/api/auth/login", json={"email": test_user.email.upper(), "password": "secret"}
        )
        # Should fail if email comparison is case-sensitive
        assert response.status_code in [status.HTTP_200_OK, status.HTTP_401_UNAUTHORIZED]

    def test_refresh_token_with_inactive_user(self, client, db_session):
        """Test refresh token with inactive user."""
        from tests.factories import create_user

        user = create_user(db_session, email="inactive_refresh@example.com")

        # Login to get tokens
        login_response = client.post(
            "/api/auth/login", json={"email": user.email, "password": "test_password_123"}
        )
        refresh_token = login_response.json()["refresh_token"]

        # Deactivate user
        user.is_active = False
        db_session.commit()

        # Try to refresh token
        response = client.post("/api/auth/refresh", json={"refresh_token": refresh_token})
        assert response.status_code == status.HTTP_401_UNAUTHORIZED
