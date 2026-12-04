# Fena Orders module

Status: **steps 1–4 done** (infrastructure, order creation, payment + expiry + outbox, confirmation email). Design: [ADR index](adr/index.md) · Questions for the PM: [pm-questions.md](docs/requirements/pm-questions.md) · Requirements and decisions: [analysis.md](docs/requirements/analysis.md) · AI usage: [ai-log](docs/ai-log/index.md)

## Prerequisites

- Node.js 24 (`.nvmrc`), pnpm 10 (`corepack enable`)
- Docker (for Postgres)

## Setup

```bash
cp .env.example .env
pnpm install          # also generates the Prisma client
pnpm db:up            # Postgres 17 on localhost:5432
pnpm db:migrate       # apply migrations
pnpm db:seed          # demo customers/products (safe to re-run)
```

`pnpm db:reset` drops everything, re-applies migrations and re-seeds.

## Run

```bash
pnpm dev              # orders-api on :3000, web on :5173 (proxies /api → :3000), worker (relay + expiry sweep)
```

Open http://localhost:5173 and pick a demo customer.

## Test

```bash
pnpm test             # Docker must be running: API tests start a throwaway Postgres (Testcontainers)
pnpm typecheck
```

| Suite | Where | What |
|---|---|---|
| Domain (unit) | `packages/orders/src/domain/quote.test.ts` | Pricing, VAT, rounding, coupons, currency, cart rules, stock |
| Domain (unit) | `packages/orders/src/domain/transitions.test.ts` | Order/payment state machine, exact 10-min window, available actions |
| API (integration) | `packages/orders-api/test/` | Real Postgres via Prisma: scoping, quote, create, pay, stock race, coupon reservation, idempotency, pay races |
| Email (unit) | `packages/notifications/src/render.test.ts` | Confirmation content, currency formatting |
| Worker (integration) | `packages/worker/test/` | Expiry sweep (stock + coupon release, concurrent sweeps, pay-vs-expiry race); outbox relay (backoff, dead-letter, per-handler dedupe, concurrent relays); confirmation email (R-12..R-15: async, retry, dead-letter, exactly once) |

## Demo data

| Customer (email) | Country / currency | Shows |
|---|---|---|
| alice@example.com | GB / GBP | Happy path; whole-order, furniture and expired coupons |
| brendan@example.com | IE / EUR | 23% VAT; electronics-only coupon |
| charlotte@example.com | GB / EUR | VAT follows country, price follows currency |
| dana@example.com | IE / EUR | 4 completed orders → next payment earns a loyalty coupon |
| eoin@example.com | GB / GBP | 1 completed, 2 abandoned → one more expiry raises a risk flag |
| bounce@example.com | GB / GBP | Confirmation emails always fail → dead-letter |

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
