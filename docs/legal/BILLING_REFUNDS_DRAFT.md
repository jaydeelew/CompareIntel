# Billing, refunds, and subscriptions (draft for counsel)

**Status:** Draft for legal review. This is not user-facing Terms of Service. The app does not publish a separate Billing and refunds article.

Checked against `backend/app/routers/billing.py` and `backend/app/credit_manager.py` on 2026-12-11. The source license for the software is AGPL-3.0-or-later. That is not a billing term.

## What the code does today

Counsel should not assume a grace period, tax collection, or a refund workflow that the app does not implement.

- **Checkout.** `POST /api/billing/create-checkout-session` creates a Stripe Checkout Session in `subscription` mode for one monthly Price (`STRIPE_PRICE_STARTER`, `STRIPE_PRICE_STARTER_PLUS`, `STRIPE_PRICE_PRO`, or `STRIPE_PRICE_PRO_PLUS`). List amounts in code are $9, $19, $39, and $79. The same routes are also mounted at `/api/v1/...`.
- **Portal.** `POST /api/billing/create-portal-session` opens the Stripe Customer Portal. Card data stays with Stripe. There is no in-app card form.
- **Webhooks.** `POST /api/billing/webhooks/stripe` handles `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, and `customer.subscription.deleted`. See [STRIPE_WEBHOOK_RUNBOOK.md](../ops/STRIPE_WEBHOOK_RUNBOOK.md).
- **Failed payment.** There is no `invoice.payment_failed` handler and no grace window in this code. `customer.subscription.updated` writes `subscription_status = "active"` whenever it applies a subscription. `customer.subscription.deleted` sets the tier to `free` immediately, clears the Stripe subscription id, turns overage off, and resets the user onto the free daily credit allotment.
- **Credits.** A paid invoice calls `allocate_monthly_credits`, which sets `monthly_credits_allocated` to that tier's pool and sets `credits_used_this_period` back to 0. Unused credits are not added to the next period. The same reset clears overage usage and sets `overage_enabled` back to false, so overage is opt-in again each cycle. Free and unregistered credits reset on a daily schedule, not by rolling a balance forward.
- **Overage.** Paid tiers can enable a spend cap. Credits past the monthly pool are reported to a Stripe Billing Meter at `OVERAGE_USD_PER_CREDIT` ($0.013). Usage past the cap is absorbed by the platform (`CREDIT_CAP_ABSORBED`) and is not sent to Stripe. Settings: `GET` and `PUT /api/billing/overage-settings`.
- **Taxes.** No Stripe Tax call and no tax-inclusive flag in this repository.
- **Plan changes.** A second checkout for the same active tier is rejected. Changing or canceling a live subscription without deleting the account is the Customer Portal (`cancel_at_period_end` is Stripe's portal behavior, not an application call). Downgrading there keeps the current plan until the billing period ends.
- **Account deletion.** `DELETE /api/auth/delete-account` cancels an active or trialing paid subscription, or a subscription while overage is on, immediately via `Subscription.cancel` with `prorate=false` before the user row is deleted. That does not create a proration credit and does not call `Refund`. If `overage_credits_used_this_period` is greater than zero, `invoice_now=true` bills that metered usage. Overage is turned off. A missing or already canceled subscription is treated as success. Any other Stripe failure returns 502 and leaves the account in place. Deleting a paid account cancels the Stripe subscription immediately. The rest of the billing period is forfeited with no prorated refund. Downgrading to the free plan instead keeps the plan until the period ends.
- **Support.** The published address is `support@compareintel.com` (footer, account menu, and email templates). There is no in-app refund button.

## Topics to cover in production policy

1. **Subscription billing** — recurring monthly charges, renewal, and the failed-payment behavior above (no coded grace period; deletion downgrades immediately). Tell users that Stripe hosts the card data and the Customer Portal.
2. **Taxes** — whether prices are exclusive or inclusive of applicable taxes. The app does not calculate tax.
3. **Credits** — monthly pools do not roll over. State the daily reset for free and unregistered use, and that turning on overage does not carry into the next period unless the user enables it again.
4. **Refunds** — time windows, partial periods, and chargebacks. The product has no self-serve refund. The request path is `support@compareintel.com`.
5. **Subprocessors** — Stripe (payments) and OpenRouter (model inference). Link them from the Privacy Policy.
6. **Plan changes** — upgrades, downgrades, and cancellation go through the Stripe Customer Portal. Say whether any proration is Stripe's default or something Jack configures in the Dashboard. The application does not implement proration itself.

Replace this draft with counsel-approved copy in the public Terms of Service, Privacy Policy, and a short Billing and refunds help article linked from checkout and account settings. Until that copy exists, do not treat this file as a customer promise.
