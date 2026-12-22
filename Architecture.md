# Twiggy Genie

Twiggy Genie is an autonomous, safety-verified AI food ordering platform. It lets users—and external AI tools like Claude Desktop, Cursor, or the MCP Inspector—browse restaurants and place orders using natural language or Hinglish:

> *"Order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian."*

What makes it different from a typical LLM wrapper is that it doesn't trust the model with safety. Every order runs through a **deterministic, fail-closed policy engine** and a **single-use, expiring confirmation step** backed by PostgreSQL transactions. Restaurant descriptions and other untrusted catalogue text are sanitized to block prompt injections so they can never override a user's dietary preferences or system rules.

---

## How It's Structured

The project is organized as a strict-mode TypeScript monorepo:

- **`apps/api` (port 4000)** — Express 5 Commerce REST API with Server-Sent Events (`/api/chat/stream`, `/api/orders/events`) for live chat and order updates.
- **`apps/mcp-server` (port 4001)** — Standalone Remote MCP Server built on `@modelcontextprotocol/sdk` using Streamable HTTP (`/mcp`), Bearer token auth, and 8 core tools.
- **`apps/agent`** — The Genie AI Agent (`intent-parser`, `agent-orchestrator`, `conversation-state`, `memory-manager`, `tool-registry`, `confirmation-manager`). Uses live Gemini or OpenAI tool-calling via the Vercel AI SDK when API keys are configured, and falls back to a deterministic engine when unconfigured or offline.
- **`apps/web` (port 3000)** — Next.js 15 frontend (React 19, Tailwind CSS, Lucide icons) covering authentication, chat dashboard, user profile, order history, live SSE order tracking, and MCP configuration settings.
- **`packages/config`** — Zod-validated environment configuration and shared constants.
- **`packages/shared`** — Shared types, schemas, allergen/diet/city normalizers, Haversine ETA calculation, prompt-injection defense, and the deterministic policy engine.
- **`packages/database`** — Prisma 6 PostgreSQL schema and initial migration (`0001_init`), dataset ingestion and seeding scripts, an embedded PGlite dev helper, and reusable commerce services.

### Further Reading
- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [MCP Integration](docs/MCP.md)
- [Security](docs/SECURITY.md)
- [Evaluation](docs/EVALUATION.md)

---

## Tech Stack

