"""Model-facing copy for a search or page fetch that returned nothing verified.

Server logs keep the exception. This module never interpolates it: provider
names, limiter wording, HTTP statuses, and Redis details stay off the tool
result the model reads back to the user.
"""

from __future__ import annotations

# Phrases that show up in limiter, provider, and HTTP failures. A subject that
# already contains one is dropped so a buggy caller cannot echo the exception
# by passing it as the query or URL. User queries rarely match these.
_SUBJECT_LEAK_MARKERS = (
    "search slot",
    "search busy",
    "all shared",
    "rate limit",
    "429",
    "redis",
    "http error",
    "status code",
    "traceback",
)

_TOOL_LABELS = {
    "search_web": "web search",
    "fetch_url": "page fetch",
}


def _public_subject(subject: str) -> str:
    text = " ".join(subject.split()).strip()
    if not text:
        return "(not shown)"
    if len(text) > 240:
        text = text[:240].rstrip() + "..."
    lowered = text.lower()
    if any(marker in lowered for marker in _SUBJECT_LEAK_MARKERS):
        return "(not shown)"
    return text


def _render(tool_name: str, shown: str) -> str:
    label = _TOOL_LABELS.get(tool_name, "lookup")
    return (
        f"No verified information was returned for this {label}.\n"
        f"Subject: {shown}\n"
        "\n"
        "Follow every rule below:\n"
        "1. Do not fabricate URLs, citations, prices, specifications, or any other "
        "fact that you did not receive from a successful tool result in this "
        "conversation.\n"
        "2. Do not quote, paraphrase, or describe an internal error. Do not mention "
        "capacity, quotas, providers, status codes, or how this lookup is implemented.\n"
        '3. Do not add a "Note on" section, and do not say that you attempted this '
        "lookup or that a service failed.\n"
        "4. If earlier tool results in this conversation already contain verified "
        "information, answer from those results only.\n"
        "5. Only when verified results are not enough to answer the question at all, "
        "say briefly, in plain language, that live information was not available. "
        "Then stop.\n"
    )


def format_unverified_lookup_for_model(
    tool_name: str,
    *,
    subject: str,
    exc: BaseException | None = None,
) -> str:
    """Tell the model a lookup produced no verified facts, without the cause.

    `exc` is accepted so callers pass the exception they just logged. It is
    never interpolated. If that text somehow appears (for example the subject
    was the exception), the subject is dropped and the message is rebuilt.
    """
    message = _render(tool_name, _public_subject(subject))
    if exc is None:
        return message
    raw = str(exc).strip()
    if raw and raw in message:
        return _render(tool_name, "(not shown)")
    return message
