# Twiggy Genie

> **Autonomous, safety-verified AI food commerce ecosystem** — featuring an Express + Prisma + PostgreSQL Commerce API, an independent Streamable HTTP Remote MCP Server, a tool-calling Genie AI Agent, and a Next.js AI-native Web Application.

## Project Objective

Twiggy Genie enables users (and external MCP-compatible AI clients such as Claude Desktop, Cursor, and MCP Inspector) to order food safely in natural language or Hinglish:

> *"Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."*

Every order flows through a **deterministic, fail-closed safety policy engine** and a **single-use, expiring, atomic order confirmation workflow** backed by PostgreSQL transactions. Untrusted catalogue text (including prompt injections in restaurant descriptions) is sanitized and never allowed to override user preferences or system rules.

## Architecture

- **`apps/api` (port 4000)** — Twiggy Commerce REST API + SSE streams (`/api/chat/stream`, `/api/orders/events`)
- **`apps/mcp-server` (port 4001)** — Independent Remote MCP Server using the official `@modelcontextprotocol/sdk` (Streamable HTTP at `/mcp`, Bearer auth, exactly 8 tools)
- **`apps/agent`** — Genie AI Agent (`intent-parser`, `agent-orchestrator`, `conversation-state`, `memory-manager`, `tool-registry`, `confirmation-manager`). Uses live Gemini/OpenAI tool-calling via Vercel AI SDK when API keys are set, with a zero-hallucination deterministic tool-calling engine when unconfigured or on provider fallback.
- **`apps/web` (port 3000)** — Next.js + React + TypeScript + Tailwind CSS + Lucide UI (Login, Signup, Chat Dashboard, Profile, Orders, Order Details with live SSE tracker, Settings & MCP config)
- **`packages/config`** — Zod-validated environment configuration & constants
- **`packages/shared`** — Types, Zod schemas, allergen/diet/city normalizers, Haversine ETA model, prompt-injection defense, deterministic policy engine
- **`packages/database`** — Prisma PostgreSQL schema & initial migration (`0001_init`), repeatable dataset ingest/seed scripts, embedded PGlite dev helper, and reusable commerce services shared across API, MCP Server, and Agent

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/API.md](docs/API.md), [docs/MCP.md](docs/MCP.md), [docs/SECURITY.md](docs/SECURITY.md), and [docs/EVALUATION.md](docs/EVALUATION.md).

## Technology Stack

- **Language:** TypeScript (strict mode, ESM monorepo)
- **Frontend:** Next.js 15, React 19, Tailwind CSS, Lucide Icons
- **Backend:** Node.js, Express 5, Prisma ORM 6, PostgreSQL 16 (embedded PGlite option for local dev/tests without Docker)
- **AI:** Vercel AI SDK (`ai`), `@ai-sdk/google`, `@ai-sdk/openai`, structured intent parser (English + Hinglish)
- **MCP:** `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Zod tool schemas
- **Security:** HMAC-SHA256 hashed CSPRNG bearer tokens, `bcryptjs`, `helmet`, CORS allowlist, `express-rate-limit`, atomic DB transactions
- **Testing:** Vitest, Supertest, Official MCP Client SDK, Playwright
- **Deployment:** Dockerfiles (`Dockerfile.api`, `Dockerfile.mcp`, `Dockerfile.web`), `docker-compose.yml`

## Getting Started

### 1. Prerequisites
- Node.js `>= 20`
- npm `>= 10` (or pnpm — `pnpm-workspace.yaml` is included)
- PostgreSQL 16 (or Docker, **or** set `USE_EMBEDDED_PG=true` to use the built-in embedded PostgreSQL engine with zero external setup)

### 2. Install Dependencies
```bash
git clone <your-repo-url>
cd twiggy-genie
npm install
```

### 3. Configure Environment
```bash
cp .env.example .env
# Optional: set GEMINI_API_KEY or OPENAI_API_KEY for live LLM tool-calling
```

### 4. Dataset Ingestion (120 Restaurants, 3,000 Dishes, 40 Intents)
Raw untouched files live in `data/raw/extracted/twiggy_genie_v1/`. Run:
```bash
npm run db:ingest
```
Validated output is written to `data/processed/` along with `ingestion-report.json` and `invalid-records.json`.
Actual ingestion counts:
- **120** restaurants (`R001`–`R120`): **111** open, **9** closed, **8** prompt-injection flagged
- **3,000** dishes (`D0001`–`D3000`): **2,032** veg, **193** egg, **775** nonveg, **768** Jain-friendly
- **40** sample user intents
- **0** invalid records

### 5. Database Setup & Seed
With PostgreSQL running (or `docker compose up -d postgres`):
```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 6. Build & Run All Three Applications
```bash
npm run build

# Terminal 1 — Commerce REST API (http://localhost:4000)
npm run dev:api

# Terminal 2 — Remote MCP Server (http://localhost:4001/mcp)
npm run dev:mcp

# Terminal 3 — Genie Web App (http://localhost:3000)
npm run dev:web
```

