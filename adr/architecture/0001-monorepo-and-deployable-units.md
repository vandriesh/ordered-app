# ADR-0001: Monorepo with deployable units split by workload

- **Status:** Accepted (grilling round 1, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** architecture
- **Requirements:** R-20..R-25 (§5 Infrastructure & Architecture), R-11, R-14 (§7.2, §7.3)

## Context

The assessment asks for one feature, the **Orders module**, built with Node.js + TypeScript and React, running locally, but designed for production:

- It may run as several instances (§5), so the API must be stateless and nothing may rely on in-memory state.
- Parts of the system have different workloads (§5): request/response traffic vs. background work.
- Some work must run without any incoming request (§5, §7.2): orders expire 10 minutes after creation, even with the browser closed.
- Email must not delay or break payment (§7.3), and temporary email failures must not lose notifications.
- Restarts and partial failures happen (§5), so background work must survive a crash.
- "A simple, well-thought-out solution is preferable to a complex solution without clear justification" (§5).

Customer and product management are "already built" by another developer and out of scope (§6). We only need to read that data.

## Decision

Use **one pnpm workspace monorepo**. Split **deployable units by workload, not by business domain**:

```
packages/                 each folder is one workspace package, imported as @fena/<name>
  # deployable units (thin: wiring, HTTP, process lifecycle)
  web/            React SPA. Browse products, create order, pay (simulated), refund, list/view orders.
  orders-api/     Stateless HTTP API. Mounts the modules' routes. Never does slow or retryable work inline.
  worker/         Background process. Runs the outbox relay and the expiry sweep. Safe to run as several copies.

  # business modules (own their tables, talk through events)
  catalog/        Customers, products and coupons ("already built by another developer"). Owns stock and coupon
                  reservations and the customer counters, written through functions that run in the caller's transaction.
  orders/         Orders, lines, pricing/VAT/coupon rules (pure domain/ folder), event payload types.
  payments/       Payment attempts (simulated), refunds (simulated).
  notifications/  Confirmation/refund emails (simulated), delivery with retries.

  # shared infrastructure
  db/             Prisma client, migrations, outbox table + claim SQL, seed data.
  contracts/      API request/response schemas shared by web and orders-api.
```

Modules sit directly under `packages/` (no `packages/modules/` level): a module *is* a package. `orders-api` and `worker` import `@fena/orders` and the other modules, and wire them together.

- **One database** is the source of truth for all units. `orders-api` and `worker` coordinate through it (and through the job mechanism chosen in a later infrastructure ADR), not through direct HTTP calls to each other.
- `orders-api` and `worker` are separate processes with separate entry points, so each can scale on its own (more API instances under traffic, more workers under email backlog).
- Existing customer/product functionality is represented only by seeded tables plus read-only endpoints. We don't rebuild it.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **A. Single process monolith** (API + timers in one Node process) | Simplest to run | In-process timers die on restart and run N times with N instances; background load competes with request latency. Fails §5 and §7.2. |
| **B. Workload-split units in one monorepo, shared DB** (chosen) | Meets §5 with few moving parts; one place for domain rules; easy local run | Units share a schema, so schema changes affect both API and worker. Acceptable inside one module/team. |
| **C. Microservice per domain** (orders, payments, notifications, each with its own DB) | Independent ownership and data | Needs sagas/distributed transactions, service discovery, contract versioning. Not justified for one module; this is the "complex solution without clear justification" §5 warns about. |
| **D. Polyrepo** | Strong boundaries | Duplicate tooling, harder to review, shared types drift. |

Option C is what a later evolution could look like. Option B is built as a **modular monolith**, so that the split stays cheap (see below).

## Constraints that keep extraction to microservices possible

1. **Modules own their tables.** `catalog` (customers, products, coupons; stock and coupon reservations and counters change through its functions), `orders` (orders, lines), `payments` (payment attempts, refunds), `notifications` (emails). A module reads and writes only its own tables. No cross-module joins or foreign keys; other modules' data is referenced by ID.
2. **Modules talk through events, not each other's internals.** For example, `payments` publishes `payment.succeeded`, and `orders` and `notifications` react to it. Today the events go through an outbox table in Postgres. After a split, the same events go to a broker (RabbitMQ, Kafka, SQS). Only the transport changes.
3. **API shapes live in `contracts`.** They become the inter-service contracts after a split. Event payload types live in `orders` today and are cast with `as` when read; a split would move them to `contracts` with runtime validation ([architecture.md](../../docs/architecture.md), "What a split would still need").
4. **Every event handler is idempotent.** Retries need this today, and a real broker (at-least-once delivery) needs it after a split.

### Pivot order, if it is ever needed

1. `notifications`: only consumes events. Move its tables and point it at a broker.
2. `payments`: own data, narrow interface.
3. `orders` + stock + coupons: the expensive one. "Create order + reserve stock + reserve coupon" is one DB transaction today. After a split, it becomes a saga with compensating steps. This cost is the main reason not to split now.

A service registry is not needed in either case, because the platform's DNS (Kubernetes/ECS) handles discovery. The real costs of microservices are sagas, contract versioning and distributed tracing.

## Consequences

- **Easier:** running everything locally (one `pnpm dev` plus a DB container); testing business rules without I/O; reviewers see the whole feature in one repo.
- **Harder:** the API and worker must agree on a schema; migrations need care when both run in production (expand/contract).
- **Required next:**
  - An infrastructure ADR on the job mechanism (delayed jobs vs. DB polling, outbox) that makes the worker safe with several instances.
  - A data ADR on the database engine.
  - A domain ADR on the order/payment state machine, because API and worker both change order state and must not race.
