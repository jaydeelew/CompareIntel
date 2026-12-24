# Context Window Management

Follow-up comparisons are limited by **input-token capacity**, not by a fixed message count. The frontend warns as the smallest selected model's input window fills, and it disables follow-up submit when that window is exceeded. The backend sends the conversation history it receives. It does not truncate that history.

There is no extended-interaction mode, no per-message threshold at 6 / 10 / 14 / 20 / 24, and no `daily_extended_usage` column.

## Token counting

Implementation: `backend/app/llm/tokens.py`. `backend/app/model_runner.py` re-exports these functions.

```python
def estimate_token_count(text: str, model_id: str | None = None) -> int
def count_conversation_tokens(messages: list, model_id: str | None = None) -> int
```

`estimate_token_count` picks a tokenizer from the model id when one is passed:

- Anthropic models use the Anthropic count-tokens client when it is available.
- Llama, Mistral, DeepSeek, Qwen, and the other providers listed in `tokens.py` use a Hugging Face tokenizer when one is available.
- OpenAI `gpt-4o` ids use tiktoken `o200k_base`. Other OpenAI ids use `cl100k_base`.
- Anything else, and any tokenizer failure, uses tiktoken `cl100k_base`.
- If tiktoken itself fails, the fallback is `len(text) // 4`.

`count_conversation_tokens` sums `estimate_token_count` for each message and adds 4 tokens per message for formatting overhead.

The pinned dependency is `tiktoken==0.14.0` in `backend/requirements.txt`.

`POST /api/estimate-tokens` (`backend/app/routers/api/core.py`) uses the same functions. The composer calls it from `frontend/src/services/compareService.ts` (`estimateTokens`).

## Limits that are enforced

| Limit | Value | Where |
| --- | --- | --- |
| Request body `input_data` | 300,000 characters | `INPUT_DATA_MAX_LENGTH` in `backend/app/schemas.py` |
| Client composer cap | 280,000 characters | `MAX_INPUT_DATA_CHARS` in `frontend/src/config/constants.ts` |
| Completion tokens sent to OpenRouter | default 16384 | `openrouter_max_output_tokens` in `backend/app/config/settings.py` |
| Caller `max_tokens` | 256 through that cap | `POST /api/compare-stream` in `backend/app/routers/api/core.py` |
| Follow-up input window | smallest selected model's `max_input_tokens` | `TokenUsageDisplay.tsx` |

Comments in `backend/app/config/constants.py` still mention an old standard tier (5,000 characters, 4,000 output tokens) and an extended tier (15,000 characters, 8,192 output tokens). Those tiers are not enforced. Output length is the single OpenRouter cap above. Credit limits are documented in [CREDIT_SYSTEM.md](./CREDIT_SYSTEM.md).

## Frontend warnings

`frontend/src/components/comparison/TokenUsageDisplay.tsx` computes usage only in follow-up mode, and only when the selected models publish `max_input_tokens`. It uses the **smallest** of those limits.

```
percentageRemaining = max(0, 100 - (current input tokens + history tokens) / minMaxInputTokens * 100)
isExceeded = totalInputTokens > minMaxInputTokens
```

Accurate counts come from `POST /api/estimate-tokens` on the expanded prompt (600ms debounce). Until that returns, the ring falls back to `estimateTokensSimple` in `frontend/src/services/sseProcessor.ts` (`ceil(length / 4)` on non-empty text). That fallback does not add raw file byte sizes.

`frontend/src/components/comparison/ContextWarning.tsx` maps the remaining percentage to a message. Warnings render only when `tokenUsageInfo` is set (follow-up with a known limit).

| Remaining capacity | Level | Icon | Message |
| --- | --- | --- | --- |
| ≤ 75% | Info | ℹ️ | Reminder: Starting a new comparison helps keep responses sharp and context-focused. |
| ≤ 50% | Medium | 🎯 | Pro tip: Fresh comparisons provide more focused and relevant responses! |
| ≤ 25% | High | 💡 | Consider starting a fresh comparison! New conversations help maintain optimal context and response quality. |
| ≤ 10% | Critical | ✨ | Time for a fresh start! Starting a new comparison will give you the best response quality and speed. |
| 0% | Critical | 🚫 | Maximum input capacity reached. Please start a fresh comparison for continued assistance. |
| Exceeded | Critical | ⚠️ | You've exceeded the maximum input capacity. Inputs may be truncated. Starting a new comparison is strongly recommended for best results. |

`ComparisonForm.tsx` sets `hardSubmitDisabled` when `isFollowUpMode && tokenUsageInfo.isExceeded`. The submit control's accessible name is `Input capacity exceeded - inputs may be truncated`. A first comparison (not a follow-up) is not blocked by this check.

The usage line above the composer (`renderUsagePreview` in `frontend/src/pages/MainPage.tsx`) shows how many models are selected and the credit balance (or overage usage when the monthly pool is exhausted and overages are on). It does not count extended interactions.

The account menu shows credit and overage progress (`frontend/src/components/auth/UserMenu.tsx`). It does not show a separate extended-interaction meter.

## Not implemented

- `truncate_conversation_history` does not exist.
- `call_openrouter` and `call_openrouter_streaming` forward the history they are given. They do not cap it at 20 messages.
- `is_extended_interaction`, `conversation_message_count`, and an Extended mode button are not in the API or the composer.
- `daily_extended_usage` is not a `User` column. A few type stubs still name the field; the ORM model does not.
- There is no purchase flow for "extended interactions" or "regular interactions." Paid overage is credit-based. See [CREDIT_SYSTEM.md](./CREDIT_SYSTEM.md).

Per-model history filtering is separate and is documented in [PER_MODEL_CONVERSATION_HISTORY.md](./PER_MODEL_CONVERSATION_HISTORY.md).
