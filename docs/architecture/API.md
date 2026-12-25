# CompareIntel API

Checked December 11, 2026 against `backend/app/routers/` and `backend/app/main.py`.

Pydantic models in `backend/app/schemas.py` and `backend/app/routers/api/core.py` are the field-level source. This page lists routes, who can call them, and the shapes that have gone stale in older notes. Auth cookies and password rules are in [AUTH.md](AUTH.md). Credit economics are in [../features/CREDIT_SYSTEM.md](../features/CREDIT_SYSTEM.md).

## Base URL

| | |
|--|--|
| Local API | `http://127.0.0.1:8000` |
| Production API | `https://compareintel.com` |

Every router below except the share HTML page and `/internal` is mounted twice: `/api/...` and `/api/v1/...` (same handler). Examples use `/api`.

`GET https://compareintel.com/api` (no further path) is 404. A live check is `GET https://compareintel.com/api/models` (200, JSON).

The Vite dev server proxies `/api` to the backend. Browser calls from `npm run dev` use that proxy and `credentials: 'include'`.

## Authentication

The browser session is two HTTP-only cookies, `access_token` (30 minutes) and `refresh_token` (7 days). `SameSite=lax`, `Path=/`, `Secure` only when `ENVIRONMENT=production`.

`get_current_user` reads the access cookie first, then `Authorization: Bearer`. Login, register, and refresh set the cookies and also return the tokens in JSON so a non-browser client can use the header.

`GET /api/auth/me` returns the user object when the session is valid and JSON `null` when it is not. It does not return 401 for an anonymous caller. Routes that need a user raise 401 themselves.

Login is locked for 15 minutes after 5 failed attempts from the same IP (in-memory, 429). Logout clears the cookies. Tokens are not stored server-side, so logout does not revoke a token that a client copied earlier.

Password rules, roles, and the anonymous credit limit are in [AUTH.md](AUTH.md).

### Register and login bodies

`POST /api/auth/register` — 201. JSON body: `email`, `password`, optional `recaptcha_token`. Response:

```json
{
  "access_token": "<jwt>",
  "refresh_token": "<jwt>",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "is_verified": false,
    "is_active": true,
    "subscription_tier": "free",
    "subscription_status": "active",
    "subscription_period": "monthly",
    "monthly_overage_count": 0,
    "created_at": "2026-12-11T00:00:00",
    "trial_ends_at": null,
    "is_trial_active": false
  }
}
```

400 if the email is already registered. 422 if the password fails the rules in AUTH.md.

`POST /api/auth/login` — 200, `TokenResponse` only (`access_token`, `refresh_token`, `token_type`). It does not include `user`. 401 for a bad password, 403 if the account is inactive.

`POST /api/auth/refresh` — refresh token in the JSON body (`{"refresh_token": "..."}`) or in the cookie. Response is a new `TokenResponse`, and both cookies are rewritten.

`POST /api/auth/verify-email` — body `{"token": "<6-digit code>"}`. The code is what the email contains. 400 if it is wrong, expired, or already used.

`POST /api/auth/forgot-password` — unknown emails return `{"message": "If the email exists, a reset link has been sent"}`. Known emails return `{"message": "Password reset email sent"}`.

`POST /api/auth/reset-password` — `token`, `new_password`. 200 includes `message` and `email`.

`DELETE /api/auth/delete-account` requires a verified user. When the user has an active or trialing paid Stripe subscription (`subscription_tier` in the paid tiers, `stripe_subscription_id` set, status `active` or `trialing`) or `overage_enabled` is true, the API cancels that Stripe subscription immediately (`Subscription.cancel` with `prorate=false`, not `cancel_at_period_end`) before it deletes the user. That does not create a proration credit or a Refund. If `overage_credits_used_this_period` is greater than zero, the cancel call sets `invoice_now=true` so uninvoiced metered overage is billed. Overage is turned off. A subscription Stripe reports as already canceled or missing is treated as success. If the Stripe cancel call fails, the API returns 502 `We could not cancel your Stripe subscription, so your account was not deleted.` and leaves the user row in place. A free account, a cancelled subscription, or a comped paid tier with no Stripe subscription id is deleted without calling Stripe. On success the account is deleted and the auth cookies are cleared.

