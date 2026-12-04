# Architecture

Deliverable D-3. How the Orders module would run in production, how the local build maps onto it, and what is implemented, simulated or missing. Decisions behind it: [ADR index](../adr/index.md).

## Production architecture (proposed)

```mermaid
flowchart LR
  subgraph Client
    B[Browser<br/>React SPA]
  end

  CDN[CDN<br/>static web build]
  LB[Load balancer / API gateway<br/>TLS, auth, rate limits]

  subgraph API["orders-api (N stateless instances)"]
    A[Fastify + zod<br/>catalog · orders · payments · notifications modules]
  end

  subgraph Workers["worker (M instances, scaled separately)"]
    R[Outbox relay<br/>SKIP LOCKED claim, retry, dead-letter]
    S[Expiry sweep<br/>every ~15 s]
  end

  subgraph Data
    PG[(PostgreSQL primary<br/>module schemas + infra.outbox)]
    RR[(Read replica<br/>order lists, alerts)]
  end

  MQ[[Broker - SQS / RabbitMQ / Kafka<br/>production path, not built]]
  PSP[Payment provider]
  ESP[Email provider]
  OBS[Logs · metrics · traces · alerts]

  B --> CDN
  B -->|/api| LB --> A
  A -->|business write + event<br/>one transaction| PG
  A -. reads .-> RR
  PG --> R
  S --> PG
  R -->|handlers| PG
  R -. publish .-> MQ
  R --> ESP
  R --> PSP
  A --> PSP
  A & R & S --> OBS
  PG -. replication .-> RR
```

**Why this shape** (ADR-0001, ADR-0003):

- **Different workloads, deployed separately (R-20, R-21, R-25).** The API scales with traffic; the worker scales with the event backlog. Both are stateless and can run as many copies as needed.
- **Nothing is lost between a write and its side effects (R-13..R-15, R-24).** Every business write inserts its event into the outbox in the same transaction. Workers claim events with `FOR UPDATE SKIP LOCKED`, so copies never take the same event; each handler is recorded in `ProcessedEvent`, so a retried event never repeats a finished handler.
- **Time-based work doesn't depend on a browser (R-11, R-22).** The expiry sweep is a conditional `UPDATE`; several sweeps at once are safe, and payment re-checks `expiresAt`, so a late sweep can't let a late payment through.
- **Concurrency is handled in the database (R-23).** Stock, coupons, payments, refunds and counters all use conditional or atomic `UPDATE`s; tests race them on purpose.
- **Modules, not services, for now.** `catalog`, `orders`, `payments`, `notifications` own their tables and talk through functions and events carrying an `OrderSnapshot`, so any of them can be split out later without changing the others' data.

## As built locally

```mermaid
flowchart LR
  B[Browser] -->|:5173, /api proxy| W[web - Vite dev server]
  W -->|:3000| A[orders-api]
  A --> PG[(Postgres 17<br/>docker compose)]
  K[worker<br/>relay 1 s · sweep 15 s] --> PG
  K --> SIM[Simulated providers<br/>email table · refund · payment outcome]
```

`pnpm dev` starts web, orders-api and worker; `pnpm test:e2e` starts its own copy on separate ports with a throwaway database.

## Event flow

| Trigger (transaction) | Event | Handlers (worker, each applied once) |
|---|---|---|
| Payment succeeds | `payment.succeeded` | count completed order, mark coupon used, loyalty coupon, risk check · confirmation email |
| Sweep finds an unpaid order past `expiresAt` | `order.expired` | release stock and coupon reservation · count abandoned order, risk check |
| Customer requests a refund | `refund.requested` | refund via the (simulated) provider → publishes `refund.completed` |
| Provider confirms the refund | `refund.completed` | mark order refunded/cancelled · restock · count refund, revoke unused loyalty coupons · refund email |
| Loyalty threshold reached / customer flagged | `loyalty.coupon_issued`, `customer.risk_flagged` | none yet (for future consumers) |

## Implemented, simulated, missing

| Area | Implemented | Simulated | Missing (production) |
|---|---|---|---|
| Catalogue, cart, pricing | Products, live non-binding quote, VAT per country, per-line rounding, coupons, currency selection (ADR-0005, 0007, 0011) | — | VAT rates with effective dates; FX |
| Orders | Create with atomic stock + coupon reservation, idempotent by client UUID, list (keyset pages, period tabs), detail with available actions | — | Search; admin view |
| Payment | Exact 10-minute window, race-safe, idempotent attempts | Provider: the customer picks success or decline | Real PSP, webhooks, 3-D Secure |
| Expiry | Sweep every 15 s, stock and coupon released through events | — | — |
| Outbox | Transactional events, `SKIP LOCKED`, per-handler dedupe, exponential backoff with jitter, dead-letter | — | Broker relay; operator replay of dead events; retention/cleanup |
| Email | Confirmation and refund emails, rendered from the event snapshot, retried, dead-lettered | Delivery: written to a table and shown in the Mailbox; odd quantity → 1st try fails; `bounce@` → always fails | Real provider, bounce webhooks |
| Refund | 14-day window (configurable), async two-event chain, restock, exactly once | Provider: odd quantity → 1st try fails | Partial refunds (out of scope); operator path for a dead refund |
| Counters, loyalty, risk | Exact counters, loyalty coupon (issue, revoke if unused, restore), sticky risk flag, demo Alerts page | — | Review workflow for flags; real rules (PM-3) |
| Live updates | Polling every 3–5 s while something can change | — | SSE fed by Postgres `LISTEN/NOTIFY` |
| Identity | Every customer endpoint scoped to the email; other customers' orders return 404 (ADR-0008) | The email header stands in for a login | **Authentication** (G-17); staff auth for Alerts |
| Operations | `/health` readiness (checks the DB), graceful shutdown, env config | — | CI, metrics, tracing, alerting, deployment, backups |

Details and priorities for the missing column: [production-readiness.md](production-readiness.md).
