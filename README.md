# Fena Orders module

Orders module for the Fena assessment: shop, place an order, pay within 10 minutes, get a confirmation email, refund within 14 days.

**Start here: [DELIVERABLES.md](DELIVERABLES.md)**, the answers to §8 of the brief (architecture, decisions, tests, production readiness, AI use).

**Contents:** [Prerequisites](#prerequisites) · [Setup](#setup) · [Run](#run) · [Run scaled](#run-scaled) · [Test](#test) · [Demo data](#demo-data) · [Docs](#docs)

## Prerequisites

- Node.js 24 (`engines` in `package.json`), pnpm 10 (`corepack enable`)
- Docker (for Postgres)

## Setup

```bash
cp .env.example .env
pnpm install          # also generates the Prisma client
pnpm db:up            # Postgres 17 on localhost:5432
pnpm db:migrate       # apply migrations
pnpm db:seed          # demo customers, products and past orders (SEED-DATA.md)
```

`pnpm db:reset` drops everything, re-applies migrations and re-seeds. What each command does to existing data: [SEED-DATA.md](SEED-DATA.md#seeding).

## Run

```bash
pnpm dev              # web on :5173 (proxies /api → :3000), orders-api on :3000, worker (relay + expiry sweep)
```

Open http://localhost:5173 and pick a demo customer ([what each one shows](SEED-DATA.md#customers)).

> [!NOTE]
> **Demo only: simulated failures.** The payment, email and refund providers are fakes. What you send decides how they respond, so you can see the failure handling without any special setup:
>
> | Trigger | What happens |
> |---|---|
> | "Pay now" → Decline | Payment declined; the order stays payable |
> | Odd item count (1, 5, 7…) | The confirmation email and the refund fail their 1st try; the retry succeeds |
> | Exactly 3 items | The refund fails every try → the customer sees "Refund delayed"; it's listed on the Alerts page |
> | `bounce@example.com` | Every email fails → "Not delivered" |
>
> The order page shows these hints in dashed **Dev** boxes (only with `DEMO_STAFF_VIEWS=on`, which `pnpm dev` sets). `SIMULATE_FAILURES=off` turns the failures off.

Settings: all optional. Set them in `.env`; both `dev` and `dev:scaled` read it.

| Setting | Default | What it does |
|---|---|---|
| `REFUND_WINDOW_DAYS` | 14 | Days after payment a refund is allowed |
| `SIMULATE_FAILURES` | on | `off` turns off the demo failures (odd quantity, exactly 3 items, `bounce@`) |
| `OUTBOX_MAX_ATTEMPTS` | 2 | Tries before an event is dead-lettered |
| `OUTBOX_BASE_DELAY_MS` | 2000 | First retry delay; doubles each try, plus jitter |
| `RELAY_INTERVAL_MS` | 1000 | How often the worker picks up events |
| `SWEEP_INTERVAL_MS` | 15000 | How often the worker expires unpaid orders |
| `LOYALTY_EVERY`, `LOYALTY_PERCENT` | 5, 10 | Every 5th completed order earns a 10% coupon |
| `RISK_RATIO`, `RISK_MIN_ORDERS` | 0.5, 4 | Flag a customer when at least half of 4+ orders were abandoned |
| `DEMO_STAFF_VIEWS` | on in `dev` and `dev:scaled` | Turns on the demo Alerts view (`GET /alerts`) and the delivery log on the order page (`GET /orders/:id/delivery-log`, raw errors included). Both are open to anyone: there is no auth (G-17). |

## Run scaled

```bash
pnpm dev:scaled       # web on :4173 → nginx load balancer on :3010 → orders-api ×2 (:3011, :3012), plus 2 workers
```

Open http://localhost:4173. This is the production shape on one machine. The web app is a static build, nginx runs in Docker, and every log line names the copy that wrote it (`api-1`, `worker-2`, …). Ctrl-C stops everything. What to try (round robin, killing an API, two workers): [architecture.md, Local shapes](docs/architecture.md#local-shapes).

Stop `pnpm dev` first. Both can run at once (different ports), but they share the database: the load balancer only reaches its own two APIs, while all three workers take events from both apps.

## Test

```bash
pnpm test             # Docker must be running: API tests start a throwaway Postgres (Testcontainers)
pnpm typecheck
pnpm lint             # ESLint, all packages (web keeps its own React config)
pnpm test:e2e         # Playwright: starts its own Postgres, API (:3100), worker and web (:5174); ~30 s
```

First E2E run on a machine: `pnpm --filter @fena/e2e exec playwright install chromium`.

Where the tests live: unit tests next to the code (`packages/*/src/**/*.test.ts`); integration tests against real Postgres in `packages/orders-api/test` and `packages/worker/test`; browser tests in `packages/e2e/tests`. What they cover and why: [DELIVERABLES.md, §8.5](DELIVERABLES.md#85-automated-tests).

## Demo data

Demo customers, products and past orders, and how seeding works: [SEED-DATA.md](SEED-DATA.md).

## Docs

**Short** (minutes to read)

| Doc | What's in it |
|---|---|
| [DELIVERABLES.md](DELIVERABLES.md) | One short answer per §8 deliverable |
| [docs/glossary.md](docs/glossary.md) | Ubiquitous language: every domain term, its name in the code, words to avoid, ambiguous words |
| [docs/architecture.md](docs/architecture.md) | Production architecture, how events and transactions work, module boundaries, how to scale |
| [docs/flows.md](docs/flows.md) | One sequence diagram per use case, from the browser to the database |
| [docs/production-readiness.md](docs/production-readiness.md) | What must change before launch, in priority order |
| [SEED-DATA.md](SEED-DATA.md) | Demo customers, products and past orders |
| [docs/ai-usage.md](docs/ai-usage.md) | How AI was used, with examples |

**Detailed** (reference)

| Doc | What's in it |
|---|---|
| [ADR index](adr/index.md) | One record per decision, with the options rejected |
| [docs/requirements/analysis.md](docs/requirements/analysis.md) | Every requirement (R-xx) and gap (G-xx) from the brief, and how each gap was decided (the grilling results) |
| [docs/requirements/pm-questions.md](docs/requirements/pm-questions.md) | Business rules we assumed, as questions for the PM |
| [AI log](docs/ai-log/index.md) | Every step of the AI-assisted work: prompts, what the AI did, the engineer's decisions |
