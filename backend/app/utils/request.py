"""Request utilities."""

from fastapi import Request


def get_client_ip(request: Request) -> str:
    """Return the connecting client IP, not a spoofed forwarded address.

    Production nginx sets ``X-Real-IP`` from ``$remote_addr`` and appends that
    same address to ``X-Forwarded-For``. The leftmost forwarded hop is whatever
    the client sent, so it is not trusted. ``X-Real-IP`` wins when present.
    Otherwise the rightmost forwarded hop is the one the proxy appended.
    """
    real_ip = request.headers.get("X-Real-IP")
    if real_ip and real_ip.strip():
        return real_ip.strip()

    forwarded_for = request.headers.get("X-Forwarded-For")
    if forwarded_for:
        hops = [part.strip() for part in forwarded_for.split(",") if part.strip()]
        if hops:
            return hops[-1]

    if request.client:
        return request.client.host

    return "unknown"
