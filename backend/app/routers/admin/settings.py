"""
Admin app settings and maintenance endpoints.
"""

import os

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ...anonymous_log_exclusions import (
    InvalidExcludedIpError,
    db_excluded_anonymous_ips,
    env_excluded_anonymous_ips,
    serialize_excluded_ip_entries,
)
from ...database import get_db
from ...dependencies import get_current_admin_user, require_admin_role
from ...models import AppSettings
from ...utils.request import get_client_ip
from .helpers import log_admin_action

router = APIRouter()


class AppSettingsUpdate(BaseModel):
    """Admin payload for updating persisted application settings."""

    excluded_anonymous_ips: list[str] = Field(default_factory=list)


def _get_or_create_app_settings(db: Session) -> AppSettings:
    from ...cache import get_cached_app_settings, invalidate_app_settings_cache

    def get_settings():
        return db.query(AppSettings).first()

    settings = get_cached_app_settings(get_settings)

    if not settings:
        settings = AppSettings(anonymous_mock_mode_enabled=False)
        db.add(settings)
        db.commit()
        db.refresh(settings)
        invalidate_app_settings_cache()

    return settings


def _settings_payload(settings: AppSettings, request: Request) -> dict:
    is_development = os.environ.get("ENVIRONMENT") == "development"
    created_at_str = settings.created_at.isoformat() if settings.created_at else None
    updated_at_str = settings.updated_at.isoformat() if settings.updated_at else None

    return {
        "anonymous_mock_mode_enabled": (
            settings.anonymous_mock_mode_enabled if is_development else False
        ),
        "is_development": is_development,
        "created_at": created_at_str,
        "updated_at": updated_at_str,
        "excluded_anonymous_ips": db_excluded_anonymous_ips(settings),
        "anonymous_log_excluded_ips_from_env": env_excluded_anonymous_ips(),
        "current_client_ip": get_client_ip(request),
    }


@router.get("/settings")
async def get_app_settings(
    request: Request,
    current_user=Depends(get_current_admin_user),
    db: Session = Depends(get_db),
):
    """Get global application settings."""
    settings = _get_or_create_app_settings(db)
    return _settings_payload(settings, request)


@router.put("/settings")
async def update_app_settings(
    payload: AppSettingsUpdate,
    request: Request,
    current_user=Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Update persisted application settings."""
    from ...cache import invalidate_app_settings_cache

    try:
        serialized = serialize_excluded_ip_entries(payload.excluded_anonymous_ips)
    except InvalidExcludedIpError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    settings = db.query(AppSettings).first()
    if not settings:
        settings = AppSettings(anonymous_mock_mode_enabled=False)
        db.add(settings)
        db.commit()
        db.refresh(settings)

    previous = db_excluded_anonymous_ips(settings)
    settings.excluded_anonymous_ips = serialized
    db.commit()
    db.refresh(settings)
    invalidate_app_settings_cache()

    updated = db_excluded_anonymous_ips(settings)
    try:
        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="update_excluded_anonymous_ips",
            action_description="Updated excluded IPs for anonymous comparison logging",
            target_user_id=None,
            details={
                "previous_excluded_anonymous_ips": previous,
                "excluded_anonymous_ips": updated,
            },
            request=request,
        )
    except Exception:
        pass

    return _settings_payload(settings, request)


@router.post("/settings/toggle-anonymous-mock-mode")
async def toggle_anonymous_mock_mode(
    request: Request,
    current_user=Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Toggle mock mode for unregistered users."""
    is_development = os.environ.get("ENVIRONMENT") == "development"

    if not is_development:
        raise HTTPException(
            status_code=403,
            detail="Unregistered mock mode is only available in development environment",
        )

    from ...cache import invalidate_app_settings_cache

    settings = db.query(AppSettings).first()

    if not settings:
        settings = AppSettings(anonymous_mock_mode_enabled=False)
        db.add(settings)
        db.commit()
        db.refresh(settings)

    previous_state = settings.anonymous_mock_mode_enabled
    settings.anonymous_mock_mode_enabled = not settings.anonymous_mock_mode_enabled
    db.commit()
    db.refresh(settings)

    invalidate_app_settings_cache()

    try:
        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="toggle_anonymous_mock_mode",
            action_description=f"{'Enabled' if settings.anonymous_mock_mode_enabled else 'Disabled'} unregistered mock mode (dev_mode: {is_development})",
            target_user_id=None,
            details={
                "previous_state": previous_state,
                "new_state": settings.anonymous_mock_mode_enabled,
                "development_mode": is_development,
            },
            request=request,
        )
    except Exception:
        pass

    return {
        "anonymous_mock_mode_enabled": settings.anonymous_mock_mode_enabled,
        "message": f"Unregistered mock mode is now {'enabled' if settings.anonymous_mock_mode_enabled else 'disabled'}",
    }


@router.post("/maintenance/cleanup-usage-logs")
async def cleanup_usage_logs(
    request: Request,
    keep_days: int = 90,
    dry_run: bool = False,
    current_user=Depends(require_admin_role("admin")),
    db: Session = Depends(get_db),
):
    """Cleanup old UsageLog entries by aggregating them into monthly summaries."""
    from ...data_retention import cleanup_old_usage_logs

    try:
        result = cleanup_old_usage_logs(db, keep_days=keep_days, dry_run=dry_run)

        log_admin_action(
            db=db,
            admin_user=current_user,
            action_type="cleanup_usage_logs",
            action_description=f"Cleanup UsageLog entries older than {keep_days} days (dry_run={dry_run})",
            target_user_id=None,
            details=result,
            request=request,
        )

        return result
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Error during cleanup: {str(e)}")
