# Database schema

Checked December 11, 2026 against `backend/app/models.py` and `backend/migrations/`.

CompareIntel uses SQLAlchemy. Local default is SQLite (`sqlite:///./data/compareintel.db` in `backend/app/config/settings.py`). Production is PostgreSQL. The URL `postgresql://` is rewritten to `postgresql+psycopg2://` in `database.py`.

The model classes in `backend/app/models.py` are the column reference below. Production schema changes ship as Alembic revisions. See [migrations/README.md](../../backend/migrations/README.md).

## How tables are created

Two mechanisms, and they are not the same switch:

| `ENVIRONMENT` | `backend/entrypoint.sh` | App startup (`main.py` lifespan) |
|---------------|-------------------------|----------------------------------|
| `development` (the default) | `uvicorn --reload`. Does **not** run Alembic | `Base.metadata.create_all` |
| `production` | `alembic upgrade head`, then Gunicorn | Does **not** call `create_all` |
| Anything else | `alembic upgrade head`, then Gunicorn | `create_all`, because the check is `!= "production"` |

`database.init_db()` also calls `create_all`. The app lifespan does not call `init_db()`.

New columns need an Alembic revision. `create_all` does not alter an existing SQLite file, so a local database created before a model change stays on the old shape until it is deleted or migrated.

Current revisions live in `backend/migrations/versions/` (initial schema through `20261207_000000_add_users_created_at_index.py`).

## Entity relationships

```
User
├── UserPreference (1:1, cascade delete)
├── Conversation (1:N, cascade delete)
├── UsageLog (1:N, user_id set NULL)
├── CreditTransaction (1:N, cascade delete)
├── SubscriptionHistory (1:N, cascade delete)
├── PaymentTransaction (1:N, cascade delete)
├── AdminActionLog (1:N, set NULL)
├── SharedComparison (owner_user_id set NULL)
└── ComparisonVerdict (user_id set NULL; voter_key rewritten on user delete)

Conversation
├── ConversationMessage (1:N, cascade delete)
├── Conversation (parent_conversation_id set NULL for breakouts)
└── ComparisonVerdict (conversation_id set NULL)

UsageLog → CreditTransaction (related_usage_log_id set NULL)

ProcessedStripeWebhook, UsageLogMonthlyAggregate, AppSettings — no user foreign key
```

## User

**Table:** `users`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `email` | String(255) | Unique, indexed |
| `password_hash` | String(255) | Bcrypt hash |
| `is_verified` | Boolean | Email verification status |
| `is_active` | Boolean | Account active status |
| `verification_token` | String(255) | 6-digit email code |
| `verification_token_expires` | DateTime | Code expiration |
| `reset_token` | String(255) | Password reset token |
| `reset_token_expires` | DateTime | Reset token expiration |
| `subscription_tier` | String(50) | `free` / `starter` / `starter_plus` / `pro` / `pro_plus` |
| `subscription_status` | String(50) | `active` / `cancelled` / `expired` |
| `subscription_period` | String(20) | `monthly` / `yearly` |
| `subscription_start_date` | DateTime | Subscription start |
| `subscription_end_date` | DateTime | Subscription end |
| `role` | String(50) | `user` / `moderator` / `admin` / `super_admin` |
| `is_admin` | Boolean | Admin flag. Required in addition to `role` for admin routes |
| `admin_permissions` | Text | JSON permissions |
| `mock_mode_enabled` | Boolean | Mock model responses |
| `stripe_customer_id` | String(255) | Stripe customer ID |
| `stripe_subscription_id` | String(255) | Stripe subscription ID |
| `overage_enabled` | Boolean | Opted into pay-as-you-go overage |
| `overage_spend_limit_cents` | Integer | Optional cap in cents. NULL means no dollar cap |
| `overage_credits_used_this_period` | Integer | Overage credits consumed this period |
| `trial_ends_at` | DateTime | Trial end. NULL means no trial |
| `monthly_credits_allocated` | Integer | Credits for the current period (daily pool for free) |
| `credits_used_this_period` | Integer | Credits consumed this period |
| `total_credits_used` | Integer | Lifetime credits |
| `billing_period_start` | DateTime | Billing period start |
| `billing_period_end` | DateTime | Billing period end |
| `credits_reset_at` | DateTime | Next credit reset |
| `monthly_overage_count` | Integer | Overage response count |
| `overage_reset_date` | Date | Overage reset date |
| `last_access` | DateTime | Last site access |
| `created_at` | DateTime | Creation time, indexed |
| `updated_at` | DateTime | Last update |

There is no `daily_usage_count` column. Credit fields replaced it.

**Computed:** `credits_remaining` = max(0, `monthly_credits_allocated` - `credits_used_this_period`). `is_trial_active` is true when `trial_ends_at` is in the future.

Deleting a user anonymizes `comparison_verdicts` rows in a `before_delete` hook (clears `user_id`, rewrites `voter_key`) and then the foreign keys above apply.

## UserPreference