`GET` and `POST /api/auth/unsubscribe` are HTML pages (omitted from the OpenAPI schema) for email-list links. `GET /api/auth/test` returns `{"message": "Auth router is working"}`.

## Errors

Most handlers use FastAPI’s `{"detail": "<message>"}`. Request-body validation is 422 with `detail` as a list of `{loc, msg, type}` objects. There is no `code` / `field` wrapper around that.

| Status | When |
|--------|------|
| 400 | Bad input that a route checks itself (temperature, tier name, bad reset token) |
| 401 | Missing session on a route that requires one, or bad credentials |
| 402 | Not enough credits for the compare |
| 403 | Inactive account, or a dev-only route called outside development |
| 404 | Missing row, or any verdict route while `VERDICT_V2_ENABLED` is false |
| 422 | Pydantic validation |
| 429 | Login lockout, OpenRouter spend cap, or other limiter (may include `Retry-After`) |
| 502 | Account deletion could not cancel the Stripe subscription, so the account was left in place |
| 204 | Admin user delete, and unshare |

## Credits and limits

Enforcement is credits only. `backend/app/config/constants.py` says so, and `rate_limiting.py` fills the old daily-response fields with zeros.

| Tier | Credit pool | Models per compare | History entries |
|------|-------------|--------------------|-----------------|
| Unregistered | 50 / day | 3 | 10 (browser) |
| Free | 100 / day | 3 | 3 |
| Starter | 720 / month | 6 | 10 |
| Starter+ | 1,600 / month | 6 | 20 |
| Pro | 3,300 / month | 9 | 40 |
| Pro+ | 6,700 / month | 12 | 80 |

Text credits are OpenRouter USD × 100 (`CREDITS_PER_DOLLAR`), then list price, then a legacy token formula. A positive total is charged as `max(1, ceil(sum))` whole credits. Paid tiers can opt into overage at $0.013 per credit. Image generations have their own credit helper in `llm/image_credits.py`.

`GET /api/rate-limit-status` (optional auth; query `fingerprint`, `timezone`) returns the credit fields plus the zeroed legacy fields:

- Signed in: `credits_allocated`, `credits_used_this_period`, `credits_remaining`, `credits_reset_date`, `subscription_tier`, `authenticated`, `email`, `subscription_status`. `daily_usage`, `daily_limit`, and `remaining_usage` are `0`.
- Anonymous: `credits_allocated` (50), `credits_used_today`, `credits_remaining`, `subscription_tier` `"unregistered"`, `authenticated` false, `ip_address`. The same three legacy fields are `0`. If `fingerprint` is set, `fingerprint_usage` and `fingerprint_remaining` copy those zeros; they are not the credit balance.

`GET /api/credits/balance` is what the UI reads (optional auth, plus `fingerprint` and `timezone` for anonymous). Signed-in payload includes `credits_allocated`, `credits_used_this_period`, `credits_remaining`, `total_credits_used`, period boundaries, `period_type`, `subscription_tier`, and overage fields.

`GET /api/credits/usage` requires auth. Query `page` (default 1) and `per_page` (default 50).

## Compare stream

`POST /api/compare-stream` — optional auth. SSE body (`data: {json}\n\n`).

```json
{
  "input_data": "Explain quantum computing",
  "models": ["provider/model-a", "provider/model-b"],
  "conversation_history": [],
  "attached_images": [],
  "browser_fingerprint": null,
  "conversation_id": null,
  "estimated_input_tokens": null,
  "timezone": "America/Chicago",
  "location": null,
  "enable_web_search": false,
  "temperature": null,
  "top_p": null,
  "max_tokens": null,
  "image_config": null,
  "client_source": null
}
```

Model ids come from `GET /api/models`. `input_data` max length is 300,000 characters. `temperature` is 0–2, `top_p` is 0–1, `max_tokens` is 256 through `OPENROUTER_MAX_OUTPUT_TOKENS` (default 16384). `image_config` is `{"aspect_ratio": "16:9", "image_size": "2K"}` for image models. Each model receives user turns and only its own assistant turns (`model_id`).

