"""Skip anonymous UsageLog rows for configured owner/test IP addresses."""

from __future__ import annotations

import ipaddress
import logging
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from sqlalchemy import or_

from .config.settings import settings
from .models import AppSettings, UsageLog

if TYPE_CHECKING:
    from collections.abc import Iterable

    from sqlalchemy.orm import Query, Session

logger = logging.getLogger(__name__)


def parse_ip_or_cidr_entries(raw: str | Iterable[str] | None) -> list[str]:
    """Split a comma-separated string or list into stripped, non-empty entries."""
    if raw is None:
        return []
    if isinstance(raw, str):
        parts = raw.split(",")
    else:
        parts = []
        for item in raw:
            if item is None:
                continue
            parts.extend(str(item).split(","))
    return [part.strip() for part in parts if part and str(part).strip()]


def normalize_ip_or_cidr(entry: str) -> str:
    """Return a canonical IP or CIDR string, or raise ValueError if invalid."""
    raw = (entry or "").strip()
    if not raw:
        raise ValueError("IP or CIDR entry cannot be empty")
    try:
        if "/" in raw:
            return str(ipaddress.ip_network(raw, strict=False))
        return str(ipaddress.ip_address(raw))
    except ValueError as exc:
        raise ValueError(f"Invalid IP or CIDR: {raw!r}") from exc


def validate_and_dedupe_ip_entries(raw: str | Iterable[str] | None) -> list[str]:
    """Validate every entry, canonicalize, and drop duplicates while keeping order."""
    normalized: list[str] = []
    seen: set[str] = set()
    for entry in parse_ip_or_cidr_entries(raw):
        canonical = normalize_ip_or_cidr(entry)
        if canonical in seen:
            continue
        seen.add(canonical)
        normalized.append(canonical)
    return normalized


def serialize_ip_entries(entries: Iterable[str]) -> str | None:
    """Store entries as a comma-separated string, or None when the list is empty."""
    values = [entry for entry in entries if entry]
    if not values:
        return None
    return ",".join(values)


def env_excluded_anonymous_ips() -> list[str]:
    """Parse ANONYMOUS_LOG_EXCLUDED_IPS, skipping invalid values."""
    parsed: list[str] = []
    seen: set[str] = set()
    for entry in parse_ip_or_cidr_entries(settings.anonymous_log_excluded_ips):
        try:
            canonical = normalize_ip_or_cidr(entry)
        except ValueError:
            logger.warning("Ignoring invalid ANONYMOUS_LOG_EXCLUDED_IPS entry: %r", entry)
            continue
        if canonical in seen:
            continue
        seen.add(canonical)
        parsed.append(canonical)
    return parsed


def settings_excluded_anonymous_ips(app_settings: AppSettings | None) -> list[str]:
    """Parse AppSettings.excluded_anonymous_ips, skipping invalid stored values."""
    if app_settings is None:
        return []
    parsed: list[str] = []
    seen: set[str] = set()
    for entry in parse_ip_or_cidr_entries(app_settings.excluded_anonymous_ips):
        try:
            canonical = normalize_ip_or_cidr(entry)
        except ValueError:
            logger.warning("Ignoring invalid stored excluded anonymous IP: %r", entry)
            continue
        if canonical in seen:
            continue
        seen.add(canonical)
        parsed.append(canonical)
    return parsed


def combined_excluded_anonymous_ips(app_settings: AppSettings | None) -> list[str]:
    """Union of database and environment excluded IP/CIDR entries."""
    combined: list[str] = []
    seen: set[str] = set()
    for entry in settings_excluded_anonymous_ips(app_settings) + env_excluded_anonymous_ips():
        if entry in seen:
            continue
        seen.add(entry)
        combined.append(entry)
    return combined


def is_ip_excluded_from_anonymous_logging(ip: str, excluded_entries: Iterable[str]) -> bool:
    """Return True when ip matches any configured excluded IP or CIDR."""
    return ip_matches_excluded_entries(ip, excluded_entries)


def ip_matches_excluded_entries(client_ip: str, entries: Iterable[str]) -> bool:
    """Return True when client_ip matches any IP or CIDR in entries."""
    try:
        address = ipaddress.ip_address((client_ip or "").strip())
    except ValueError:
        return False

    for entry in entries:
        try:
            if "/" in entry:
                network = ipaddress.ip_network(entry, strict=False)
                if address.version == network.version and address in network:
                    return True
            else:
                excluded = ipaddress.ip_address(entry)
                if address == excluded:
                    return True
        except ValueError:
            continue
    return False


