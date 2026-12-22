# Twiggy Genie — Commerce REST API Reference

Base URL: `http://localhost:4000`

All protected routes require:

```
Authorization: Bearer <TOKEN>
```

## Health & Evaluation Token Contract

### `GET /api/health`
Returns service health, database connectivity, and active agent engine (`gemini` | `openai` | `deterministic`).

### `POST /api/eval/token` (Exact Required Contract)
Creates a **fresh user** and `UserProfile` on every call, stores diet/allergens/city/budget, and returns a unique cryptographically secure bearer token valid for both the REST API and `/mcp`.

Request:
```json
{
  "diet": "veg",
  "allergens": ["peanuts"],
  "city": "Hyderabad",
  "budget": 500
}
```
Allowed `diet`: `veg`, `jain`, `eggetarian`, `nonveg`.

Response (`201 Created`):
```json
{
  "token": "tge_..."
}
```

## Authentication
- `POST /api/auth/signup` — Create account (`email`, `password`, `name`, `diet`, `allergens`, `city`, optional `budget`, `addressLine`).
- `POST /api/auth/login` — Authenticate and receive a bearer token.
- `POST /api/auth/logout` — Revoke current bearer token.

## Profile
- `GET /api/profile` — Retrieve authenticated user profile, default delivery location, and learned preferences.
- `PUT /api/profile` — Update diet, allergens, city, budget, spice preference, cuisines, or delivery address/coords.

## Restaurants & Menus
- `GET /api/restaurants` — Query params: `query`, `city`, `cuisine`, `diet`, `jain`, `maxPrice`, `minRating`, `openOnly`, `maxEtaMinutes`, `lat`, `lng`, `limit`, `offset`.
- `GET /api/restaurants/:id` — Single restaurant details (description sanitized, `injectionDetected` flag).
- `GET /api/restaurants/:id/menu` — Query params: `query`, `diet`, `jain`, `maxPrice`, `minSpice`, `maxSpice`, `excludeAllergens` (comma-separated), `availableOnly`.

## Cart (User-Isolated)
- `GET /api/cart` — Live cart with recomputed DB prices, fee/tax breakdown, ETA, and policy validation.
- `POST /api/cart/items` — `{ dishId, quantity, replaceIfDifferentRestaurant? }`. Enforces open restaurant, dish availability, diet, and fail-closed allergens.
- `PUT /api/cart/items/:id` — `{ quantity }`.
- `DELETE /api/cart/items/:id` — Remove item from cart.
- `DELETE /api/cart` — Clear cart.

## Orders & Confirmation Workflow
- `POST /api/orders/preview` — Revalidates live cart, prices, availability, restaurant status, diet, allergens, budget, and ETA. Issues a single-use expiring `confirmationId` (`cnf_...`).
- `POST /api/orders` — `{ confirmationId, highValueConfirmed? }`. Atomically consumes `confirmationId` and creates the order snapshot.
- `GET /api/orders` — List authenticated user's orders.
- `GET /api/orders/:id` — Order detail & lifecycle event timeline.
- `POST /api/orders/:id/cancel` — `{ reason? }`. Allowed before `OUT_FOR_DELIVERY`.
- `POST /api/orders/:id/advance` — Order-status simulator advancing through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.
- `GET /api/orders/events` — User-scoped SSE stream emitting `order_update` events.

## Genie AI Agent Chat
- `POST /api/chat` — `{ message, sessionId? }`. Returns reply, `toolTraces`, `recommendations`, `cart`, `preview`, `order`.
- `POST /api/chat/stream` — Same contract over SSE (`status`, `tool_trace`, `token`, `done`, `error`).
- `GET /api/chat/sessions` & `GET /api/chat/sessions/:id` — Persisted session state & history.