**Table:** `user_preferences`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, unique, cascade delete |
| `preferred_models` | Text | JSON array of model IDs |
| `theme` | String(50) | `light` / `dark` |
| `email_notifications` | Boolean | Email notifications |
| `usage_alerts` | Boolean | Usage alerts |
| `timezone` | String(50) | IANA timezone |
| `zipcode` | String(10) | Optional US ZIP |
| `remember_state_on_logout` | Boolean | Keep composer state across logout |
| `hide_hero_utility_tiles` | Boolean | Hide the home capability row |
| `remember_text_advanced_settings` | Boolean | Persist temperature, top_p, max_tokens |
| `remember_image_advanced_settings` | Boolean | Persist image aspect ratio and size |
| `text_composer_advanced` | Text | JSON object |
| `image_composer_advanced` | Text | JSON object |
| `created_at` | DateTime | Creation time |
| `updated_at` | DateTime | Last update |

## Conversation

**Table:** `conversations`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, cascade delete |
| `title` | String(255) | Optional title |
| `input_data` | Text | Prompt |
| `models_used` | Text | JSON array of model IDs |
| `conversation_type` | String(20) | `comparison` or `breakout` |
| `parent_conversation_id` | Integer | FK → `conversations.id`, set NULL |
| `breakout_model_id` | String(255) | Model id for a breakout |
| `composer_temperature` | Float | Text composer setting |
| `composer_top_p` | Float | Text composer setting |
| `composer_max_tokens` | Integer | Text composer setting |
| `composer_web_search_enabled` | Boolean | Web search toggle for this thread |
| `category` | String(64) | Verdict category for the first prompt |
| `category_source` | String(32) | `heuristic`, `model`, or `user` |
| `category_confidence` | Float | Classifier confidence |
| `classifier_version` | String(32) | Classifier version |
| `composer_aspect_ratio` | String(32) | Image composer |
| `composer_image_size` | String(32) | Image composer |
| `file_contents` | Text | JSON extracts and images for follow-ups |
| `client_source` | String(32) | `web` by default. `extension` when the client says so |
| `saved` | Boolean | Saved entries are kept when history is trimmed |
| `created_at` | DateTime | Creation time, indexed |
| `updated_at` | DateTime | Last update |

Signed-in history length is `HISTORY_ENTRY_LIMITS` in `config/constants.py` (free 3, starter 10, starter+ 20, pro 40, pro+ 80). Oldest unsaved rows are removed. Unregistered history is not in this table. It stays in the browser, cap 3.

## ConversationMessage

**Table:** `conversation_messages`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `conversation_id` | Integer | FK → `conversations.id`, cascade delete |
| `model_id` | String(255) | Null on user messages |
| `role` | String(20) | `user` or `assistant` |
| `content` | Text | Message body |
| `images` | Text | JSON array of image URLs for image-generation replies |
| `input_tokens` | Integer | User turns |
| `output_tokens` | Integer | Assistant turns |
| `success` | Boolean | Processing succeeded |
| `processing_time_ms` | Integer | Processing time |
| `created_at` | DateTime | Creation time |

## UsageLog

**Table:** `usage_logs`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, nullable, set NULL |
| `ip_address` | String(45) | IPv4 or IPv6 |
| `browser_fingerprint` | String(64) | SHA-256 hash |
| `models_used` | Text | JSON array of model IDs |
| `input_length` | Integer | Input length |
| `models_requested` | Integer | Models requested |
| `models_successful` | Integer | Successful responses |
| `models_failed` | Integer | Failed responses |
| `processing_time_ms` | Integer | Total time |
| `input_tokens` | Integer | Input tokens |
| `output_tokens` | Integer | Output tokens |
| `total_tokens` | Integer | Combined tokens |
| `effective_tokens` | Integer | Legacy tally (input + output × 2.5). Billing is cost-based |
| `credits_used` | DECIMAL(10,4) | Credits charged |
| `actual_cost` | DECIMAL(10,4) | USD attributed to the call |
| `estimated_cost` | DECIMAL(10,4) | Estimated USD |
| `is_overage` | Boolean | Included overage |
| `overage_charge` | DECIMAL(10,4) | Overage charge |
| `created_at` | DateTime | Creation time, indexed |

## CreditTransaction

**Table:** `credit_transactions`

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, cascade delete |
| `transaction_type` | String(50) | `credit_manager` writes `allocation` and `usage`. The column comment also names `purchase`, `refund`, and `expiration` |
| `credits_amount` | Integer | Positive or negative |
| `description` | Text | Human-readable description |
| `related_usage_log_id` | Integer | FK → `usage_logs.id`, nullable, set NULL |
| `created_at` | DateTime | Creation time |

## UsageLogMonthlyAggregate

