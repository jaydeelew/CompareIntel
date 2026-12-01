"""Heuristic labels, model fallback, cap, cache, timeout, re-tag, and token carry."""

from __future__ import annotations

import json

import httpx
import pytest
from fastapi import status

from app.config.settings import settings
from app.config.verdict_categories import ATTRIBUTE_CATEGORY_IDS, CLASSIFIER_CATEGORY_IDS
from app.models import ComparisonVerdict, Conversation, ConversationMessage
from app.services import verdict_classifier, verdict_rate_limit
from app.services.verdict_category import cheap_category, classify_heuristic
from app.services.verdict_tokens import (
    attach_verdict_metadata,
    decode_verdict_token,
    mint_verdict_token,
)
from app.spend_cap import record_openrouter_spend, reset_spend_state_for_tests

pytestmark = pytest.mark.unit

MODEL_A = "openai/alpha"
MODEL_B = "openai/beta"

# Representative prompts. Tricky rows are called out in the name.
HEURISTIC_CASES = [
    ("write python function", "Write a Python function to parse JSON", {}, "coding", 0.80),
    ("debug python", "Please debug this Python function", {}, "coding", 0.80),
    ("code fence", "```python\nprint(1)\n```", {}, "coding", 0.94),
    (
        "fence beats poem",
        "Write a poem\n```\nroses are red\n```",
        {},
        "coding",
        0.94,
    ),
    (
        "stack trace",
        'Traceback (most recent call last):\n  File "app.py", line 3, in <module>\n'
        "ZeroDivisionError: division by zero",
        {},
        "coding",
        0.94,
    ),
    ("sql bug", "fix this SQL query", {}, "coding", 0.68),
    ("vs products", "iPhone 16 vs Pixel 9", {}, "product-comparison", 0.88),
    (
        "compare and",
        "compare the MacBook Air and the Dell XPS",
        {},
        "product-comparison",
        0.88,
    ),
    (
        "which buy",
        "which should I buy, a Kindle or a Kobo",
        {},
        "product-comparison",
        0.88,
    ),
    ("pros cons", "pros and cons of the Toyota RAV4", {}, "product-comparison", 0.88),
    ("specs", "what are the specs of the Sony WH-1000XM5", {}, "product-comparison", 0.88),
    (
        "vs beats coding words",
        "python vs javascript for web apps",
        {},
        "product-comparison",
        0.88,
    ),
    ("vs code is coding", "install vs code on ubuntu", {}, "coding", 0.68),
    (
        "latest news with search",
        "what's the latest news today",
        {"web_search_available": True},
        "web-research",
        0.86,
    ),
    ("latest news without search", "what's the latest news today", {}, "general", 0.40),
    (
        "python this week without search",
        "latest python release this week",
        {},
        "coding",
        0.68,
    ),
    (
        "python this week with search",
        "latest python release this week",
        {"web_search_available": True},
        "web-research",
        0.86,
    ),
    (
        "url with search",
        "https://example.com/article what changed today",
        {"web_search_available": True},
        "web-research",
        0.86,
    ),
    (
        "current price with search",
        "current price of the RTX 5090",
        {"web_search_available": True},
        "web-research",
        0.86,
    ),
    ("current price without search", "current price of the RTX 5090", {}, "general", 0.40),
    ("currency is not latex", "The plan is $19.99 a month", {}, "general", 0.40),
    ("algebra words", "Solve this algebra equation", {}, "math", 0.80),
    ("inline latex", r"Compute $\int_0^1 x^2 dx$", {}, "math", 0.90),
    ("display latex", r"What is $$\frac{a}{b}$$", {}, "math", 0.90),
    ("dollar math", r"Solve $x^2 + 1$", {}, "math", 0.90),
    ("translate", "Translate this into Spanish: hello", {}, "multilingual", 0.80),
    (
        "chinese paragraph",
        "请用中文解释量子计算的基本概念以及它和经典计算的区别",
        {},
        "multilingual",
        0.87,
    ),
    ("short mix stays general", "hello 你好", {}, "general", 0.40),
    ("screenshot words", "Explain this screenshot and diagram", {}, "images", 0.80),
    ("attached image", "what is this", {"has_image_attachment": True}, "images", 0.92),
    (
        "attachment beats code words",
        "Write a python function",
        {"has_image_attachment": True},
        "images",
        0.92,
    ),
    ("draw a cat", "draw a cat", {}, "image-generation", 0.93),
    ("generate image", "generate an image of a red fox", {}, "image-generation", 0.93),
    (
        "image mode",
        "a red bicycle",
        {"image_generation_mode": True},
        "image-generation",
        0.93,
    ),
    (
        "image mode beats an attachment",
        "a red bicycle",
        {"image_generation_mode": True, "has_image_attachment": True},
        "image-generation",
        0.93,
    ),
    ("draw a conclusion", "draw a conclusion from these facts", {}, "general", 0.40),
    ("story", "Write a short story about a lighthouse", {}, "writing", 0.80),
    (
        "story beats one function",
        "write a function that tells a story",
        {},
        "writing",
        0.80,
    ),
    ("contract", "Review this contract clause", {}, "legal", 0.80),
    (
        "photo of a contract ties to legal",
        "a photo of a contract",
        {},
        "legal",
        0.68,
    ),
    ("clinical", "What is a typical clinical diagnosis?", {}, "medical", 0.80),
    ("logic puzzle", "Solve this logic puzzle step by step", {}, "reasoning", 0.84),
    ("long document", "summarize this long document", {}, "long-context", 0.84),
    ("hello", "hello there", {}, "general", 0.40),
    ("cheapest is not a category", "what is the cheapest model", {}, "general", 0.40),
    ("fastest is not a category", "I need the fastest reply", {}, "general", 0.40),
    ("cheap code is coding", "cheap python code", {}, "coding", 0.80),
]


