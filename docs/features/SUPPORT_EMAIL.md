# Support Email

CompareIntel uses `support@compareintel.com` as the primary support contact throughout the application.

## Where it appears

### Email templates

HTML lives in `backend/app/templates/`. `backend/app/email_service.py` loads those files. It does not inline the HTML.

User-facing mail that includes `support@compareintel.com` in the footer:

- `verification_email.html`
- `password_reset_email.html`
- `subscription_confirmation.html`
- `usage_limit_warning.html`
- `trial_expired.html`
- `new_models_added.html`

Operational mail that does **not** include the support address: `new_user_signup.html` (admin notification), `model_availability_report.html`, `new_model_discovery.html`, and `spend_cap_alert.html`. `email_service.py` also sends some of those reports **to** `support@compareintel.com`.

`backend/app/services/unsubscribe.py` includes the same address in its footer HTML.

### Frontend footer

`frontend/src/components/Footer.tsx` renders a `mailto:support@compareintel.com` link. The shared layout includes that footer on the pages that use it.

### User menu

Signed-in users get a **Contact Support** item in `frontend/src/components/auth/UserMenu.tsx`. It is a `mailto:support@compareintel.com` link.

The same address is in the public FAQ, privacy policy, terms, and the JSON-LD on `frontend/index.html`.

## Visibility

- **Pages that use the shared layout:** the footer mailto is visible without signing in
- **Signed-in users:** the user menu adds Contact Support
- **User-facing automated mail:** the templates listed above include the address. Not every template the backend sends does.

## Zoho configuration

These aliases are mailbox setup, not application code. The app only names `support@compareintel.com`.

Recommended aliases, all forwarding to the same inbox:

- `support@compareintel.com` (primary, and the only address in the product)
- `hello@compareintel.com`
- `contact@compareintel.com`
- `help@compareintel.com`

## Files

- Templates: `backend/app/templates/*.html`
- Loader and outbound support mailbox: `backend/app/email_service.py`
- Unsubscribe footer: `backend/app/services/unsubscribe.py`
- Footer: `frontend/src/components/Footer.tsx`
- User menu: `frontend/src/components/auth/UserMenu.tsx`
