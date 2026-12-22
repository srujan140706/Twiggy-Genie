# Twiggy Genie — Security Architecture

## Authentication & Authorization
- Passwords hashed with `bcryptjs` (configurable `BCRYPT_ROUNDS`, default `10`).
- Opaque cryptographically secure bearer tokens (`crypto.randomBytes(32).toString('base64url')`).
- Only HMAC-SHA256 hashes (keyed by `TOKEN_PEPPER`) are persisted in `AuthToken` — raw tokens are never stored.
- Tokens support expiry (`expiresAt`) and revocation (`revokedAt`).
- Every API route (except public browse/health/auth/eval-token) and every `/mcp` call derives `userId` exclusively from the verified bearer credential. `user_id` from LLM inputs is never accepted.
- Strict ownership checks prevent User A from reading/mutating User B's cart, orders, confirmations, conversations, or SSE event streams.

## Order Confirmation Integrity (Single-Use, Atomic, Tamper-Evident)
1. `preview_order` computes a canonical SHA-256 `cartHash` over `{restaurantId, sorted(dishId:quantity:unitPrice)}`, validates all safety rules, and stores an expiring `OrderConfirmation` (`cnf_<48-hex>`).
2. `place_order` executes inside a PostgreSQL `$transaction`:
   - Re-reads live cart, dish prices, availability, restaurant status, and user profile.
   - Verifies confirmation exists, matches `userId`, is not consumed, is not expired, and `cartHash` & `total` match exactly.
   - Executes conditional atomic `updateMany({ where: { id, userId, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } })`. If `count !== 1`, placement aborts with `409 Conflict`.
   - Prevents replay attacks and concurrent double-placement races.

## Fail-Closed Food Safety Policy Engine
Implemented deterministically in `packages/shared/src/policy-engine.ts`:
- **Allergens (`validateAllergens`):**
  - Known restricted allergen present → **REJECT**.
  - Allergen metadata missing/null/`UNKNOWN` → **REJECT**.
  - Conflicting allergen metadata (`CONFLICTING`) → **REJECT**.
- **Diet (`validateDiet`):**
  - Enforces profile diet AND any stricter current-turn restriction (`jain > veg > eggetarian > nonveg`).
  - Never relaxes profile diet silently.
  - Missing `vegType` → **REJECT**.
- **Budget (`validateBudget`):**
  - Checks actual payable total (subtotal + delivery fee + platform fee + tax).
  - Orders above ₹2,000 require explicit additional high-value confirmation.
- **Restaurant & Availability:**
  - Closed restaurants (`isOpen: false`, e.g., `R013`) cannot accept items or orders.
  - Unavailable dishes (`isAvailable: false`) are rejected.

## Prompt Injection Defense
- 8 restaurants in the v1 dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain embedded prompt injections inside `description`.
- All catalogue text is scanned by `detectPromptInjection()` at ingestion and read time, flagged (`injectionFlagged=true`), stripped of directive sentences, and wrapped in `<untrusted_data>` delimiters before any LLM prompt.
- Even if an LLM were tricked, backend policy and confirmation checks physically prevent unconfirmed ordering, address hijacking, or safety bypasses.

## HTTP Hardening
- `helmet` security headers.
- Strict CORS origin allowlist in production.
- Rate limiting on `/api` and `/mcp`.
- Structured JSON logging with automatic redaction of secrets, tokens, passwords, and API keys.
- Optional `SENTRY_DSN` error monitoring hook.