**Table:** `usage_log_monthly_aggregates`. Unique on (`year`, `month`).

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `year` | Integer | Year |
| `month` | Integer | Month (1–12) |
| `total_comparisons` | Integer | Comparisons |
| `total_models_requested` | Integer | Models requested |
| `total_models_successful` | Integer | Successful responses |
| `total_models_failed` | Integer | Failed responses |
| `total_input_tokens` | BigInteger | Input tokens |
| `total_output_tokens` | BigInteger | Output tokens |
| `total_effective_tokens` | BigInteger | Sum of legacy effective-token tallies |
| `avg_input_tokens` | DECIMAL | Average input tokens |
| `avg_output_tokens` | DECIMAL | Average output tokens |
| `avg_output_ratio` | DECIMAL | Output/input ratio |
| `total_credits_used` | DECIMAL | Credits |
| `avg_credits_per_comparison` | DECIMAL | Average credits |
| `total_actual_cost` | DECIMAL | API cost |
| `total_estimated_cost` | DECIMAL | Estimated cost |
| `model_breakdown` | Text | JSON by model |
| `created_at` | DateTime | Creation time |
| `updated_at` | DateTime | Last update |

## SubscriptionHistory

**Table:** `subscription_history`. The model and migrations define this table. Current billing code updates `users` and does not insert these rows.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, cascade delete |
| `previous_tier` | String(50) | Previous tier |
| `new_tier` | String(50) | New tier |
| `period` | String(20) | `monthly` / `yearly` |
| `amount_paid` | DECIMAL(10,2) | Payment amount |
| `stripe_payment_id` | String(255) | Stripe id |
| `reason` | String(100) | `upgrade` / `downgrade` / `renewal` / `cancellation` / `initial` |
| `created_at` | DateTime | Creation time |

## PaymentTransaction

**Table:** `payment_transactions`. Defined on the model and created by migrations. Current application code does not insert these rows.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `user_id` | Integer | FK → `users.id`, cascade delete |
| `stripe_payment_intent_id` | String(255) | Stripe payment intent |
| `amount` | DECIMAL(10,2) | Amount |
| `currency` | String(3) | Currency (USD) |
| `status` | String(50) | `pending` / `succeeded` / `failed` / `refunded` |
| `description` | Text | Description |
| `created_at` | DateTime | Creation time |

## AdminActionLog

**Table:** `admin_action_logs`. Both user foreign keys use `ON DELETE SET NULL`.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `admin_user_id` | Integer | FK → `users.id` |
| `target_user_id` | Integer | FK → `users.id` |
| `action_type` | String(100) | Action type |
| `action_description` | Text | Description |
| `details` | Text | JSON details |
| `ip_address` | String(45) | IP address |
| `user_agent` | Text | User agent |
| `created_at` | DateTime | Creation time |

## AppSettings

**Table:** `app_settings`. One row, `id` 1.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key (always 1) |
| `anonymous_mock_mode_enabled` | Boolean | Mock mode for anonymous users in development |
| `excluded_anonymous_ips` | Text | Comma-separated IPs/CIDRs omitted from anonymous usage logging |
| `active_search_provider` | String(50) | For example `brave` or `tavily` |
| `search_provider_config` | Text | JSON provider config |
| `web_search_enabled` | Boolean | Web search enabled |
| `created_at` | DateTime | Creation time |
| `updated_at` | DateTime | Last update |

## ProcessedStripeWebhook

**Table:** `processed_stripe_webhooks`. Unique on `stripe_event_id`.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `stripe_event_id` | String(255) | Stripe event id |
| `created_at` | DateTime | When the event was processed |

## SharedComparison

**Table:** `shared_comparisons`. Public snapshot. No account email is stored.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `slug` | String(16) | Unique public id |
| `prompt` | Text | Prompt text |
| `snapshot_json` | Text | Immutable comparison snapshot |
| `is_public` | Boolean | Unpublished rows 404 |
| `owner_user_id` | Integer | FK → `users.id`, nullable, set NULL |
| `revoke_token_hash` | String(64) | Hash of the unshare token |
| `created_at` | DateTime | Creation time, indexed |

## ComparisonVerdict

**Table:** `comparison_verdicts`. One Best Response pick. The prompt text is not stored. Routes that write these rows 404 unless `VERDICT_V2_ENABLED` is set.

Unique on (`comparison_id`, `voter_key`). A partial unique index allows one anonymous row per `comparison_id`.

| Column | Type | Description |
|--------|------|-------------|
| `id` | Integer | Primary key |
| `comparison_id` | String(36) | Comparison id |
| `conversation_id` | Integer | FK → `conversations.id`, nullable, set NULL |
| `turn_index` | Integer | Turn within the conversation |
| `user_id` | Integer | FK → `users.id`, nullable, set NULL |
| `anon_key` | String(64) | Anonymous token hash |
| `voter_key` | String(80) | `u:<user id>` or an anonymous key. Rewritten on account deletion |
| `is_anonymous` | Boolean | Anonymous vote |
| `category` | String(64) | Category |
| `category_source` | String(32) | Who assigned the category |
| `category_confidence` | Float | Confidence |
| `winner_model_id` | String(255) | Picked model. Null when cleared |
| `successful_model_ids` | Text | JSON array |
| `model_count` | Integer | Models in the comparison |
| `counts_for_ranking` | Boolean | Latest non-cleared pick for this conversation and voter |
| `voter_weight` | Float | Ranking weight |
| `selection_changes` | Integer | How many times the pick changed |
| `client` | String(32) | `web` by default |
| `created_at` | DateTime | Creation time |
| `updated_at` | DateTime | Last update |
