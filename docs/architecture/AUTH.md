# Authentication and authorization

Checked December 11, 2026 against `backend/app/auth.py`, `backend/app/dependencies.py`, `backend/app/utils/cookies.py`, and `backend/app/routers/auth.py`. Route bodies are in [API.md](API.md).

CompareIntel uses HS256 JWTs. The browser stores them in HTTP-only cookies. Non-browser clients can send `Authorization: Bearer` instead. The server checks the cookie first.

## Tokens

| Token | Lifetime | Claims |
|-------|----------|--------|
| Access | 30 minutes | `sub` (user id), `exp`, `type: "access"` |
| Refresh | 7 days | `sub`, `exp`, `type: "refresh"` |

Passwords are hashed with bcrypt, 12 rounds.

Password rules (register, reset, and `validate_password_strength`): at least 8 characters, one digit, one uppercase letter, one lowercase letter, and one character from `!@#$%^&*()_+-=[]{};':"\|,.<>/?`.

Email verification uses a 6-digit code stored in `users.verification_token`. `POST /api/auth/verify-email` expects that code in `token`.

## Cookies

`set_auth_cookies` in `backend/app/utils/cookies.py`:

| Cookie | Max-Age | Flags |
|--------|---------|--------|
| `access_token` | 30 minutes | `HttpOnly`, `Path=/`, `SameSite=lax`, `Secure` when `ENVIRONMENT` is `production` |
| `refresh_token` | 7 days | same |

The frontend sends `credentials: 'include'` (`frontend/src/services/api/interceptors.ts`). `AuthContext` does not keep the JWTs in JavaScript.

## Flows

| Step | What happens |
|------|----------------|
| Register | `POST /api/auth/register` creates the user, emails a 6-digit code, returns tokens plus a small `user` object, and sets both cookies. Status 201 |
| Login | `POST /api/auth/login` checks the password, returns `TokenResponse` (tokens only), and sets both cookies. Five failures from one IP lock that IP for 15 minutes (in-memory) |
| Session check | `GET /api/auth/me` returns the user, or JSON `null` if there is no session |
| Refresh | `POST /api/auth/refresh` reads the refresh cookie, or `refresh_token` in the body if the body is present. Issues a new pair and rewrites the cookies. The client refreshes on a 14-minute interval |
| Logout | `POST /api/auth/logout` requires a user and clears the cookies. It does not record a server-side revocation list |
| Delete account | `DELETE /api/auth/delete-account` requires a verified user. An active or trialing paid Stripe subscription, or overage billing, is canceled immediately first (`prorate=false`, no refund or credit; pending metered overage is invoiced). Overage is turned off. If that Stripe cancel fails, the API returns 502 and does not delete the account. Otherwise it deletes the account and clears the auth cookies |

## Roles

`users.role` may be `user`, `moderator`, `admin`, or `super_admin`. `users.is_admin` must also be true for admin routes.

`require_admin_role` ranks `moderator` < `admin` < `super_admin`. Routes that use `get_current_admin_user` require `admin` or higher, so a `moderator` row cannot call them. Deleting a user and changing a tier require `super_admin`. No route calls `require_admin_role("moderator")`.

## Anonymous callers

Someone who is not signed in can compare, within the unregistered limits in `backend/app/config/constants.py`:

- **50 credits per day** (local midnight), not a cap of 10 model responses
- **3 models** per comparison

Usage is counted by IP address and, when the client sends one, a browser fingerprint (user agent, screen, timezone, canvas, WebGL), stored as a SHA-256 hash. Counters live in Redis when `REDIS_ENABLED` is set, otherwise in process memory.

`GET /api/rate-limit-status` still includes `daily_usage`, `daily_limit`, and `remaining_usage`. Those fields are always `0`. Read `credits_allocated`, `credits_used_today`, and `credits_remaining` instead. See [API.md](API.md).

## Status codes on auth routes

| Status | Meaning |
|--------|---------|
| 401 | Wrong email or password, bad or missing refresh token |
| 403 | Account inactive, or login lockout is not this code (lockout is 429) |
| 400 | Email already registered, bad or expired verification code or reset token |
| 422 | Password or email failed validation |
| 429 | Too many failed logins from this IP |