Event `type` values:

| type | Meaning |
|------|---------|
| `start` | Model began |
| `chunk` | Text delta (`content`) |
| `reasoning` | Separable reasoning delta (`content`). Not stored as the answer |
| `image` | Image URL (`url`) |
| `keepalive` | Still working |
| `done` | Model finished (`error` boolean) |
| `complete` | All models finished (`metadata`) |
| `error` | Stream failed (`message`) |

The browser reads this with `fetch` and `response.body`, not `EventSource` (`EventSource` cannot POST).

```javascript
const response = await fetch("/api/compare-stream", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    input_data: "Explain quantum computing",
    models: ["provider/model-a"],
  }),
});

const reader = response.body.getReader();
const decoder = new TextDecoder();
let buffer = "";
while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });
  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";
  for (const line of lines) {
    if (!line.startsWith("data: ")) continue;
    const event = JSON.parse(line.slice(6));
    if (event.type === "chunk") {
      console.log(event.model, event.content);
    }
  }
}
```

`POST /api/estimate-tokens` — optional auth. Body: `input_data`, optional `model_id`, optional `conversation_history`. Response: `input_tokens`, `conversation_history_tokens`, `total_input_tokens`, `model_id`.

`GET /api/models` — optional auth. Returns a JSON object:

- `models`: array of model objects (not a map keyed by id), filtered to the caller’s tier
- `models_by_provider`: provider name → array of the same objects
- `user_tier`: `unregistered` when anonymous
- `is_trial_active`

`GET /api/anonymous-mock-mode-status` — public. Outside `ENVIRONMENT=development` the body is `{ "anonymous_mock_mode_enabled": false, "is_development": false }`.

## Conversations

All of these require a signed-in user (401 otherwise). There is no `page` query on the list.

| Method | Path | Notes |
|--------|------|--------|
| GET | `/api/conversations` | Summaries for this user, newest first, after the tier history cap is applied |
| GET | `/api/conversations/{id}` | Detail plus messages. 404 if it is not theirs |
| PATCH | `/api/conversations/{id}` | Body `{ "saved": true|false }`. Response is the summary |
| DELETE | `/api/conversations/{id}` | Delete one |
| DELETE | `/api/conversations/all` | Delete all of this user’s conversations |
| POST | `/api/conversations/import` | Import anonymous history after signup |
| POST | `/api/conversations/breakout` | Single-model thread from a comparison |

## Shares, billing, preferences, verdicts

| Method | Path | Auth | Notes |
|--------|------|------|--------|
| POST | `/api/shares` | Optional | 201. Snapshot of a finished comparison. Response includes `slug`, `url`, and `revoke_token` |
| GET | `/api/shares/{slug}` | Public | 404 if unpublished or unknown |
| POST | `/api/shares/{slug}/unshare` | Optional | 204. Owner session or revoke token |
| GET | `/c/{slug}` | Public | HTML permalink. Not under `/api`. Production nginx proxies this path to the backend |
| POST | `/api/billing/create-checkout-session` | User | Stripe Checkout |
| POST | `/api/billing/create-portal-session` | User | Stripe Customer Portal |
| GET | `/api/billing/overage-settings` | User | |
| PUT | `/api/billing/overage-settings` | User | |
| POST | `/api/billing/webhooks/stripe` | Stripe signature | No user JWT |
| GET | `/api/user/preferences` | User | 401 if anonymous |
| PUT | `/api/user/preferences` | User | |
| PUT | `/api/verdicts` | Optional | 404 unless `VERDICT_V2_ENABLED` |
| GET | `/api/verdicts/{comparison_id}` | Optional | Same flag. Anonymous calls send `X-Verdict-Anon-Token` |
| GET | `/api/verdicts/conversations/{id}/category` | User | Same flag |
| PATCH | `/api/verdicts/conversations/{id}/category` | User | Same flag |
| GET | `/api/geo/photon/reverse` | Public | Reverse geocode proxy |
| GET | `/api/link-preview` | Optional | Rate limited. Real product photo, else an optional Serper Shopping thumbnail when `SERPER_API_KEY` is set, else the site icon |
| GET | `/api/link-preview/image` | Optional | |

