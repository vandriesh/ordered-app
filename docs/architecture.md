# Architecture

Deliverable D-3. How the Orders module would run in production, how the local build maps onto it, and what is implemented, simulated or missing. Decisions behind it: [ADR index](../adr/index.md). How each use case runs through these parts: [flows.md](flows.md).

## Production architecture (proposed)

```mermaid
%%{init: {"flowchart": {"rankSpacing": 80}}}%%
flowchart TB
  subgraph Legend
    direction LR
    K1[Implemented]:::built
    K2[Simulated<br/>dotted arrows lead here]:::simulated
    K3[Not built yet<br/>dotted arrows lead here]:::missing
    K1 ~~~ K2 ~~~ K3
  end

  subgraph Arch[" "]
    direction LR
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
      PG[(PostgreSQL<br/>module schemas + infra.outbox)]
    end

    MQ[[Broker - SQS / RabbitMQ / Kafka]]
    PSP[Payment provider<br/>today: outcome chosen in the request]
    ESP[Email provider<br/>today: email table, shown in the Mailbox]
    OBS[Logs · metrics · traces · alerts]

    B -.-> CDN
    B -->|/api| LB --> A
    A -->|business write + event<br/>one transaction| PG
    PG --> R
    S --> PG
    R -->|handlers| PG
    R -. publish .-> MQ
    R -.-> ESP
    R -.-> PSP
    A -.-> PSP
    A & R & S -.-> OBS
  end

  Legend ~~~ Arch

  classDef built fill:#dcfce7,stroke:#16a34a,color:#14532d
  classDef simulated fill:#fef3c7,stroke:#d97706,stroke-dasharray:5 3,color:#78350f
  classDef missing fill:#f3f4f6,stroke:#9ca3af,stroke-dasharray:5 3,color:#4b5563
  class B,A,R,S,PG built
  class PSP,ESP simulated
  class CDN,LB,MQ,OBS missing
  style Arch fill:none,stroke:none
```

What is missing and in what order: [production-readiness.md](production-readiness.md).

**Why this shape** ([ADR-0001](../adr/architecture/0001-monorepo-and-deployable-units.md), [ADR-0003](../adr/infrastructure/0003-outbox-and-expiry-sweep.md)):

- **Different workloads, deployed separately (R-20, R-21, R-25).** The API scales with traffic; the worker scales with the event backlog. Both are stateless and can run as many copies as needed.
- **Nothing is lost between a write and its side effects (R-13..R-15, R-24).** Every business write inserts its event into the outbox in the same transaction. Workers claim events with `FOR UPDATE SKIP LOCKED`, so copies never take the same event; each handler is recorded in `ProcessedEvent`, so a retried event never repeats a finished handler.
- **Time-based work doesn't depend on a browser (R-11, R-22).** The expiry sweep is a conditional `UPDATE`; several sweeps at once are safe, and payment re-checks `expiresAt`, so a late sweep can't let a late payment through.
- **Concurrency is handled in the database (R-23).** Stock, coupons, payments, refunds and counters all use conditional or atomic `UPDATE`s; tests race them on purpose.
- **Modules, not services, for now.** `catalog`, `orders`, `payments`, `notifications` own their tables and talk through functions and events carrying an `OrderSnapshot`, so any of them can be split out later without changing the others' data.

## How to scale (R-25)

Postgres is the only shared part. The API and the worker keep no state, so scaling them means running more copies. Every later step takes load off Postgres. Steps in the order they are likely to be needed:

| # | When this grows | Do this | Ready today? |
|---|---|---|---|
| 1 | Requests | Run more `orders-api` copies behind a load balancer. | Yes: no sessions or in-memory state. Try it with `pnpm dev:scaled` ([Run it scaled](#run-it-scaled)). |
| 2 | Background work (emails and counters lag behind) | Run more `worker` copies. Tune `RELAY_INTERVAL_MS` and `SWEEP_INTERVAL_MS`. | Yes: `SKIP LOCKED` gives each event to one worker. Parallel sweeps are safe. `pnpm dev:scaled` runs two. |
| 3 | Database connections (every copy opens its own pool) | Put a connection pooler (e.g. PgBouncer) in front of Postgres. | Not built (proposal). |
| 4 | Polling (each open order page asks every 3 s, the user menu every 5 s) | Push changes with SSE fed by Postgres `LISTEN/NOTIFY`. | Not built ([analysis.md](requirements/analysis.md), R-18). |
| 5 | Outbox tables (rows are never deleted) | Delete done events after N days. Keep dead ones until resolved. | Not built ([production-readiness.md](production-readiness.md)). |
| 6 | Events beyond what polling the outbox can handle | Keep the outbox and let the relay publish to a broker (SQS, RabbitMQ or Kafka). Handlers stay the same. | Not built ([ADR-0003](../adr/infrastructure/0003-outbox-and-expiry-sweep.md)). |
| 7 | One module outgrows the rest | Split it into its own service. It already owns its tables and talks to the others through events. | Possible, not needed now. |

**Limit by design:** an order for a product locks that product's stock row until it commits, so many orders for the **same** product queue up one after another. That's what keeps stock correct (R-23). Orders for different products don't wait for each other.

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

## Run it scaled

`pnpm dev:scaled` starts the production shape on one machine: a load balancer, two API copies and two workers. Ctrl-C stops everything. Stop `pnpm dev` first: both would run fine (different ports), but on the same database. The load balancer would still reach only its two APIs, while all three workers take events from both apps, so the `pnpm dev` worker can handle an event and it won't show in these logs.

```mermaid
flowchart LR
  B[Browser] -->|:4173, /api proxy| W[web - static build<br/>vite preview]
  W -->|:3010| LB[nginx load balancer<br/>docker compose, round robin]
  LB --> A1[orders-api 1<br/>:3011]
  LB --> A2[orders-api 2<br/>:3012]
  A1 & A2 --> PG[(Postgres 17)]
  K1[worker 1] & K2[worker 2] --> PG
```

Every log line names the copy that wrote it (`api-1`, `worker-2`, …). What to try:

| Try | How | What you see |
|---|---|---|
| Round robin | `curl -si localhost:3010/health`, a few times | The `X-Upstream` header alternates between `:3011` and `:3012`. |
| One order, two APIs | Place and pay an order on http://localhost:4173 | The create and the payment often land on different API copies. Neither keeps anything in memory, so it doesn't matter. |
| Two workers | Pay a few orders | Each event is handled by one worker (`worker-1 relay: 1` or `worker-2 relay: 1`), never both. |
| An API dies | `kill $(lsof -tiTCP:3011 -sTCP:LISTEN)` | nginx skips the dead copy and the app keeps working on `:3012`. A `GET` that hit the dead copy is retried on the other one. A `POST` is not retried by nginx; the client may retry it with the same id (ADR-0006). |

Files: [scripts/dev-scaled.mjs](../scripts/dev-scaled.mjs), the `lb` service in [docker-compose.yml](../docker-compose.yml) (profile `scaled`), [infra/nginx-lb.conf](../infra/nginx-lb.conf).

## Event flow

| Trigger (transaction) | Event | Handlers (worker, each applied once) |
|---|---|---|
| Payment succeeds | `payment.succeeded` | count completed order, mark coupon used, loyalty coupon, risk check · confirmation email |
| Sweep finds an unpaid order past `expiresAt` | `order.expired` | release stock and coupon reservation · count abandoned order, risk check |
| Customer requests a refund | `refund.requested` | refund via the (simulated) provider → publishes `refund.completed` |
| Provider confirms the refund | `refund.completed` | mark order refunded/cancelled · restock · count refund, revoke unused loyalty coupons · refund email |
| Loyalty threshold reached / customer flagged (inside the `payment.succeeded` or `order.expired` handler) | `loyalty.coupon_issued`, `customer.risk_flagged` | No handler yet: published for future consumers, e.g. a "you earned a coupon" email or a message to the fraud team. The user already sees the coupon, because `/me` reads the coupon table (polled every 5 s). Staff see the flag on the Alerts page, which reads the customer table. |

## Implemented, simulated, missing

| Area | Implemented | Simulated | Missing (production) |
|---|---|---|---|
| Catalogue, cart, pricing | Products, live non-binding quote, VAT per country, per-line rounding, coupons, currency selection ([ADR-0005](../adr/domain/0005-order-currency-selection.md), [0007](../adr/domain/0007-pricing-vat-and-rounding.md), [0011](../adr/domain/0011-cart-rules-and-price-preview.md)) | — | VAT rates with effective dates; FX |
| Orders | Create with atomic stock + coupon reservation, idempotent by client UUID, list (keyset pages, period tabs), detail with available actions | — | Search; admin view |
| Payment | Exact 10-minute window, race-safe, idempotent attempts | Provider: the customer picks success or decline | Real PSP, webhooks, 3-D Secure |
| Expiry | Sweep every 15 s, stock and coupon released through events | — | — |
| Outbox | Transactional events, `SKIP LOCKED`, per-handler dedupe, exponential backoff with jitter, dead-letter | — | Broker relay; operator replay of dead events; retention/cleanup |
| Email | Confirmation and refund emails, rendered from the event snapshot, retried, dead-lettered | Delivery: written to a table and shown in the Mailbox; odd quantity → 1st try fails; `bounce@` → always fails | Real provider, bounce webhooks |
| Refund | 14-day window (configurable), async two-event chain, restock, exactly once | Provider: odd quantity → 1st try fails | Partial refunds (out of scope); operator path for a dead refund |
| Counters, loyalty, risk | Exact counters, loyalty coupon (issue, revoke if unused, restore), sticky risk flag, demo Alerts page | — | Review workflow for flags; real rules (PM-3) |
| Live updates | Polling every 3–5 s while something can change | — | SSE fed by Postgres `LISTEN/NOTIFY` |
| Identity | Every customer endpoint scoped to the email; other customers' orders return 404 ([ADR-0008](../adr/architecture/0008-customer-scoping-without-auth.md)) | The email header stands in for a login | **Authentication** (G-17); staff auth for Alerts |
| Operations | `/health` readiness (checks the DB), graceful shutdown, env config | — | CI, metrics, tracing, alerting, deployment, backups |

Details and priorities for the missing column: [production-readiness.md](production-readiness.md).
