"""Best Response votes. Every route 404s unless VERDICT_V2_ENABLED is set."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field

from ...config.settings import settings
from ...config.verdict_categories import is_classifier_assignable
from ...database import get_db
from ...dependencies import get_current_user, get_current_user_required

if TYPE_CHECKING:
    from sqlalchemy.orm import Session

    from ...models import User
from ...services.verdict_rate_limit import check_verdict_limit
from ...services.verdict_store import (
    VerdictRequestError,
    category_payload,
    empty_verdict_payload,
    get_own_verdict,
    retag_conversation,
    upsert_anonymous_verdict,
    upsert_authenticated_token_verdict,
    upsert_registered_verdict,
    verdict_payload,
)
from ...services.verdict_tokens import VerdictTokenError, decode_verdict_token
from ...utils.request import get_client_ip


def _require_enabled() -> None:
    if not settings.verdict_v2_enabled:
        raise HTTPException(status_code=404, detail="Not found")


class _VerdictRoute(APIRoute):
    """Reject the request before body parsing when the feature flag is off."""

    def get_route_handler(self):
        original = super().get_route_handler()

        async def guarded(request: Request):
            _require_enabled()
            return await original(request)

        return guarded


router = APIRouter(
    tags=["API"],
    route_class=_VerdictRoute,
    dependencies=[Depends(_require_enabled)],
)

_COMPARISON_ID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
_ANON_TOKEN = re.compile(r"^[A-Za-z0-9_-]{16,80}$")


class VerdictUpsertRequest(BaseModel):
    conversation_id: int | None = Field(default=None, ge=1, le=2_147_483_647)
    turn_index: int | None = Field(default=None, ge=0, le=10_000)
    winner_model_id: str | None = Field(default=None, max_length=255)
    verdict_token: str | None = Field(default=None, max_length=4000)
    anon_token: str | None = Field(default=None, max_length=80)
    client: str = Field(default="web", max_length=32)

    def cleaned_winner(self) -> str | None:
        if self.winner_model_id is None:
            return None
        winner = self.winner_model_id.strip()
        return winner or None

    def cleaned_client(self) -> str:
        if self.client in ("web", "extension"):
            return self.client
        return "web"


def _clean_anon_token(raw: str | None) -> str | None:
    if raw is None:
        return None
    token = raw.strip()
    if not token:
        return None
    if not _ANON_TOKEN.fullmatch(token):
        raise HTTPException(status_code=400, detail="Invalid anonymous verdict token")
    return token


def _enforce_limit(
    request: Request, user: User | None, anon_token: str | None, *, write: bool
) -> None:
    keys = [f"ip:{get_client_ip(request)}"]
    if user is not None and user.id is not None:
        keys.append(f"user:{user.id}")
    elif anon_token:
        from ...services.verdict_tokens import anon_key_for

        keys.append(f"anon:{anon_key_for(anon_token)}")
    try:
        check_verdict_limit(keys, write=write)
    except ValueError:
        raise HTTPException(status_code=429, detail="Verdict rate limit exceeded") from None


def _http_error(db: Session, exc: VerdictRequestError) -> HTTPException:
    db.rollback()
    return HTTPException(status_code=exc.status_code, detail=exc.detail)


@router.put("/verdicts")
async def put_verdict(
    body: VerdictUpsertRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
    anon_header: str | None = Header(default=None, alias="X-Verdict-Anon-Token"),
):
    """Upsert the caller's Best Response for one turn, or clear it when winner is null."""
    _require_enabled()
    anon_token = _clean_anon_token(body.anon_token or anon_header)
    _enforce_limit(request, current_user, anon_token, write=True)
    winner = body.cleaned_winner()
    client = body.cleaned_client()

    try:
        if body.conversation_id is not None:
            if current_user is None:
                raise HTTPException(status_code=401, detail="Authentication required")
            if body.turn_index is None:
                raise HTTPException(status_code=422, detail="turn_index is required")
            row = upsert_registered_verdict(
                db,
                current_user,
                conversation_id=body.conversation_id,
                turn_index=body.turn_index,
                winner_model_id=winner,
                client=client,
            )
            if row is None:
                from ...services.verdict_tokens import comparison_id_for

                return empty_verdict_payload(
                    comparison_id=comparison_id_for(body.conversation_id, body.turn_index),
                    conversation_id=body.conversation_id,
                    turn_index=body.turn_index,
                    is_anonymous=False,
                )
            return verdict_payload(row)

        if not body.verdict_token:
            raise HTTPException(
                status_code=422, detail="conversation_id or verdict_token is required"
            )
        try:
            payload = decode_verdict_token(body.verdict_token)
        except VerdictTokenError as exc:
            raise HTTPException(status_code=400, detail=exc.detail) from exc
        if current_user is not None:
            row = upsert_authenticated_token_verdict(
                db,
                current_user,
                payload=payload,
                winner_model_id=winner,
                client=client,
            )
            if row is None:
                return empty_verdict_payload(
                    comparison_id=str(payload["comparison_id"]),
                    conversation_id=payload.get("conversation_id")
                    if isinstance(payload.get("conversation_id"), int)
                    else None,
                    turn_index=int(payload["turn_index"]),
                    is_anonymous=False,
                )
            return verdict_payload(row)
        if anon_token is None:
            raise HTTPException(status_code=401, detail="Anonymous verdict token required")
        row = upsert_anonymous_verdict(
            db,
            anon_token=anon_token,
            payload=payload,
            winner_model_id=winner,
            client=client,
        )
    except VerdictRequestError as exc:
        raise _http_error(db, exc) from exc

    if row is None:
        return empty_verdict_payload(
            comparison_id=payload["comparison_id"],
            conversation_id=None,
            turn_index=int(payload["turn_index"]),
            is_anonymous=True,
        )
    return verdict_payload(row)