def load_app_settings(db: Session) -> AppSettings | None:
    """Load the singleton AppSettings row."""
    return db.query(AppSettings).first()


def should_skip_anonymous_usage_log(
    user_id: int | None,
    client_ip: str,
    db: Session | None = None,
    app_settings: AppSettings | None = None,
) -> bool:
    """Skip UsageLog only for anonymous comparisons from an excluded IP/CIDR."""
    if user_id is not None:
        return False

    settings_row = app_settings
    close_db = False
    session = db
    if settings_row is None:
        if session is None:
            from .database import SessionLocal

            session = SessionLocal()
            close_db = True
        try:
            settings_row = load_app_settings(session)
        finally:
            if close_db and session is not None:
                session.close()

    entries = combined_excluded_anonymous_ips(settings_row)
    return is_ip_excluded_from_anonymous_logging(client_ip, entries)


def current_excluded_anonymous_ip_entries(db: Session) -> list[str]:
    """Union of AppSettings and env excluded IP/CIDR entries."""
    return combined_excluded_anonymous_ips(load_app_settings(db))


def stored_ips_matching_exclusion(db: Session, excluded_entries: Iterable[str]) -> set[str]:
    """Return stored usage_logs IP strings that match the excluded entries."""
    entries = list(excluded_entries)
    if not entries:
        return set()
    stored_ips = {
        row[0]
        for row in db.query(UsageLog.ip_address).filter(UsageLog.ip_address.isnot(None)).distinct()
        if row[0]
    }
    return {ip for ip in stored_ips if is_ip_excluded_from_anonymous_logging(ip, entries)}


def anonymous_usage_logs_query(
    db: Session,
    excluded_ips: set[str] | None = None,
) -> Query:
    """Anonymous usage_logs rows, optionally omitting excluded stored IPs."""
    query = db.query(UsageLog).filter(UsageLog.user_id.is_(None))
    if excluded_ips:
        query = query.filter(
            or_(UsageLog.ip_address.is_(None), ~UsageLog.ip_address.in_(list(excluded_ips)))
        )
    return query


def collect_anonymous_comparison_metrics(
    db: Session,
    *,
    now: datetime | None = None,
    today_start: datetime | None = None,
    week_ago: datetime | None = None,
    month_ago: datetime | None = None,
    day_ago: datetime | None = None,
) -> dict[str, int]:
    """Anonymous-only run/IP/device counts with excluded IPs filtered out."""
    moment = now or datetime.now(UTC).replace(tzinfo=None)
    excluded_entries = current_excluded_anonymous_ip_entries(db)
    excluded_ips = stored_ips_matching_exclusion(db, excluded_entries)
    base = anonymous_usage_logs_query(db, excluded_ips)

    start_today = today_start or datetime.combine(moment.date(), datetime.min.time())
    start_24h = day_ago or (moment - timedelta(hours=24))
    start_7d = week_ago or (moment - timedelta(days=7))
    start_30d = month_ago or (moment - timedelta(days=30))

    def _runs(since: datetime | None = None) -> int:
        query = base
        if since is not None:
            query = query.filter(UsageLog.created_at >= since)
        return int(query.count() or 0)

    def _unique_ips(since: datetime | None = None) -> int:
        query = db.query(UsageLog.ip_address).filter(UsageLog.user_id.is_(None))
        if excluded_ips:
            query = query.filter(
                or_(UsageLog.ip_address.is_(None), ~UsageLog.ip_address.in_(list(excluded_ips)))
            )
        if since is not None:
            query = query.filter(UsageLog.created_at >= since)
        return int(query.distinct().count() or 0)

    unique_devices_all = (
        anonymous_usage_logs_query(db, excluded_ips)
        .filter(UsageLog.browser_fingerprint.isnot(None))
        .with_entities(UsageLog.browser_fingerprint)
        .distinct()
        .count()
        or 0
    )

    return {
        "runs_today": _runs(start_today),
        "unique_ips_today": _unique_ips(start_today),
        "runs_24h": _runs(start_24h),
        "unique_ips_24h": _unique_ips(start_24h),
        "runs_7d": _runs(start_7d),
        "unique_ips_7d": _unique_ips(start_7d),
        "runs_30d": _runs(start_30d),
        "unique_ips_30d": _unique_ips(start_30d),
        "runs_all": _runs(),
        "unique_ips_all": _unique_ips(),
        "unique_devices_all": int(unique_devices_all),
    }
