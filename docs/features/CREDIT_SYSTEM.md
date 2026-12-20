# Credit System

The credit system manages user quotas for AI model comparisons. **Credits are tied to underlying provider cost** (OpenRouter) so expensive models consume more credits than budget models for the same token volume.

## How Credits Work (current behavior)

**Text / chat models**

1. **Primary:** OpenRouter returns **`usage.cost`** (USD charged) on completion. Credits scale as  
   `fractional_credits = USD × CREDITS_PER_DOLLAR` (see `CREDITS_PER_DOLLAR` in `backend/app/config/constants.py`, default 100 credits per $1).
2. **Fallback:** If `cost` is missing, USD is estimated from OpenRouter **list prices** in `backend/openrouter_models.json` (`pricing.prompt` and `pricing.completion` per token) × reported token counts, then converted with `CREDITS_PER_DOLLAR`.
3. **Last resort:** If list pricing is also missing for a model, the legacy **effective-token** formula applies for that model only:  
   `effective_tokens = input + (output × 2.5)`, `credits = effective_tokens ÷ 1000` (logged for follow-up).

**Multi-model compare**

- Fractional credits are summed **across all successful models** in one request.
- The user is charged **whole credits** = `max(1, ceil(total_fractional))` when the fractional total is positive (`finalize_billed_credits` in `backend/app/llm/tokens.py`).
- **0** credits when every model failed (`successful_models == 0`), so nothing is deducted.
- If at least one model succeeded and the fractional total is still 0, `comparison_stream.py` charges **1** credit anyway.

**Image generation**

- Uses OpenRouter `pricing.image` when available: fractional credits = `price × CREDITS_PER_DOLLAR × num_images`.
- Fallback: `IMAGE_CREDITS_PER_GENERATION` per image.
- Same **request-level** rounding as text when combined in one comparison.

**Analytics**

- `UsageLog.actual_cost` stores summed **USD** attributed to the request (API cost, list-price estimate, or implied USD from legacy credits when needed).