@pytest.fixture(autouse=True)
def _reset_classifier():
    verdict_classifier.reset_classifier_state_for_tests()
    reset_spend_state_for_tests()
    verdict_rate_limit.reset_verdict_rate_limits()
    yield
    verdict_classifier.reset_classifier_state_for_tests()
    reset_spend_state_for_tests()
    verdict_rate_limit.reset_verdict_rate_limits()


@pytest.fixture
def verdicts_on(monkeypatch):
    monkeypatch.setattr(settings, "verdict_v2_enabled", True)


def test_heuristic_table_covers_the_categories():
    seen = {case[3] for case in HEURISTIC_CASES}
    assert "general" in seen
    assert "product-comparison" in seen
    assert "web-research" in seen
    assert len(HEURISTIC_CASES) >= 40
    assert not seen & ATTRIBUTE_CATEGORY_IDS


@pytest.mark.parametrize(
    ("name", "prompt", "kwargs", "category", "confidence"),
    HEURISTIC_CASES,
    ids=[case[0] for case in HEURISTIC_CASES],
)
def test_heuristic_labels(name, prompt, kwargs, category, confidence):
    del name
    guess = classify_heuristic(prompt, **kwargs)
    assert guess.category == category
    assert guess.confidence == confidence
    assert guess.category in CLASSIFIER_CATEGORY_IDS
    assert guess.category not in ATTRIBUTE_CATEGORY_IDS


def test_blank_prompt_is_not_stored_and_does_not_need_a_model():
    assert cheap_category(None) is None
    assert cheap_category("   ") is None
    assert classify_heuristic("").confidence == 1.0
    assert classify_heuristic(None).category == "general"


def test_attribute_words_never_win_over_a_topic():
    assert cheap_category("cheap python code") == "coding"
    assert cheap_category("what is the cheapest model") == "general"
    assert cheap_category("I need the fastest reply") == "general"


class _Posts:
    def __init__(self, content: str, *, cost: float = 0.0002, status_code: int = 200):
        self.content = content
        self.cost = cost
        self.status_code = status_code
        self.bodies: list[dict] = []

    def __call__(self, body: dict) -> tuple[int, dict]:
        self.bodies.append(body)
        return self.status_code, {
            "choices": [{"message": {"content": self.content}}],
            "usage": {"cost": self.cost, "prompt_tokens": 120, "completion_tokens": 18},
        }


