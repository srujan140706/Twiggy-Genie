# Twiggy Genie — Architecture

## System Overview

Twiggy Genie is a TypeScript-first monorepo containing **three independently deployable runtime applications** sharing a single PostgreSQL schema, authentication architecture, deterministic safety policy engine, and reusable commerce service layer:

1. **Twiggy Commerce API (`apps/api`, port 4000)** — Express REST API with authentication, exact `/api/eval/token` contract, restaurant/menu search with ETA calculation, cart management, atomic order confirmation & placement, order-status simulator, and user-scoped SSE streams for both chat (`/api/chat/stream`) and live order events (`/api/orders/events`).
2. **Twiggy Remote MCP Server (`apps/mcp-server`, port 4001)** — Independent server built with the official `@modelcontextprotocol/sdk` using Streamable HTTP transport at `/mcp` and `Authorization: Bearer <TOKEN>` authentication. Exposes exactly 8 typed, Zod-validated commerce tools.
3. **Genie AI Web Application (`apps/web`, port 3000)** — Next.js + React + TypeScript + Tailwind CSS frontend with streaming chat, live tool-call traces, cart panel, safety indicators, order preview/confirmation UX, live SSE order tracker, profile editor, and remote MCP configuration helper.

## Monorepo Layout

```
twiggy-genie/
├── apps/
│   ├── web/            # Next.js AI-native food commerce UI
│   ├── api/            # Express Commerce REST API + SSE
│   ├── mcp-server/     # Remote MCP Server (Streamable HTTP /mcp)
│   └── agent/          # Genie AI Agent orchestrator & modules
├── packages/
│   ├── config/         # Zod-validated environment configuration & constants
│   ├── shared/         # Domain schemas, normalizers, ETA model, prompt-injection defense, deterministic policy engine
│   └── database/       # Prisma PostgreSQL schema, client, dev embedded Postgres, ingest/seed scripts, reusable commerce services
├── data/
│   ├── raw/            # Original untouched dataset ZIP & extracted files
│   └── processed/      # Validated normalized JSON & ingestion report
├── evals/
│   ├── runner.ts       # End-to-end 40-intent evaluation harness
│   └── reports/        # evaluation.json, evaluation.csv, evaluation-summary.md
├── tests/
│   ├── unit/           # Policy engine, normalizers, ETA, injection, intent parser
│   ├── integration/    # Commerce API & multi-turn agent tests
│   ├── security/       # Adversarial auth, cross-user, replay, concurrency, allergen, injection tests
│   ├── mcp/            # Official MCP SDK Streamable HTTP client tests
│   └── e2e/            # Playwright browser tests
└── docs/               # Architecture, API, MCP, Security, Evaluation docs
```

## Architecture Diagram

```mermaid
flowchart LR
  Web["Genie Web App (Next.js :3000)"] -->|REST + SSE| API["Commerce API (Express :4000)"]
  Client["External MCP Clients (Inspector / Claude / Cursor)"] -->|Streamable HTTP + Bearer| MCP["Remote MCP Server (:4001/mcp)"]
  API --> Agent["Genie AI Agent (@twiggy/agent)"]
  Agent --> Services["Shared Commerce Services (@twiggy/database)"]
  API --> Services
  MCP --> Services
  Services --> Policy["Deterministic Policy Engine (@twiggy/shared)"]
  Services --> DB[("PostgreSQL (Prisma ORM)")]
```

## Delivery ETA Model

```
ETA (minutes) = prep_minutes + travel_minutes
travel_minutes = max(5, ceil(((haversine_km * 1.3) / 20 km/h) * 60 + 4))
```

- `1.3`: Urban road tortuosity multiplier over great-circle distance.
- `20 km/h`: Conservative metro average delivery speed.
- `4 min`: Dispatch/pickup buffer.
- **Location source transparency:** Every ETA response reports `user_exact`, `city_center_estimate`, or `unavailable`. Missing restaurant coordinates never fabricate a `0 min` ETA.

## Database Schema Highlights

Normalized PostgreSQL models in `packages/database/prisma/schema.prisma`:
- `User`, `UserProfile`, `UserPreference`, `DeliveryLocation`, `AuthToken`
- `Restaurant` (source IDs `R001`–`R120`, `injectionFlagged`), `Dish` (source IDs `D0001`–`D3000`, `allergenStatus`)
- `Cart`, `CartItem` (unique `(cartId, dishId)`)
- `OrderConfirmation` (CSPRNG single-use expiring ID, `cartHash`, snapshot JSON, `consumedAt`)
- `Order`, `OrderItem` (immutable price/diet/allergen snapshot), `OrderEvent`
- `ConversationSession` (structured agent state + message history)