On the free tier, image generation uses the same **daily credits** (`DAILY_CREDIT_LIMITS`) and the same **3 models per comparison** (`SUBSCRIPTION_CONFIG["free"]["model_limit"]`) as text. There is no separate daily cap on how many Compare runs you can start in image mode. Signed-out users may run image models that are on the unregistered allow-list. Image models outside that list return **402**. See [IMAGE_GENERATION.md](./IMAGE_GENERATION.md#tier-limits).

**Global OpenRouter spend cap:** free and anonymous compares are also blocked when the Redis-tracked daily/monthly USD budget is exhausted (HTTP 429, “try again later”). Paid users are unaffected unless a separate paid cap is set. See [OPENROUTER_SPEND_CAP.md](../ops/OPENROUTER_SPEND_CAP.md).

## Credit Allocations

| Tier | Price | Credits | Period | Model Access |
|------|-------|---------|--------|--------------|
| Anonymous | Free | 50/day | Daily | Unregistered allow-list |
| Free | Free | 100/day | Daily | Free allow-list; all models during an active trial |
| Starter | See `TIER_PRICING` | 720/month | Monthly | All models |
| Starter+ | See `TIER_PRICING` | 1,600/month | Monthly | All models |
| Pro | See `TIER_PRICING` | 3,300/month | Monthly | All models |
| Pro+ | See `TIER_PRICING` | 6,700/month | Monthly | All models |

**Pay-as-you-go overage (paid tiers):** Beyond the monthly pool, usage can continue at **`OVERAGE_USD_PER_CREDIT`** (currently **$0.013** per credit), flat across paid tiers — see `docs/internal/PRICING_SHEET.md`. Overages are **opt-in** each billing period (see [Overage policy](#overage-policy-pay-as-you-go-for-paid-plans) below).

Monthly pool numbers may be **recalibrated** after observing usage under cost-based credits (`UsageLog.actual_cost`).

## Credit Reset Timing

- **Free/Anonymous:** Credits reset daily at the next midnight in the user's timezone (`reset_daily_credits` in `backend/app/credit_manager.py`).
- **Paid tiers with `stripe_subscription_id`:** `billing_period_start`, `billing_period_end`, and `credits_reset_at` come from Stripe webhooks (`backend/app/routers/billing.py`). `allocate_monthly_credits` refills the pool and does not overwrite those dates.
- **Paid allocation without `stripe_subscription_id`:** `allocate_monthly_credits` sets a 30-day window from the allocation time.

When the **monthly pool is refilled** (new billing period), **overage settings reset** as well: see [Overage policy](#overage-policy-pay-as-you-go-for-paid-plans).

## Model Access Restrictions

Access is an allow-list on the registry, not a price band (`is_model_available_for_tier` in `backend/app/llm/registry.py`):

- **Unregistered:** `model_id in UNREGISTERED_TIER_MODELS`
- **Free:** `model_id in FREE_TIER_MODELS`
- **Free with an active trial** (`trial_ends_at` still in the future): every model
- **Starter, Starter+, Pro, Pro+:** every model

## Overage policy (pay-as-you-go for paid plans)

These rules are what the product enforces in code and UI. They are **not** email alerts; reminders appear **in the app** (account menu, comparison warnings, settings).

### Who can use overages

- **Paid subscription tiers only** (Starter, Starter+, Pro, Pro+). Free and anonymous users do not have overage; they hit the daily pool limit only.

### How charges are counted

- Overage is measured in the same **credits** as the monthly pool. Each overage credit is billed at **`OVERAGE_USD_PER_CREDIT`** (USD). The Settings screen shows an approximate **dollar cap ↔ credit cap** conversion as you type.

### Order credits are consumed

For each successful comparison, whole credits are taken in this order:

1. **Monthly pool** (`monthly_credits_allocated` minus `credits_used_this_period`)
2. **Overage** — only if the user turned **Enable overages** on and is within any spending cap

### Spending cap vs unlimited

- **No limit:** After the monthly pool is empty, overage credits accrue until the billing period ends. Consumed overage is reported to Stripe Billing Meters (`backend/app/stripe_metering.py`) so Stripe can add a metered line item to the subscription invoice at period end.
- **Set a spending cap:** The user sets a **maximum dollar amount** for the period; the app converts that to a maximum number of overage credits. Two things enforce the cap:
  1. **Admit check** (`check_credits_sufficient`) — returns **402** before streaming starts when the reserved-credit estimate would push the user past the remaining cap, so obviously oversized prompts never run. When the user is already at the cap they see an in-app error plus an optional quick **extend limit** button.
  2. **Post-stream deduction** (`deduct_credits`) — the cap is a **hard ceiling**. If actual usage ends up higher than the remaining cap (common when the reserved estimate underestimates real model output), only `min(actual, remaining_cap)` is added to `overage_credits_used_this_period` and reported to Stripe. The user is never billed past the dollar amount they configured; the shortfall is absorbed as platform cost.

  Absorbed events are logged at `WARNING` with a greppable `CREDIT_CAP_ABSORBED` prefix and enough fields (`user_id`, `absorbed_credits`, `absorbed_usd`, `requested_credits`, `billed_credits`, `overage_limit_credits`, `overage_spend_limit_cents`, `overage_used_before`, `usage_log_id`) to aggregate per-user abuse or pricing-model drift. The `CreditTransaction` row for a capped run also suffixes its description `[cap: absorbed N credit(s) ~$X.XXXX beyond overage limit]` for per-row audit.

### Automatic reset each billing period

When monthly credits are **allocated** for a new period (`allocate_monthly_credits`):

- **`overage_enabled`** is set back to **off** — the user must opt in again if they want overages in the new period (avoids surprise charges after a reset).
- **`overage_spend_limit_cents`** is cleared (no cap carried over).
- **`overage_credits_used_this_period`** is reset to **0**.

This is intentional product policy: **overage does not “auto-renew”** across periods without an explicit choice.

### In-app indicators (no threshold emails)

- **Settings → Billing & Overages:** Enable/disable, cap vs unlimited, live dollar-to-credits preview, usage this period.
- **Account menu (dropdown):** When you are using overage credits, an **Overage** line shows used amount, optional cap progress, and estimated USD so far. For monthly plans, a **burn-rate** note may appear if current usage suggests the monthly pool will run out before the period ends (with a pointer to enable overages if they are off).
- **Comparison page:** Warning banners for low pool, overage in use, and hitting the overage cap; capped users may see a one-click **extend limit** control that bumps the dollar cap via the same API as Settings.

Streaming **complete** events can include `overage_enabled`, `overage_credits_used_this_period`, and `overage_limit_credits` so the client stays aligned after each run.

`GET /api/credits/balance` is fetched with client-side caching **disabled** (`enableCache: false` in `frontend/src/services/creditService.ts`). The default 5-minute `apiClient` cache would otherwise return stale balances on back-to-back comparisons and freeze the overage counter in the UI while Stripe and the DB keep advancing.

## Credit Flow

1. **Pre-request:** Frontend blocks submission when the user has no credits remaining.
2. **Validation:** `check_credits_sufficient` (`backend/app/credit_manager.py`) returns a boolean. `POST /api/compare-stream` raises **402** when that check fails for the pre-stream estimate, including allowed overage when overages are on. The same handler returns **402** when a signed-out request includes an image model that is not on the unregistered allow-list. **403** is model-not-in-tier, from the tier check, not from the credit helper.
3. **Processing:** Streaming reads `usage.cost` when present; otherwise list pricing or legacy path.
4. **Deduction:** Whole credits are deducted atomically once per successful comparison: **monthly pool → overage** (when enabled). Overage is hard-capped in `deduct_credits`; any shortfall beyond the cap is absorbed and logged as `CREDIT_CAP_ABSORBED` — see [Spending cap vs unlimited](#spending-cap-vs-unlimited).
5. **Recording:** `CreditTransaction` + `UsageLog` with `actual_cost` and token fields.

## Database Fields

**User model:**

- `monthly_credits_allocated` - Subscription credits for current period
- `credits_used_this_period` - Consumption against the monthly allocation
- `overage_enabled` - User opted into pay-as-you-go overage for the current period
- `overage_spend_limit_cents` - Optional cap in USD cents (`NULL` = unlimited overage while enabled)
- `overage_credits_used_this_period` - Overage credits consumed this billing period (resets with monthly allocation)
- `stripe_customer_id`, `stripe_subscription_id` - Billing integration
- `credits_reset_at`, `billing_period_start`, `billing_period_end`

**UsageLog model:**

- `input_tokens`, `output_tokens`, `effective_tokens` (legacy tally for analytics / rare fallback path)
- `credits_used` - Whole credits charged
- `actual_cost` - USD attributed to the request

## API Endpoints

- `GET /api/credits/balance` - Current credit balance (includes `overage_enabled`, `overage_credits_used_this_period`, `overage_limit_credits` for authenticated users when applicable)
- `GET /api/credits/usage` - Usage history
- `GET /api/billing/overage-settings` - Overage preferences and period metadata (paid tiers)
- `PUT /api/billing/overage-settings` - Update overage on/off, unlimited vs capped, and dollar cap (paid tiers)
- `POST /api/billing/create-checkout-session` - Stripe Checkout (when configured)
- `POST /api/billing/webhooks/stripe` - Stripe webhooks (raw body, signature verified)

## Error Codes

- **402 Payment Required** - Insufficient credits (the route raises this; `check_credits_sufficient` itself returns a boolean), or a signed-out compare includes an image model outside the unregistered allow-list
- **403 Forbidden** - Model not available for user's tier

## Configuration

- Backend: `backend/app/config/constants.py` (`TIER_PRICING`, `MONTHLY_CREDIT_ALLOCATIONS`, `OVERAGE_USD_PER_CREDIT`)
- Frontend: `frontend/src/config/constants.ts` (mirror the same three)
- Stripe price IDs and secrets: environment variables / `backend/app/config/settings.py`

Keep frontend allocation numbers in sync when changing pools.
