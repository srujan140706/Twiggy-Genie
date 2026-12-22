# Twiggy Genie — Build Status

> Final verified status — ready to push to GitHub.

## Phase Tracker

| Phase | Name | Status | Notes |
|---|---|---|---|
| 1 | Workspace inspection & dataset analysis | COMPLETED | Downloaded & verified 120 restaurants, 3,000 dishes, 40 intents, 8 prompt injections, 9 closed restaurants |
| 2 | Monorepo & database schema | COMPLETED | `packages/config`, `packages/shared`, `packages/database` with Prisma PostgreSQL schema & migration `0001_init` |
| 3 | Commerce API | COMPLETED | Express 5 REST API with search, filters, ETA, cart, preview/place/cancel/advance, SSE streams |
| 4 | Authentication & evaluation token endpoint | COMPLETED | HMAC-SHA256 hashed CSPRNG bearer tokens, bcrypt, exact `POST /api/eval/token` contract |
| 5 | Remote MCP server | COMPLETED | Independent Streamable HTTP `/mcp` server with official `@modelcontextprotocol/sdk` & exact 8 tools |
| 6 | Order confirmation & deterministic policy engine | COMPLETED | Single-use expiring confirmation IDs, atomic conditional consume (`409` on replay/race), fail-closed safety |
| 7 | Genie AI agent | COMPLETED | Intent parser (English + Hinglish), conversation state, memory manager, tool registry, Gemini/OpenAI + deterministic engine |
| 8 | Genie Web application | COMPLETED | Next.js 15 + React 19 + Tailwind + Lucide UI; all 7 routes built cleanly |
| 9 | Integration, MCP & security testing | COMPLETED | **25/25 Vitest tests passed** (`11 unit`, `5 integration`, `6 security`, `3 MCP`) |
| 10 | Evaluation framework & reporting | COMPLETED | **40/40 intents evaluated**: 100% task success, 0% constraint violations, reports written to `evals/reports/` |
| 11 | Deployment & documentation | COMPLETED | Dockerfiles (`api`, `mcp`, `web`), `docker-compose.yml`, README & 5 technical docs complete |

## Environment Limitations & Optional Credentials

- **Docker / `psql` not installed locally:** Dockerfiles, `docker-compose.yml`, and `prisma/migrations/0001_init/migration.sql` are verified and ready for Docker/cloud PostgreSQL deployment. Local tests and evals executed against real embedded PostgreSQL (`@electric-sql/pglite` + `pglite-socket`).
- **Playwright browsers:** `tests/e2e/app.spec.ts` and `playwright.config.ts` are included; run `npx playwright install chromium && npm run test:e2e` with web + api running.
- **Optional LLM keys (not set in environment):** `GEMINI_API_KEY`, `OPENAI_API_KEY`. When unset, the agent uses its deterministic structured tool-calling orchestrator.
- **Optional monitoring:** `SENTRY_DSN`.
- **Advisory note:** `npm install` warned about an advisory on `next@15.3.3` (CVE-2025-66478); upgrading to a patched Next 15.x release is recommended before public internet exposure.

## Known Bugs

- None blocking. All 25 automated Vitest tests, 40/40 evaluation intents, and all 7 workspace builds pass.