@router.get("/verdicts/{comparison_id}")
async def get_verdict(
    comparison_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_current_user),
    anon_header: str | None = Header(default=None, alias="X-Verdict-Anon-Token"),
):
    """Return the caller's pick for one turn. Other people's votes 404."""
    _require_enabled()
    if not _COMPARISON_ID.fullmatch(comparison_id):
        raise HTTPException(status_code=404, detail="Not found")
    anon_token = _clean_anon_token(anon_header) if current_user is None else None
    _enforce_limit(request, current_user, anon_token, write=False)
    if current_user is None and anon_token is None:
        raise HTTPException(status_code=404, detail="Not found")
    row = get_own_verdict(db, comparison_id, user=current_user, anon_token=anon_token)
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    return verdict_payload(row)


class VerdictCategoryUpdate(BaseModel):
    category: str = Field(max_length=64)


@router.get("/verdicts/conversations/{conversation_id}/category")
async def get_conversation_category(
    conversation_id: int,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_required),
):
    """Return the stored category for a conversation the caller owns."""
    _require_enabled()
    if conversation_id < 1 or conversation_id > 2_147_483_647:
        raise HTTPException(status_code=404, detail="Not found")
    _enforce_limit(request, current_user, None, write=False)
    from ...models import Conversation

    conversation = (
        db.query(Conversation)
        .filter(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
        .first()
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Not found")
    return category_payload(conversation)


@router.patch("/verdicts/conversations/{conversation_id}/category")
async def patch_conversation_category(
    conversation_id: int,
    body: VerdictCategoryUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_required),
):
    """Re-tag a conversation. The user's choice wins over the classifier."""
    _require_enabled()
    if conversation_id < 1 or conversation_id > 2_147_483_647:
        raise HTTPException(status_code=404, detail="Not found")
    _enforce_limit(request, current_user, None, write=True)
    category = body.category.strip()
    if not is_classifier_assignable(category):
        raise HTTPException(status_code=422, detail="Unknown category")
    try:
        conversation = retag_conversation(
            db,
            current_user,
            conversation_id=conversation_id,
            category=category,
        )
    except VerdictRequestError as exc:
        raise _http_error(db, exc) from exc
    return category_payload(conversation)
