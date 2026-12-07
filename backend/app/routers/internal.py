"""Internal (non-public) endpoints. Hidden from OpenAPI; not for product clients."""

from __future__ import annotations

import hmac
from typing import TYPE_CHECKING, Annotated, Any

from fastapi import APIRouter, Header, HTTPException, Request

from ..config import settings
from ..database import get_db
from ..host_metrics import collect_host_metrics
from ..ops_stats import collect_ops_stats, consume_ops_stats_rate_limit
from ..utils.request import get_client_ip

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

router = APIRouter(prefix="/internal", include_in_schema=False)


def _bearer_token(authorization: str | None) -> str:
    if not authorization:
        return ""
    scheme, separator, token = authorization.partition(" ")
    if not separator or scheme.lower() != "bearer":
        return ""
    return token


def _metrics_token_matches(provided: str, expected: str) -> bool:
    try:
        return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))
    except (TypeError, ValueError):
        return False


@router.get("/metrics/host")
def get_host_metrics(
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """Return host memory/swap/disk snapshot for Pulse. Disabled when token unset."""
    expected = settings.metrics_token
    if not expected:
        raise HTTPException(status_code=404, detail="Not Found")
    provided = _bearer_token(authorization)
    if not _metrics_token_matches(provided, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    return collect_host_metrics()


def _ops_stats_session(request: Request) -> tuple[Any, Session]:
    """Open a DB session only after auth, honoring test dependency overrides."""
    provider = request.app.dependency_overrides.get(get_db, get_db)
    generator = provider()
    return generator, next(generator)


@router.get("/ops-stats", include_in_schema=False)
def get_ops_stats(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> dict[str, Any]:
    """Read-only sizes and counts. Disabled (404) when OPS_STATS_TOKEN is unset.

    The database is opened only after the token check, so a disabled route
    stays a 404 even when the database is down.
    """
    expected = settings.ops_stats_token
    if not expected:
        raise HTTPException(status_code=404, detail="Not Found")
    if not consume_ops_stats_rate_limit(get_client_ip(request)):
        raise HTTPException(status_code=429, detail="Too Many Requests")
    provided = _bearer_token(authorization)
    if not _metrics_token_matches(provided, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
    generator, db = _ops_stats_session(request)
    try:
        return collect_ops_stats(db)
    finally:
        generator.close()
