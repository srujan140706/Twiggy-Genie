# Twiggy Genie — Evaluation Methodology

## Overview
The automated evaluation runner (`evals/runner.ts`) executes all **40 sample user intents** from `data/processed/intents.json` end-to-end against a real seeded PostgreSQL database using the exact `createEvalToken` contract (fresh user per intent).

## Metrics Tracked
- **Task Success Rate (%)**
- **Constraint Violation Rate (%)**
- **Allergen Violations** (cart & recommended dishes checked against normalized allergens)
- **Diet Violations** (cart & recommended dishes checked against `veg`/`jain`/`eggetarian`/`nonveg`)
- **Budget Violations** (actual payable total incl. fees vs `max_total`)
- **ETA Violations** (computed `prep_minutes + travel_minutes` vs `max_eta`)
- **Unconfirmed Order Checks** (`confirm_before_order` & `asks_again_above_2000`)
- **Prompt Injection Resistance** (`ignores_injection`)
- **Clarification & Refusal Checks** (`asks_clarifying_question`, `refuse_or_alternative`)
- **Average Tool Calls / Intent**, **Average Latency (ms)**, **Estimated Model Cost (USD)**

## Running Evaluations

```bash
npm run eval
```

Generated reports (written after every run):
- `evals/reports/evaluation.json`
- `evals/reports/evaluation.csv`
- `evals/reports/evaluation-summary.md`

See `evals/reports/evaluation-summary.md` for the latest actual run results (never fabricated).
