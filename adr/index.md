# Architecture Decision Records

Each ADR records one decision: the context, the choice, the options we rejected, and the consequences.
ADRs are grouped by category. Numbers are global (they don't restart per category), so `ADR-0003` is unique across the repo.

Template: [template.md](template.md)

## Categories

| Folder | Covers |
|---|---|
| [architecture/](architecture/) | Repo layout, deployable units, how components talk to each other |
| [data/](data/) | Database choice, schema, money representation, migrations, seed data |
| [infrastructure/](infrastructure/) | Queues, schedulers, workers, local runtime (Docker), observability |
| [domain/](domain/) | Business rules: pricing, VAT, coupons, stock, order/payment state machines |
| [process/](process/) | Testing strategy, tooling, AI-assisted workflow |

## Status values

`Proposed` → `Accepted` → (`Superseded by ADR-XXXX` \| `Deprecated`)

## Index

| ID | Title | Category | Status | Summary |
|---|---|---|---|---|
| [ADR-0001](architecture/0001-monorepo-and-deployable-units.md) | Monorepo with deployable units split by workload | architecture | Accepted | One pnpm workspace; `web`, `orders-api` and `worker` deploy separately and share one database. Modular monolith with module-owned tables and events, so it can split into microservices later. |
| [ADR-0002](data/0002-postgresql-with-prisma.md) | PostgreSQL with Prisma | data | Accepted | Postgres for transactions, row locks and `SKIP LOCKED`; Prisma for a readable schema and typed queries, raw SQL where Prisma can't express it. |
| [ADR-0003](infrastructure/0003-outbox-and-expiry-sweep.md) | Postgres outbox for background work, sweep for expiry | infrastructure | Accepted | Events written in the business transaction; workers claim them with `SKIP LOCKED`, retry with backoff and dead-letter; expiry is an idempotent ~15 s sweep. |
| [ADR-0004](domain/0004-order-and-payment-state-machine.md) | Order and payment state machine | domain | Accepted | Separate order/payment status, attempts table, `expiresAt` checked on pay so the 10 min limit is exact; async refunds. |
| [ADR-0005](domain/0005-order-currency-selection.md) | Order currency selection without FX | domain | Accepted | Charge in the customer's preferred currency, else one every line shares, else reject; VAT follows the delivery country. |
| [ADR-0006](architecture/0006-idempotent-writes.md) | Idempotent writes (client-generated IDs) | architecture | Accepted | Client-generated UUIDs for orders and payment attempts; refund idempotent by target state. Stripe-style `Idempotency-Key` middleware recorded as the production path. |
| [ADR-0007](domain/0007-pricing-vat-and-rounding.md) | Pricing, VAT and rounding | domain | Accepted | Integer minor units; per line: discount on net, then VAT, each rounded half-up; totals = sum of lines; snapshot on order lines. |
| [ADR-0008](architecture/0008-customer-scoping-without-auth.md) | Customer scoping without authentication | architecture | Accepted | All reads and actions are scoped to the customer's email; other customers' orders return 404. Auth itself is out of scope. |
| [ADR-0009](process/0009-tech-stack-and-testing.md) | Tech stack and testing approach | process | Accepted | Fastify + zod, Prisma, Vite + React + shadcn/Tailwind; Vitest, Testcontainers Postgres, Playwright. |
| [ADR-0010](domain/0010-customer-counters-loyalty-and-risk.md) | Customer counters, loyalty coupon, risk alert | domain | Accepted | Exact, idempotent counters. Every 5th completed order → 10% coupon (revoked if unused after a refund); abandon ratio ≥ 50% over ≥ 4 orders → risk flag + alert, no blocking. |
| [ADR-0011](domain/0011-cart-rules-and-price-preview.md) | Cart rules and price preview | domain | Accepted | Qty 1–99, no duplicate lines, ≤ 50 lines; coupon entered before checkout with a live, non-binding price preview (`POST /orders/quote`). |

## Decided without an ADR

Smaller rules decided in [docs/requirements/analysis.md](../docs/requirements/analysis.md) §3, too small for an ADR of their own:

- domain: stock reservation policy (G-14)
- domain: coupon eligibility and consumption (G-11, G-12)
