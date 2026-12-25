"""IP and CIDR exclusions for anonymous comparison usage logging."""

from __future__ import annotations

import ipaddress
import logging
from typing import TYPE_CHECKING

from .config.settings import settings
from .models import AppSettings

if TYPE_CHECKING:
    from collections.abc import Iterable

    from sqlalchemy.orm import Session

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
        address = ipaddress.ip_address(client_ip.strip())
    except (ValueError, AttributeError):
        return False

    for entry in entries:
        try:
            if "/" in entry:
                if address in ipaddress.ip_network(entry, strict=False):
                    return True
            elif address == ipaddress.ip_address(entry):
                return True
        except ValueError:
            continue
    return False


def should_skip_anonymous_usage_log(user_id: int | None, client_ip: str, db: Session) -> bool:
    """Skip UsageLog inserts for anonymous comparisons from excluded IPs."""
    if user_id is not None:
        return False
    return ip_matches_excluded_entries(client_ip, combined_excluded_anonymous_ips(db))
