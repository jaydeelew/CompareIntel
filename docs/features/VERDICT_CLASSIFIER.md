# Verdict category classifier

Phase 3 of Verdict v2 labels the first prompt in a conversation with one Help Me Choose category. The client does not choose it. `cost-effective` and `fast` are never assigned.

The whole pass is off unless `VERDICT_V2_ENABLED` is true. Production compose and deploy scripts do not turn that flag on.

## How a category is chosen

1. A local check in `backend/app/services/verdict_category.py` reads the prompt. Code fences and stack traces are coding. Product wording (`vs`, compare X and Y, which should I buy, specs, pros and cons) is product comparison. `latest` / `today` / `this week`, a URL, or a current price is web research only when web search is on for the composer or every selected model supports it. Otherwise that wording falls through to the topic category, or to general. LaTeX is math. A non-Latin majority is multilingual. An attached image is `images` (the Help Me Choose "Best for vision" id, not a separate `vision` id). Draw / generate-image wording, or image-generation mode, is `image-generation`. Anything left over is `general`. A blank prompt is `general` at confidence 1.0 so it does not call the model. Anonymous vote storage skips a blank prompt and stores no category (`verdict_tokens.py` returns `None` for category, source, and confidence).
2. The check returns a confidence. At 0.75 or above, that label is kept.
3. Below 0.75, and only after the comparison stream has finished, a background task asks `mistralai/mistral-small-3.2-24b-instruct` (override with `VERDICT_CLASSIFIER_MODEL`) for JSON `{"category","confidence"}`. The prompt excerpt is delimited and cut to about 1,500 characters. The request has no user id, no history, and no attachments. OpenRouter provider routing sets `data_collection` to `deny`. The timeout is about 3 seconds, with no retries. A bad payload keeps the local label. Model confidence under 0.6 becomes general.
4. The first prompt of a saved conversation is labeled once. A later prompt does not replace it. Re-tagging (`PATCH /api/verdicts/conversations/{id}/category`, signed in, rate limited) sets `category_source` to `user` and is not overwritten. The route is 404 while the flag is off.
5. Anonymous comparisons have no conversation row. The signed `verdict_token` carries `category`, `category_source`, and `category_confidence`. A vote copies those onto `comparison_verdicts`. If the model pass finishes first, the vote copies that result instead of the local label.

Labels are cached by a SHA-256 of the normalized prompt (Redis when `REDIS_ENABLED` is on, otherwise an in-process cache) so a repeat does not call the model again.

## Spend

Each model call is added to the existing OpenRouter spend counters when those caps are configured, and to its own monthly counter. `VERDICT_CLASSIFIER_MONTHLY_USD_CAP` defaults to `5.0`. At the cap, new prompts stay on the local check.

## Curator labeling bake-off

Not in this change. A later pass can compare this heuristic-plus-model path with a Curator-labeled set before the label is treated as ground truth.

## Privacy policy draft (not on the live page)

The live privacy policy is public and is not behind the Verdict flag. Do not publish this paragraph until the feature leaves dev-only:

> **Prompt categories.** When the Verdict feature is on, CompareIntel may send a short excerpt of the first prompt in a conversation (about 1,500 characters) to a model provider through OpenRouter to choose a topic category. That request does not include your account id, earlier messages, or file attachments, and it asks the provider not to use the text for training. It runs only when a local check is unsure, and it stops for the rest of the month after a small spend cap. You can change the category. We store the category, how it was chosen (local check, model, or your choice), and a confidence number on a saved conversation. Anonymous votes store the same label without your account. We do not sell these labels.

## Migration

`0019_verdict_classifier` adds `category`, `category_source`, `category_confidence`, and `classifier_version` on `conversations`, and `category_confidence` on `comparison_verdicts`.

```bash
cd backend && source venv/bin/activate && alembic upgrade head
```

Production runs the same upgrade from `entrypoint.sh`. The columns are unused while `VERDICT_V2_ENABLED` stays off.