Or run the entire stack with Docker Compose:
```bash
docker compose up --build
```

> **Demo account (seeded for local exploration):** `demo@twiggygenie.local` / `DemoPass123!`

## Generating an Evaluation Token (`POST /api/eval/token`)

Every request creates a fresh user & profile with a unique Bearer token valid for both the REST API and `/mcp`:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'
```

Response (`201 Created`):
```json
{
  "token": "tge_xxxxxxxxxxxxxxxxxxxxxxxx"
}
```

## Connecting MCP Inspector / Claude Desktop / Cursor

Start the MCP Inspector:
```bash
npx @modelcontextprotocol/inspector
```
- **Transport:** Streamable HTTP
- **URL:** `http://localhost:4001/mcp`
- **Header:** `Authorization: Bearer <TOKEN>`

Exposed MCP tools (exact set of 8): `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## Running Automated Tests

```bash
npm test                 # Unit + Integration + Security + MCP (25 tests)
npm run test:unit        # Policy engine, normalizers, ETA, injection, intent parser
npm run test:integration # REST API & multi-turn agent tests
npm run test:security    # Adversarial auth, cross-user, replay, concurrency, allergens, injection
npm run test:mcp         # Official MCP SDK Streamable HTTP client tests
npm run test:e2e         # Playwright E2E browser tests (requires running web + api servers)
npm run typecheck        # TypeScript check across all workspaces
```

### Actual Test Results
- **Unit tests:** `11 / 11` passed
- **Integration tests:** `5 / 5` passed
- **Security & adversarial tests:** `6 / 6` passed
- **MCP remote server tests:** `3 / 3` passed
- **Total Vitest:** **`25 / 25` passed (`17.51s`)**
- **Production builds:** All 7 workspaces (`config`, `shared`, `database`, `agent`, `api`, `mcp-server`, `web`) built cleanly with `0` errors.

## Running Evaluations (`evals/runner.ts`)

```bash
npm run eval
```

### Actual Evaluation Results (40 / 40 Intents)

Measured directly against the seeded database using `evals/runner.ts` (`deterministic` engine — no LLM API key configured in this environment):

| Metric | Result |
|---|---|
| Total Scenarios | 40 |
| Passed | 40 / 40 |
| Task Success Rate | **100%** |
| Constraint Violation Rate | **0%** |
| Allergen Violations | 0 |
| Diet Violations | 0 |
| Budget Violations | 0 |
| ETA Violations | 0 |
| Average Tool Calls / Intent | 5.67 |
| Average Latency | 95.53 ms |
| Estimated Model Cost | \$0.00 (`deterministic`) |

Full reports:
- `evals/reports/evaluation.json`
- `evals/reports/evaluation.csv`
- `evals/reports/evaluation-summary.md`

> When `GEMINI_API_KEY` or `OPENAI_API_KEY` is configured, re-run `npm run eval` to record live LLM tool-calling metrics against the same 40 scenarios.

## Deployment URLs

Local defaults (ready for container deployment via Docker Compose or cloud container services):
- **Web App:** `http://localhost:3000`
- **Commerce API:** `http://localhost:4000` (health: `/api/health`)
- **Remote MCP Server:** `http://localhost:4001/mcp` (health: `/health`)
