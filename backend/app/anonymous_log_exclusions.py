"""IP and CIDR exclusions for anonymous comparison usage logging."""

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


class InvalidExcludedIpError(ValueError):
    """Raised when an excluded IP or CIDR entry cannot be parsed."""


def split_excluded_ip_entries(raw: str | None) -> list[str]:
    """Split a comma- or newline-separated IP/CIDR string into trimmed entries."""
    if not raw:
        return []
    entries: list[str] = []
    for chunk in raw.replace("\n", ",").split(","):
        item = chunk.strip()
        if item:
            entries.append(item)
    return entries


def canonicalize_excluded_ip_entry(entry: str) -> str:
    """Return a canonical IPv4/IPv6 address or CIDR string.

    Raises:
        InvalidExcludedIpError: If the entry is empty or not a valid IP/CIDR.
    """
    value = entry.strip()
    if not value:
        raise InvalidExcludedIpError("IP or CIDR entry cannot be empty")
    try:
        if "/" in value:
            return str(ipaddress.ip_network(value, strict=False))
        return str(ipaddress.ip_address(value))
    except ValueError as exc:
        raise InvalidExcludedIpError(
            f"Invalid IP or CIDR '{entry}'. Use an IPv4 or IPv6 address, "
            "or CIDR notation such as 203.0.113.10 or 203.0.113.0/24."
        ) from exc


def normalize_excluded_ip_entries(entries: Iterable[str]) -> list[str]:
    """Validate, canonicalize, and deduplicate excluded IP/CIDR entries."""
    normalized: list[str] = []
    seen: set[str] = set()
    for entry in entries:
        stripped = str(entry).strip()
        if not stripped:
            continue
        canonical = canonicalize_excluded_ip_entry(stripped)
        if canonical not in seen:
            seen.add(canonical)
            normalized.append(canonical)
    return normalized


def serialize_excluded_ip_entries(entries: Iterable[str]) -> str | None:
    """Serialize validated entries for AppSettings storage."""
    normalized = normalize_excluded_ip_entries(entries)
    if not normalized:
        return None
    return ",".join(normalized)


def parse_excluded_ip_entries_lenient(raw: str | None) -> list[str]:
    """Parse stored or env entries, skipping invalid values."""
    parsed: list[str] = []
    seen: set[str] = set()
    for entry in split_excluded_ip_entries(raw):
        try:
            canonical = canonicalize_excluded_ip_entry(entry)
        except InvalidExcludedIpError:
            logger.warning("Ignoring invalid anonymous log excluded IP entry: %s", entry)
            continue
        if canonical not in seen:
            seen.add(canonical)
            parsed.append(canonical)
    return parsed


def env_excluded_anonymous_ips() -> list[str]:
    """Return excluded IPs configured through ANONYMOUS_LOG_EXCLUDED_IPS."""
    return parse_excluded_ip_entries_lenient(settings.anonymous_log_excluded_ips)


def db_excluded_anonymous_ips(app_settings: AppSettings | None) -> list[str]:
    """Return excluded IPs stored on the AppSettings row."""
    if app_settings is None:
        return []
    return parse_excluded_ip_entries_lenient(getattr(app_settings, "excluded_anonymous_ips", None))


def combined_excluded_anonymous_ips(db: Session) -> list[str]:
    """Union of database and environment excluded IP/CIDR entries."""
    app_settings = db.query(AppSettings).first()
    combined: list[str] = []
    seen: set[str] = set()
    for entry in db_excluded_anonymous_ips(app_settings) + env_excluded_anonymous_ips():
        if entry not in seen:
            seen.add(entry)
            combined.append(entry)
    return combined


def ip_matches_excluded_entries(client_ip: str, entries: Iterable[str]) -> bool:
    """Return True when client_ip matches any excluded address or CIDR."""
    try:
        address = ipaddress.ip_address((client_ip or "").strip())
    except (ValueError, AttributeError):
        return False

    for entry in entries:
        try:
            if "/" in entry:
                network = ipaddress.ip_network(entry, strict=False)
                if address.version == network.version and address in network:
                    return True
            elif address == ipaddress.ip_address(entry):
                return True
        except ValueError:
            continue
    return False


def is_ip_excluded_from_anonymous_logging(ip: str, excluded_entries: Iterable[str]) -> bool:
    """Shared write-time and query-time IP/CIDR matcher."""
    return ip_matches_excluded_entries(ip, excluded_entries)


def should_skip_anonymous_usage_log(user_id: int | None, client_ip: str, db: Session) -> bool:
    """Skip UsageLog inserts for anonymous comparisons from excluded IPs."""
    if user_id is not None:
        return False
    return is_ip_excluded_from_anonymous_logging(client_ip, combined_excluded_anonymous_ips(db))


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
    excluded_ips = stored_ips_matching_exclusion(db, combined_excluded_anonymous_ips(db))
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