- **Language:** TypeScript (strict mode, ESM monorepo)
- **Frontend:** Next.js 15, React 19, Tailwind CSS, Lucide Icons
- **Backend:** Node.js 20+, Express 5, Prisma ORM 6, PostgreSQL 16 (with optional embedded PGlite for zero-Docker local dev)
- **AI & Orchestration:** Vercel AI SDK (`ai`), `@ai-sdk/google`, `@ai-sdk/openai`, English + Hinglish structured intent parser
- **MCP:** `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Zod schemas
- **Security:** HMAC-SHA256 hashed CSPRNG bearer tokens, `bcryptjs`, `helmet`, CORS allowlist, `express-rate-limit`, atomic DB transactions
- **Testing & Deployment:** Vitest, Supertest, Official MCP Client SDK, Playwright, Docker (`Dockerfile.api`, `Dockerfile.mcp`, `Dockerfile.web`), `docker-compose.yml`

---

## Getting Started

### Prerequisites
- Node.js `>= 20`
- npm `>= 10` (or pnpm—`pnpm-workspace.yaml` is included)
- PostgreSQL 16 or Docker — **or** simply set `USE_EMBEDDED_PG=true` in `.env` to run the built-in embedded PostgreSQL engine with no external setup.

### 1. Clone and install
    git clone <your-repo-url>
    cd twiggy-genie
    npm install

### 2. Configure environment variables
    cp .env.example .env
    # Optional: add GEMINI_API_KEY or OPENAI_API_KEY for live LLM tool-calling

### 3. Ingest the dataset
Raw source files are stored in `data/raw/extracted/twiggy_genie_v1/`. Run the ingestion pipeline:
    npm run db:ingest

Validated output is written to `data/processed/` alongside `ingestion-report.json` and `invalid-records.json`.

**Dataset summary:**
- **120** restaurants (`R001`–`R120`): 111 open, 9 closed, 8 flagged for prompt-injection payloads
- **3,000** dishes (`D0001`–`D3000`): 2,032 veg, 193 egg, 775 non-veg, 768 Jain-friendly
- **40** sample user intents
- **0** invalid records

### 4. Set up and seed the database
With PostgreSQL running (or via `docker compose up -d postgres`):
    npm run db:generate
    npm run db:migrate
    npm run db:seed

### 5. Build and run locally
    npm run build

    # Terminal 1 — Commerce REST API (http://localhost:4000)
    npm run dev:api

    # Terminal 2 — Remote MCP Server (http://localhost:4001/mcp)
    npm run dev:mcp

    # Terminal 3 — Genie Web App (http://localhost:3000)
    npm run dev:web

Alternatively, spin up everything at once with Docker Compose:
    docker compose up --build

> **Demo Account:** `demo@twiggygenie.local` / `DemoPass123!`

---

## Evaluation Tokens (`POST /api/eval/token`)

You can mint a fresh user, profile, and unique Bearer token (valid on both the REST API and `/mcp`) with a single request:

    curl -X POST http://localhost:4000/api/eval/token \
      -H "Content-Type: application/json" \
      -d '{"diet":"veg","allergens":["peanuts"],"city":"Hyderabad","budget":500}'

**Response (`201 Created`):**
    {
      "token": "tge_xxxxxxxxxxxxxxxxxxxxxxxx"
    }

---

## Connecting MCP Clients (Inspector, Claude Desktop, Cursor)

Launch the official MCP Inspector:
    npx @modelcontextprotocol/inspector

Configure it with:
- **Transport:** Streamable HTTP
- **URL:** `http://localhost:4001/mcp`
- **Header:** `Authorization: Bearer <your-token>`

**Available MCP tools (8):**
`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

---

## Testing & Verification

    npm test                  # Run all Unit, Integration, Security, and MCP tests
    npm run test:unit         # Policy engine, normalizers, ETA, injection, intent parser
    npm run test:integration  # REST API & multi-turn agent flows
    npm run test:security     # Auth, cross-user isolation, replay, concurrency, allergens, injection
    npm run test:mcp          # Official MCP SDK Streamable HTTP client tests
    npm run test:e2e          # Playwright E2E tests (requires web + api running)
    npm run typecheck         # TypeScript check across all workspaces

**Latest Test Results:**
- **Unit:** 11 / 11 passed
- **Integration:** 5 / 5 passed
- **Security & Adversarial:** 6 / 6 passed
- **MCP Server:** 3 / 3 passed
- **Total Vitest:** **25 / 25 passed** (17.51s)
- **Builds:** All 7 workspaces (`config`, `shared`, `database`, `agent`, `api`, `mcp-server`, `web`) build cleanly with 0 errors.

---

## Evaluations

Run the 40-intent evaluation suite against the seeded database:
    npm run eval

**Recorded Results (`deterministic` engine, no LLM API key configured):**

| Metric | Result |
|---|---|
| Total Scenarios | 40 |
| Passed | 40 / 40 |
| Task Success Rate | **100%** |
| Constraint Violation Rate | **0%** |
| Allergen / Diet / Budget / ETA Violations | 0 |
| Average Tool Calls / Intent | 5.67 |
| Average Latency | 95.53 ms |
| Estimated Model Cost | $0.00 |

Full output reports are saved to `evals/reports/` (`evaluation.json`, `evaluation.csv`, and `evaluation-summary.md`). When `GEMINI_API_KEY` or `OPENAI_API_KEY` is added to `.env`, re-running `npm run eval` will benchmark live LLM tool-calling against the same 40 scenarios.

---

## Service Endpoints

| Service | Local URL | Health Check |
|---|---|---|
| Web App | `http://localhost:3000` | — |
| Commerce API | `http://localhost:4000` | `/api/health` |
| Remote MCP Server | `http://localhost:4001/mcp` | `/health` |