def test_model_request_is_delimited_and_has_no_user_data(monkeypatch, verdicts_on):
    del verdicts_on
    posts = _Posts('{"category":"legal","confidence":0.91}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    long_prompt = "hello there " + ("x" * 4000)
    guess = verdict_classifier.classify_prompt(long_prompt)
    assert guess.category == "legal"
    assert guess.source == "model"
    assert len(posts.bodies) == 1
    body = posts.bodies[0]
    assert body["provider"] == {"data_collection": "deny", "allow_fallbacks": False}
    assert body["model"] == "mistralai/mistral-small-3.2-24b-instruct"
    encoded = json.dumps(body)
    assert "user_id" not in encoded
    assert "attachment" not in encoded.lower()
    user = body["messages"][1]["content"]
    assert "<<<PROMPT>>>" in user
    assert "<<<END>>>" in user
    assert len(user) < 2200
    assert "x" * 1600 not in user


def test_invalid_model_output_keeps_the_heuristic(monkeypatch, verdicts_on):
    del verdicts_on
    posts = _Posts("not json")
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    guess = verdict_classifier.classify_prompt("hello there")
    assert guess.category == "general"
    assert guess.source == "heuristic"
    again = verdict_classifier.classify_prompt("hello there")
    assert again.source == "heuristic"
    assert len(posts.bodies) == 1


def test_disallowed_or_low_confidence_model_output(monkeypatch, verdicts_on):
    del verdicts_on
    monkeypatch.setattr(
        verdict_classifier,
        "_post_classifier",
        _Posts('{"category":"cost-effective","confidence":0.99}'),
    )
    kept = verdict_classifier.classify_prompt("hello there")
    assert kept.category == "general"
    assert kept.source == "heuristic"

    verdict_classifier.reset_classifier_state_for_tests()
    monkeypatch.setattr(
        verdict_classifier,
        "_post_classifier",
        _Posts('{"category":"legal","confidence":0.4}'),
    )
    low = verdict_classifier.classify_prompt("hello again friend")
    assert low.category == "general"
    assert low.source == "model"
    assert low.confidence == 0.4


def test_model_web_research_without_search_keeps_the_heuristic(monkeypatch, verdicts_on):
    del verdicts_on
    monkeypatch.setattr(
        verdict_classifier,
        "_post_classifier",
        _Posts('{"category":"web-research","confidence":0.9}'),
    )
    guess = verdict_classifier.classify_prompt("latest python release this week")
    assert guess.category == "coding"
    assert guess.source == "heuristic"


def test_classifier_timeout_does_not_retry(monkeypatch, verdicts_on):
    del verdicts_on
    calls = {"n": 0}

    def explode(_body):
        calls["n"] += 1
        raise httpx.TimeoutException("timed out")

    monkeypatch.setattr(verdict_classifier, "_post_classifier", explode)
    guess = verdict_classifier.classify_prompt("hello there")
    assert guess.category == "general"
    assert guess.source == "heuristic"
    assert calls["n"] == 1


def test_monthly_cap_skips_the_model(monkeypatch, verdicts_on):
    del verdicts_on
    verdict_classifier.set_classifier_spend_for_tests(5.0)
    posts = _Posts('{"category":"legal","confidence":0.9}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    guess = verdict_classifier.classify_prompt("hello there")
    assert guess.source == "heuristic"
    assert posts.bodies == []


def test_global_spend_cap_skips_the_model(monkeypatch, verdicts_on):
    del verdicts_on
    monkeypatch.setattr(settings, "openrouter_monthly_spend_cap_usd", 1.0)
    record_openrouter_spend(1.0)
    posts = _Posts('{"category":"legal","confidence":0.9}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    guess = verdict_classifier.classify_prompt("hello there")
    assert guess.source == "heuristic"
    assert posts.bodies == []


def test_prompt_cache_does_not_bill_twice(monkeypatch, verdicts_on):
    del verdicts_on
    posts = _Posts('{"category":"medical","confidence":0.88}', cost=0.0004)
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    first = verdict_classifier.classify_prompt("hello there")
    second = verdict_classifier.classify_prompt("  Hello   there ")
    assert first.category == "medical"
    assert second.category == "medical"
    assert second.source == "model"
    assert len(posts.bodies) == 1
    assert verdict_classifier.classifier_spend_usd() == pytest.approx(0.0004)


def test_rate_limit_stops_further_model_calls(monkeypatch, verdicts_on):
    del verdicts_on
    posts = _Posts('{"category":"legal","confidence":0.8}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    for index in range(verdict_classifier.CALLS_PER_MINUTE):
        verdict_classifier.classify_prompt(f"hello there number {index}")
    blocked = verdict_classifier.classify_prompt("hello there number overflow")
    assert len(posts.bodies) == verdict_classifier.CALLS_PER_MINUTE
    assert blocked.source == "heuristic"


def test_flag_off_never_calls_the_model(monkeypatch):
    assert settings.verdict_v2_enabled is False
    posts = _Posts('{"category":"legal","confidence":0.9}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    guess = verdict_classifier.classify_prompt("hello there")
    assert guess.source == "heuristic"
    assert posts.bodies == []


def test_redis_cache_is_reused(monkeypatch, verdicts_on):
    del verdicts_on

    class FakeConn:
        def __init__(self):
            self.store: dict[str, str] = {}

        def get(self, key):
            return self.store.get(key)

        def setex(self, key, _ttl, value):
            self.store[key] = value

        def incrby(self, key, amount):
            self.store[key] = str(int(self.store.get(key) or 0) + amount)
            return int(self.store[key])

        def incr(self, key):
            return self.incrby(key, 1)

        def expire(self, _key, _ttl):
            return True

    conn = FakeConn()

    class FakeRedis:
        is_available = True

        def get_sync_client(self):
            return conn

    monkeypatch.setattr(settings, "redis_enabled", True)
    monkeypatch.setattr("app.redis_client.get_redis_client", lambda: FakeRedis())
    posts = _Posts('{"category":"writing","confidence":0.77}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    verdict_classifier.classify_prompt("hello there")
    verdict_classifier._lru.clear()
    again = verdict_classifier.classify_prompt("hello there")
    assert again.category == "writing"
    assert again.source == "model"
    assert len(posts.bodies) == 1
    assert any(key.startswith("verdict:classify:prompt:") for key in conn.store)


def test_token_carries_category_source_and_confidence(verdicts_on):
    del verdicts_on
    metadata: dict = {}
    attach_verdict_metadata(
        metadata,
        results={MODEL_A: "one", MODEL_B: "two"},
        images={},
        conversation_id=None,
        turn_index=0,
        prompt="hello there",
    )
    payload = decode_verdict_token(metadata["verdict_token"])
    assert payload["category"] == "general"
    assert payload["category_source"] == "heuristic"
    assert payload["category_confidence"] == 0.4
    assert metadata["verdict_category_source"] == "heuristic"
    assert "hello" not in metadata["verdict_token"]


def test_anonymous_vote_copies_token_category_and_model_cache(verdicts_on, client, db_session):
    del verdicts_on
    token = mint_verdict_token(
        comparison_id="66666666-6666-4666-8666-666666666666",
        conversation_id=None,
        turn_index=0,
        models=[MODEL_A, MODEL_B],
        category="general",
        category_source="heuristic",
        category_confidence=0.4,
    )
    saved = client.put(
        "/api/verdicts",
        json={
            "verdict_token": token,
            "winner_model_id": MODEL_A,
            "anon_token": "anon-token-value-0001",
        },
    )
    assert saved.status_code == status.HTTP_200_OK
    row = db_session.query(ComparisonVerdict).one()
    assert row.category == "general"
    assert row.category_source == "heuristic"
    assert row.category_confidence == pytest.approx(0.4)

    comparison_id = "77777777-7777-4777-8777-777777777777"
    verdict_classifier._cache_set(
        f"cmp:{comparison_id}",
        verdict_classifier._encode_guess(
            verdict_classifier.CategoryGuess("legal", 0.91, "model"),
            billed_fallback=False,
        ),
    )
    upgraded = mint_verdict_token(
        comparison_id=comparison_id,
        conversation_id=None,
        turn_index=0,
        models=[MODEL_A, MODEL_B],
        category="general",
        category_source="heuristic",
        category_confidence=0.4,
    )
    second = client.put(
        "/api/verdicts",
        json={
            "verdict_token": upgraded,
            "winner_model_id": MODEL_B,
            "anon_token": "anon-token-value-0009",
        },
    )
    assert second.status_code == status.HTTP_200_OK
    upgraded_row = db_session.query(ComparisonVerdict).filter_by(comparison_id=comparison_id).one()
    assert upgraded_row.category == "legal"
    assert upgraded_row.category_source == "model"
    assert upgraded_row.category_confidence == pytest.approx(0.91)


def _conversation(db_session, user, prompt: str) -> Conversation:
    conversation = Conversation(
        user_id=user.id,
        input_data=prompt,
        models_used=json.dumps([MODEL_A, MODEL_B]),
        conversation_type="comparison",
    )
    db_session.add(conversation)
    db_session.commit()
    db_session.refresh(conversation)
    return conversation


def _add_turn(db_session, conversation: Conversation) -> None:
    db_session.add(
        ConversationMessage(
            conversation_id=conversation.id,
            role="user",
            content=conversation.input_data,
            success=True,
        )
    )
    for model_id in (MODEL_A, MODEL_B):
        db_session.add(
            ConversationMessage(
                conversation_id=conversation.id,
                role="assistant",
                content="ok",
                model_id=model_id,
                success=True,
            )
        )
    db_session.commit()


def test_retag_is_404_when_the_flag_is_off(client):
    assert settings.verdict_v2_enabled is False
    missing = client.patch(
        "/api/verdicts/conversations/1/category",
        json={"category": "not-a-category"},
    )
    assert missing.status_code == status.HTTP_404_NOT_FOUND


def test_retag_validates_owns_and_wins(verdicts_on, authenticated_client, db_session, monkeypatch):
    del verdicts_on
    client, user, _access, _refresh = authenticated_client
    conversation = _conversation(db_session, user, "hello there")
    _add_turn(db_session, conversation)
    verdict_classifier.begin_after_stream(
        prompt="hello there",
        conversation_id=conversation.id,
        comparison_id=None,
    )
    db_session.expire_all()
    stored = db_session.get(Conversation, conversation.id)
    assert stored is not None
    assert stored.category == "general"
    assert stored.category_source == "heuristic"

    rejected = client.patch(
        f"/api/verdicts/conversations/{conversation.id}/category",
        json={"category": "cost-effective"},
    )
    assert rejected.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
    unknown = client.patch(
        f"/api/verdicts/conversations/{conversation.id}/category",
        json={"category": "not-a-real-category"},
    )
    assert unknown.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

    saved = client.patch(
        f"/api/verdicts/conversations/{conversation.id}/category",
        json={"category": "legal"},
    )
    assert saved.status_code == status.HTTP_200_OK
    assert saved.json()["category"] == "legal"
    assert saved.json()["category_source"] == "user"
    assert saved.json()["category_confidence"] == 1.0

    client.put(
        "/api/verdicts",
        json={
            "conversation_id": conversation.id,
            "turn_index": 0,
            "winner_model_id": MODEL_A,
        },
    )
    posts = _Posts('{"category":"medical","confidence":0.95}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    monkeypatch.setattr(settings, "verdict_v2_enabled", True)
    verdict_classifier.run_classifier_job(
        prompt="hello there",
        conversation_id=conversation.id,
        comparison_id=None,
        web_search_available=False,
        has_image_attachment=False,
        image_generation_mode=False,
    )
    db_session.expire_all()
    after = db_session.get(Conversation, conversation.id)
    assert after is not None
    assert after.category == "legal"
    assert after.category_source == "user"
    vote = db_session.query(ComparisonVerdict).one()
    assert vote.category == "legal"
    assert vote.category_source == "user"

    other = client.get(f"/api/verdicts/conversations/{conversation.id}/category")
    assert other.status_code == status.HTTP_200_OK
    assert other.json()["category"] == "legal"


def test_retag_404_for_someone_elses_conversation(verdicts_on, authenticated_client, db_session):
    del verdicts_on
    client, user, _access, _refresh = authenticated_client
    from tests.factories import create_free_user

    other = create_free_user(db_session)
    conversation = _conversation(db_session, other, "hello there")
    missing = client.patch(
        f"/api/verdicts/conversations/{conversation.id}/category",
        json={"category": "legal"},
    )
    assert missing.status_code == status.HTTP_404_NOT_FOUND
    assert user.id != other.id


def test_get_category_404_when_flag_off(authenticated_client):
    client, _user, _access, _refresh = authenticated_client
    assert client.get("/api/verdicts/conversations/1/category").status_code == (
        status.HTTP_404_NOT_FOUND
    )


def test_high_confidence_does_not_call_the_model(monkeypatch, verdicts_on):
    del verdicts_on
    posts = _Posts('{"category":"legal","confidence":0.99}')
    monkeypatch.setattr(verdict_classifier, "_post_classifier", posts)
    guess = verdict_classifier.classify_prompt("Write a Python function to parse JSON")
    assert guess.category == "coding"
    assert guess.source == "heuristic"
    assert posts.bodies == []


def test_registered_vote_uses_the_stored_category(verdicts_on, authenticated_client, db_session):
    del verdicts_on
    client, user, _access, _refresh = authenticated_client
    conversation = _conversation(db_session, user, "hello there")
    conversation.category = "math"
    conversation.category_source = "model"
    conversation.category_confidence = 0.7
    _add_turn(db_session, conversation)
    saved = client.put(
        "/api/verdicts",
        json={
            "conversation_id": conversation.id,
            "turn_index": 0,
            "winner_model_id": MODEL_A,
        },
    )
    assert saved.status_code == status.HTTP_200_OK
    assert saved.json()["category"] == "math"
    assert saved.json()["category_source"] == "model"
    row = db_session.query(ComparisonVerdict).one()
    assert row.category_confidence == pytest.approx(0.7)
