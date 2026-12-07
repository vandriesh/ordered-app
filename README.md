# Fena Orders module

Orders module for the Fena assessment: shop, place an order, pay within 10 minutes, get a confirmation email, refund within 14 days.

- **Answers to the deliverables (§8):** [SUBMISSION.md](SUBMISSION.md). It covers the architecture, decisions, assumptions, limitations, tests, production readiness and AI use.
- **All docs:** [DOCS.md](DOCS.md)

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

Settings: all optional. Set them in `.env`; both `dev` and `dev:scaled` read it.

| Setting | Default | What it does |
|---|---|---|
| `REFUND_WINDOW_DAYS` | 14 | Days after payment a refund is allowed |
| `SIMULATE_FAILURES` | on | `off` turns off the demo failures (odd quantity, `bounce@`) |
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

Open http://localhost:4173. This is the production shape on one machine. The web app is a static build, nginx runs in Docker, and every log line names the copy that wrote it (`api-1`, `worker-2`, …). Ctrl-C stops everything. What to try (round robin, killing an API, two workers): [architecture.md, Run it scaled](docs/architecture.md#run-it-scaled).

Stop `pnpm dev` first. Both can run at once (different ports), but they share the database: the load balancer only reaches its own two APIs, while all three workers take events from both apps.

## Test

```bash
pnpm test             # Docker must be running: API tests start a throwaway Postgres (Testcontainers)
pnpm typecheck
pnpm lint             # ESLint, all packages (web keeps its own React config)
pnpm test:e2e         # Playwright: starts its own Postgres, API (:3100), worker and web (:5174); ~30 s
```

First E2E run on a machine: `pnpm --filter @fena/e2e exec playwright install chromium`.

| Suite | Where | What |
|---|---|---|
| Domain (unit) | `packages/orders/src/domain/quote.test.ts` | Pricing, VAT, rounding, coupons, currency, cart rules, stock |
| Domain (unit) | `packages/orders/src/domain/transitions.test.ts` | Order/payment state machine, exact 10-min window, 14-day refund window, refund deadline, available actions |
| API (integration) | `packages/orders-api/test/` | Real Postgres via Prisma: scoping, quote, create (incl. total changed since the preview), pay, refund, stock race, coupon reservation, idempotency, pay and refund races, Mailbox, order list (scoping, newest first, cursor pages with ties, period filter), `/me` counters and usable loyalty coupons (risk flag never sent), `/alerts` (off unless switched on) |
| E2E (Playwright) | `packages/e2e/tests/orders.spec.ts` | Happy path (order → pay → email sent); failures chosen by request content: declined payment then paid, odd quantity → email sent on try 2, bounce@ → not delivered, order stays paid; loyalty coupon earned and applied; expiry (Pay now disappears at the deadline, the page then shows Expired by itself); full refund (refunded, refund email sent) |
| Customer rules (unit) | `packages/catalog/src/rules/customer-rules.test.ts` | Loyalty thresholds, risk ratio and minimum orders, configured values |
| Email (unit) | `packages/notifications/src/render.test.ts` | Confirmation content, currency formatting |
| Worker (integration) | `packages/worker/test/` | Expiry sweep (stock + coupon release, concurrent sweeps, pay-vs-expiry race); outbox relay (backoff, dead-letter, per-handler dedupe, concurrent relays); confirmation email (R-12..R-15: async, retry, dead-letter, exactly once); refunds (R-16, R-17: background completion, restock, provider retry, coupon kept, exactly once, bounced refund email); seeded order history (agrees with the counters, re-dated on each run, no stock or events); counters (ADR-0010: paid/expired/refunded, concurrent events, loyalty coupon issued once, revoked unless used, restored, risk flag sticky, rule events); worker restart (the real worker process: an event waiting while it was down is handled once it starts, graceful stop, no repeat after a restart) |

## Demo data

Demo customers, products and past orders, and how seeding works: [SEED-DATA.md](SEED-DATA.md).
