# Fena Orders module

Status: **steps 1–7 done** (infrastructure, order creation, payment + expiry + outbox, confirmation email, refunds, order list, customer counters + loyalty coupon + risk flag, E2E test, docs). Architecture: [architecture.md](docs/architecture.md) · Production readiness: [production-readiness.md](docs/production-readiness.md) · AI usage: [ai-usage.md](docs/ai-usage.md) · Design: [ADR index](adr/index.md) · Questions for the PM: [pm-questions.md](docs/requirements/pm-questions.md) · Requirements and decisions: [analysis.md](docs/requirements/analysis.md) · AI log: [ai-log](docs/ai-log/index.md)

## Prerequisites

- Node.js 24 (`engines` in `package.json`), pnpm 10 (`corepack enable`)
- Docker (for Postgres)

## Setup

```bash
cp .env.example .env
pnpm install          # also generates the Prisma client
pnpm db:up            # Postgres 17 on localhost:5432
pnpm db:migrate       # apply migrations
pnpm db:seed          # demo customers/products + past orders, dated relative to now (for a fresh DB; re-running resets stock and counters to the fixtures — use `pnpm db:reset` for a clean start)
```

`pnpm db:reset` drops everything, re-applies migrations and re-seeds.

## Run

```bash
pnpm dev              # orders-api on :3000, web on :5173 (proxies /api → :3000), worker (relay + expiry sweep)
```

Settings (env, all optional): `REFUND_WINDOW_DAYS` (14), `SIMULATE_FAILURES=off`, `OUTBOX_MAX_ATTEMPTS` (5), `OUTBOX_BASE_DELAY_MS` (2000), `RELAY_INTERVAL_MS` (1000), `SWEEP_INTERVAL_MS` (15000), `LOYALTY_EVERY` (5), `LOYALTY_PERCENT` (10), `RISK_RATIO` (0.5), `RISK_MIN_ORDERS` (4). `DEMO_STAFF_VIEWS=on` (set by `pnpm dev`) turns on the demo Alerts view (`GET /alerts`), which lists flagged customers to anyone: there is no auth (G-17).

Open http://localhost:5173 and pick a demo customer.

## Test

```bash
pnpm test             # Docker must be running: API tests start a throwaway Postgres (Testcontainers)
pnpm typecheck
pnpm test:e2e         # Playwright: starts its own Postgres, API (:3100), worker and web (:5174); ~30 s
```

First E2E run on a machine: `pnpm --filter @fena/e2e exec playwright install chromium`.

| Suite | Where | What |
|---|---|---|
| Domain (unit) | `packages/orders/src/domain/quote.test.ts` | Pricing, VAT, rounding, coupons, currency, cart rules, stock |
| Domain (unit) | `packages/orders/src/domain/transitions.test.ts` | Order/payment state machine, exact 10-min window, 14-day refund window, refund deadline, available actions |
| API (integration) | `packages/orders-api/test/` | Real Postgres via Prisma: scoping, quote, create, pay, refund, stock race, coupon reservation, idempotency, pay and refund races, Mailbox, order list (scoping, newest first, cursor pages with ties, period filter), `/me` counters and usable loyalty coupons (risk flag never sent), `/alerts` (off unless switched on) |
| E2E (Playwright) | `packages/e2e/tests/orders.spec.ts` | Happy path (order → pay → email sent); failures chosen by request content: declined payment then paid, odd quantity → email sent on try 2, bounce@ → not delivered, order stays paid; loyalty coupon earned and applied |
| Customer rules (unit) | `packages/catalog/src/rules/customer-rules.test.ts` | Loyalty thresholds, risk ratio and minimum orders, configured values |
| Email (unit) | `packages/notifications/src/render.test.ts` | Confirmation content, currency formatting |
| Worker (integration) | `packages/worker/test/` | Expiry sweep (stock + coupon release, concurrent sweeps, pay-vs-expiry race); outbox relay (backoff, dead-letter, per-handler dedupe, concurrent relays); confirmation email (R-12..R-15: async, retry, dead-letter, exactly once); refunds (R-16, R-17: background completion, restock, provider retry, coupon kept, exactly once, bounced refund email); seeded order history (agrees with the counters, re-dated on each run, no stock or events); counters (ADR-0010: paid/expired/refunded, concurrent events, loyalty coupon issued once, revoked unless used, restored, risk flag sticky, rule events) |

## Demo data

| Customer (email) | Country / currency | Shows |
|---|---|---|
| alice@example.com | GB / GBP | Happy path; whole-order, furniture and expired coupons |
| brendan@example.com | IE / EUR | 23% VAT; electronics-only coupon |
| charlotte@example.com | GB / EUR | VAT follows country, price follows currency |
| dana@example.com | IE / EUR | 4 completed orders → next payment earns a loyalty coupon |
| eoin@example.com | GB / GBP | 1 completed, 2 abandoned → one more expiry raises a risk flag |
| bounce@example.com | GB / GBP | Confirmation emails always fail → dead-letter |

Past orders (R-18): Alice has a refundable order (1 day old), one past the 14-day window (20 days) and a refund from last year; Dana has orders 1, 13, 15 days and 11 months old; Eoin has one paid and two expired orders. They match the counters above and are re-dated on every `pnpm db:seed`. See [seed-history.ts](packages/worker/src/seed-history.ts).

Products include a last-item chair, a backorderable bookshelf, a sold-out keyboard, a GBP-only lamp and an EUR-only throw. See [seed-data.ts](packages/db/src/seed-data.ts).

## Repo layout

| Package | Kind | Role |
|---|---|---|
| `web` | deployable | React SPA |
| `orders-api` | deployable | Stateless HTTP API |
| `worker` | deployable | Outbox relay + expiry sweep |
| `catalog`, `orders`, `payments`, `notifications` | modules | Business logic; each owns its tables (one Postgres schema each) |
| `db` | library | Prisma schema/migrations/seed, client |
| `contracts` | library | API and event schemas |