## Admin

Prefix `/api/admin`. Callers need `is_admin` and role `admin` or `super_admin`. The stored `moderator` role is not enough for these routes. Delete user and change tier require `super_admin`.

| Method | Path | Role |
|--------|------|------|
| GET | `/api/admin/stats` | admin |
| GET | `/api/admin/analytics/visitors` | admin. Includes anonymous-only (`user_id IS NULL`) run/IP/device counts. Historical rows whose IP matches the excluded anonymous IP/CIDR list are omitted from those anonymous metrics |
| GET | `/api/admin/users` | admin |
| GET | `/api/admin/users/{user_id}` | admin |
| POST | `/api/admin/users` | admin |
| PUT, PATCH | `/api/admin/users/{user_id}` | admin |
| DELETE | `/api/admin/users/{user_id}` | super_admin, **204** empty body |
| POST | `/api/admin/users/{user_id}/reset-password` | admin |
| POST | `/api/admin/users/{user_id}/send-verification` | admin |
| POST | `/api/admin/users/{user_id}/toggle-active` | admin |
| POST | `/api/admin/users/{user_id}/reset-usage` | admin |
| POST | `/api/admin/users/{user_id}/toggle-mock-mode` | admin |
| POST | `/api/admin/users/{user_id}/change-tier` | super_admin. Body field `subscription_tier`: `free`, `starter`, `starter_plus`, `pro`, `pro_plus` |
| GET | `/api/admin/action-logs` | admin |
| GET | `/api/admin/settings` | admin |
| PUT | `/api/admin/settings` | admin. Body field `excluded_anonymous_ips`: IPv4/IPv6 addresses or CIDRs |
| POST | `/api/admin/settings/toggle-anonymous-mock-mode` | admin |
| POST | `/api/admin/maintenance/cleanup-usage-logs` | admin |
| GET | `/api/admin/models` | admin |
| POST | `/api/admin/models/validate` | admin |
| POST | `/api/admin/models/add` | admin |
| POST | `/api/admin/models/add-stream` | admin |
| POST | `/api/admin/models/delete` | admin |
| POST | `/api/admin/models/update-knowledge-cutoff` | admin |
| GET | `/api/admin/search-providers` | admin |
| POST | `/api/admin/search-providers/set-active` | admin |
| GET | `/api/admin/search-providers/test` | admin |
| POST | `/api/admin/search-providers/test-provider` | admin |

Response models (`AdminUserResponse`, `AdminStatsResponse`, and the rest) are in `backend/app/schemas.py`. User payloads use credit fields (`credits_used_this_period`), not a `daily_usage_count` column.

## Process and dev routes

| Method | Path | Notes |
|--------|------|--------|
| GET | `/` | FastAPI process root. Production nginx serves the SPA at `/` and does not proxy this |
| GET | `/health` | Database check on the API process. Not in the production nginx proxy list |
| GET | `/api/model-stats` | No auth. In-memory success/failure counters for **this process**, under the key `model_statistics`. Empty after a restart |
| POST | `/api/dev/reset-rate-limit` | 403 unless `ENVIRONMENT=development` |
| POST | `/api/dev/create-test-user` | 403 unless `ENVIRONMENT=development` |
| GET | `/internal/metrics/host` | `include_in_schema=false`. Bearer `METRICS_TOKEN`. 404 if the token is unset. Nginx proxies this exact path |
| GET | `/internal/ops-stats` | Bearer `OPS_STATS_TOKEN`. 404 if unset. Nginx proxies this exact path. Includes `anonymous_comparisons` with excluded IPs/CIDRs omitted |

## OpenAPI

The FastAPI app does not disable the default docs. On a local API process:

- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`
- Schema: `http://127.0.0.1:8000/openapi.json`

The OpenAPI `info.license` name is `AGPL-3.0-or-later`.

Production nginx (`nginx/nginx.prod.conf`) proxies `/api`, `/c/{slug}`, and two `/internal` paths. It does not proxy `/docs`. `https://compareintel.com/docs` is the site 404 page, not Swagger.
