# Architecture

Deliverable §8.3, in depth. The short version is in [DELIVERABLES.md](../DELIVERABLES.md#83-high-level-architecture). This doc covers how the parts work and why. Each decision, with the options rejected, is in the [ADR index](../adr/index.md). Each use case, step by step, is in [flows.md](flows.md). How to run it: [README](../README.md#run).

**Contents:** [Production architecture](#production-architecture-proposed) · [Components](#components) · [Transactions and the outbox](#transactions-and-the-outbox) · [Events and order states](#events-and-order-states) · [Consistency and concurrency](#consistency-and-concurrency) · [Module boundaries](#module-boundaries) · [How to scale](#how-to-scale-r-25) · [Local shapes](#local-shapes) · [Implemented, simulated, missing](#implemented-simulated-missing)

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

## Components

| Component | Responsibility | Keeps state? | Scales with |
|---|---|---|---|
| **web** | React SPA: shop, cart with a live (non-binding) quote, order page, my orders, Mailbox. Polls while something can change. | No (cart in the browser's `localStorage`) | Served as static files (CDN) |
| **orders-api** | Validates every request (zod), scopes it to the customer, calls the modules, and saves business rows and their event in **one** transaction. Answers at once; never waits for email or a provider. | No | Request rate: add copies behind the load balancer |
| **worker: relay** | Claims due events from the outbox, runs each handler once, retries with backoff, dead-letters after the last try. | No | Event backlog: add copies |
| **worker: expiry sweep** | Every 15 s: marks unpaid orders past `expiresAt` as expired and writes `order.expired`. | No | One is enough; extra copies are safe |
| **PostgreSQL** | All data, one schema per module, plus the outbox (`infra`). Every correctness guard (stock, coupon, payment, refund) is a database condition. | **Yes**: the only shared state | Bigger instance, connection pooler (see [How to scale](#how-to-scale-r-25)) |
| **Payment, refund, email providers** | Simulated today: the customer picks the payment outcome; the demo email failures come from a Dev button and the `bounce@` customer. | | |

## Transactions and the outbox

Three ideas ([ADR-0003](../adr/infrastructure/0003-outbox-and-expiry-sweep.md)):
1. **Transaction:** several writes that count as one. Either all are saved (COMMIT) or none are (ROLLBACK). Nobody sees them before COMMIT.
2. **Outbox event:** "something happened" is just a row in `OutboxEvent`, written **in the same transaction** as the business change.
3. **Relay:** the worker reads those rows later and runs the follow-up work, one event per transaction.

**Step 1: the request.** Example: a successful payment. The order change and its event are saved together, or not at all.

```mermaid
sequenceDiagram
  participant API as orders-api
  participant DB as Postgres
  API->>DB: BEGIN
  API->>DB: INSERT payment attempt
  API->>DB: UPDATE order SET paid (only if still pending and before expiresAt)
  API->>DB: INSERT OutboxEvent payment.succeeded (pending)
  API->>DB: COMMIT
  Note over API,DB: all 3 rows appear at once.<br/>A crash before COMMIT: none of them exist.
```

**Step 2: the relay (every 1 s).** Each handler runs in a savepoint, a "mini transaction" inside the big one, so a failing handler undoes only its own writes.

```mermaid
sequenceDiagram
  participant W as worker
  participant DB as Postgres
  W->>DB: BEGIN
  W->>DB: SELECT next due event FOR UPDATE SKIP LOCKED
  Note over W,DB: the row is locked by this worker.<br/>Other workers skip it and take the next one.
  loop each handler (e.g. catalog counters, then email)
    W->>DB: already in ProcessedEvent? then skip
    W->>DB: SAVEPOINT handler
    alt handler works
      W->>DB: its writes + INSERT ProcessedEvent
      W->>DB: RELEASE SAVEPOINT (kept)
    else handler throws
      W->>DB: ROLLBACK TO SAVEPOINT (only its writes undone)
    end
  end
  alt every handler worked
    W->>DB: UPDATE event SET done
  else one failed
    W->>DB: UPDATE event: retry later with backoff (dead after the last try)
  end
  W->>DB: COMMIT (unlocks the row)
```

**When something goes wrong:**

| Situation | Result |
|---|---|
| The API crashes before COMMIT | Nothing was saved: no paid order, no event. The browser can retry with the same ids ([ADR-0006](../adr/architecture/0006-idempotent-writes.md)). |
| The API crashes right after COMMIT | The order is paid and the event waits. The worker picks it up; nothing is lost. |
| Two workers run at once | `SKIP LOCKED`: each takes a different event, never the same one. |
| The email handler fails, the counters handler worked | Only the email's writes are undone. The counters are recorded in `ProcessedEvent`, so the retry runs only the email. |
| A worker crashes mid-event | Its transaction rolls back, the lock is released, and the event is still pending for the next pass. |
| A handler keeps failing | After `OUTBOX_MAX_ATTEMPTS` (2) the event is `dead`. A dead email shows as "Not delivered" in the Mailbox. A dead refund is marked failed: the order stays `refund_pending` (the money may have gone out), shows "Refund delayed", and is listed on the Alerts page for a person. Other dead events stay in the database (no replay tool yet). |
| A worker crashes after a real provider call, before COMMIT | Not possible today: the email and refund providers are simulated, and their "call" is a row in the same transaction. With a real provider, the call would already have happened, the rollback would forget it, and the retry would call again. |

**"Exactly once" covers database writes only.** A handler's writes and its `ProcessedEvent` row commit together, so stock, counters and the simulated email and refund apply exactly once. A real provider is outside the transaction: delivery to it is at least once. Production fix: no network call inside the relay's transaction. Send with a provider idempotency key (the event id plus the handler name), so a repeated call is ignored by the provider, and record the result in a follow-up step.

## Events and order states

| Trigger (transaction) | Event | Handlers (worker, each applied once) |
|---|---|---|
| Payment succeeds | `payment.succeeded` | count completed order, mark coupon used, loyalty coupon, risk check · confirmation email |
| Sweep finds an unpaid order past `expiresAt` | `order.expired` | release stock and coupon reservation · count abandoned order, risk check |
| Customer cancels an unpaid order (G-24) | `order.cancelled` | the same handlers as `order.expired` |
| Customer requests a refund | `refund.requested` | refund via the (simulated) provider → publishes `refund.completed` |
| Provider confirms the refund | `refund.completed` | mark order refunded/cancelled · restock · count refund, revoke unused loyalty coupons · refund email |
| Loyalty threshold reached / customer flagged (inside the `payment.succeeded` or `order.expired` handler) | `loyalty.coupon_issued`, `customer.risk_flagged` | No handler yet: published for future consumers, e.g. a "you earned a coupon" email or a message to the fraud team. The user already sees the coupon, because `/me` reads the coupon table (polled every 5 s). Staff see the flag on the Alerts page, which reads the customer table. |

An order has two statuses: payment and order ([ADR-0004](../adr/domain/0004-order-and-payment-state-machine.md)). The customer sees one story, built from both:

| Payment status | Order status | Reached by | Who | Can go to |
|---|---|---|---|---|
| `pending` | `awaiting_payment` | Order created (a declined payment keeps it here) | orders-api | `paid`, `cancelled`, `expired` |
| `paid` | `confirmed` | Payment succeeds before `expiresAt` | orders-api | `refund_pending` (within 14 days) |
| `expired` | `cancelled` | Sweep, after `expiresAt` | worker | (final) |
| `cancelled` | `cancelled` | Customer cancels before `expiresAt` | orders-api | (final) |
| `refund_pending` | `confirmed` | Customer asks for a refund | orders-api | `refunded` |
| `refunded` | `cancelled` | The provider confirms the refund (`refund.completed`) | worker | (final) |

## Consistency and concurrency

Every rule that two requests could break at the same moment is a **condition in the database update**, never "read, check in code, then write". If the condition fails, nothing changes and the API answers 409.

| Rule | Guard | Tested by |
|---|---|---|
| Never sell stock that isn't there | `UPDATE product SET inStock = inStock - n WHERE inStock >= n OR allowSellingWhenOutOfStock` | Two customers order the last chair at the same moment: one gets 409. Another order takes the chair between the price check and the reservation: 409 |
| A coupon is used by one order | `UPDATE coupon SET reservedByOrderId WHERE reservedByOrderId IS NULL AND usedByOrderId IS NULL` | A second order with the same coupon gets 409. Another order takes the coupon between the price check and the reservation: 409 |
| Pay only once, and only within 10 minutes | `UPDATE order SET paid WHERE paymentStatus = 'pending' AND expiresAt > now` | Payment at 9:59 accepted, at 10:00 refused; two payments racing; payment vs. sweep at the deadline |
| Refund once, within 14 days | `UPDATE order SET refund_pending WHERE paymentStatus = 'paid' AND paidAt > now - 14 days`, one refund per order (unique `orderId`) | Two refund requests at the same moment start one refund |
| Counters stay exact | Atomic `increment`, inside a handler recorded in `ProcessedEvent` | Concurrent events; a retried event counts once |
| A retried request does nothing twice | Client-generated ids for orders and payment attempts ([ADR-0006](../adr/architecture/0006-idempotent-writes.md)) | The same request sent twice at once creates one row |

**The 10-minute deadline is exact; the sweep is not.** Payment is refused from the exact moment `expiresAt` passes, by the API's clock. The sweep only tidies up afterwards: it marks the order expired, and through `order.expired` releases the stock and the coupon. So for up to about 15 s, an order that can no longer be paid still holds its stock.

**One clock per process.** The API sets `expiresAt` and checks payment with its own clock; the sweep uses the worker's. Pay and expiry both require `paymentStatus = 'pending'`, so whichever runs first wins and an order is never both paid and expired. Clock skew only moves the edge: a worker running 5 s fast would expire an order 5 s early. With NTP the skew is milliseconds. Production fix: use the database's `now()` in the create, pay and expire updates, so one clock decides.

## Module boundaries

Built as a modular monolith, so a module can later move to its own service ([ADR-0001](../adr/architecture/0001-monorepo-and-deployable-units.md)).

**In place today:**

| Pattern | In the code |
|---|---|
| One package per module | `packages/catalog`, `orders`, `payments`, `notifications`, each with its own dependencies |
| Public API only | Each business module's `package.json` `exports` exposes only `src/index.ts`, so other packages can't import internals. `db` also exports its seed data and test helpers (`./seed-data`, `./testing`, `./test-global-setup`) |
| One Postgres schema per module | `@@schema("catalog" / "orders" / "payments" / "notifications")`, one `.prisma` file each |
| No cross-module foreign keys | Other modules' rows are referenced by id only (e.g. `Order.customerId`) |
| Each module touches only its own tables | catalog: customer, product, coupon · orders: order, line · payments: attempt, refund · notifications: email |
| Shared contracts | `contracts` holds the API request and response schemas (zod). Event payloads carry an order snapshot, so handlers never read the publisher's tables. `orders` types what it publishes (`PaymentSucceededPayload`, …); each consumer declares only the fields it reads (e.g. `OrderConfirmationSnapshot` in notifications) and doesn't depend on `orders` |
| Hosts only wire modules | `orders-api` mounts routes, `worker/handlers.ts` maps events to module handlers |
| Retry-safe handlers | Every handler is idempotent (`ProcessedEvent`), as a broker's at-least-once delivery needs |

**What a split would still need** (found in a review of the code):
1. **One shared Prisma client.** Any module *can* query any table. The boundary holds by convention; nothing enforces it.
2. **One migration history** for all schemas. Each service would need its own.
3. **Calls inside the caller's transaction.** `reserveStock(tx, …)`, `reserveCoupon(tx, …)` and `recordPaymentAttempt(tx, …)` take the caller's transaction. Across services, order creation becomes a saga, and payment an idempotent remote call.
4. **One shared outbox table.** Each service would get its own outbox in its own database. The code is reusable.
5. **Event payloads aren't in `contracts`.** ADR-0001 planned them there. Today publisher and consumer are checked against each other only at compile time, in the worker that wires them; at runtime the payload is cast (`as`), not validated. After a split, nothing would check it, so the payload schemas (zod) should move to `contracts` first.

**Split order, if ever needed:** `notifications` (only reacts to events), then `payments`, then `orders` with stock and coupons. The last one costs the most, because "create order + reserve stock + reserve coupon" is one transaction today.

## How to scale (R-25)

Postgres is the only shared part. The API and the worker keep no state, so scaling them means running more copies. Every later step takes load off Postgres. Steps in the order they are likely to be needed:

| # | When this grows | Do this | Ready today? |
|---|---|---|---|
| 1 | Requests | Run more `orders-api` copies behind a load balancer. | Yes: no sessions or in-memory state. Try it with `pnpm dev:scaled` ([Local shapes](#local-shapes)). |
| 2 | Background work (emails and counters lag behind) | Run more `worker` copies. Tune `RELAY_INTERVAL_MS` and `SWEEP_INTERVAL_MS`. | Yes: `SKIP LOCKED` gives each event to one worker. Parallel sweeps are safe. `pnpm dev:scaled` runs two. |
| 3 | Database connections (every copy opens its own pool) | Put a connection pooler (e.g. PgBouncer) in front of Postgres. | Not built (proposal). |
| 4 | Polling (each open order page asks every 3 s, the user menu every 5 s) | Push changes with SSE fed by Postgres `LISTEN/NOTIFY`. | Not built ([analysis.md](requirements/analysis.md), R-18). |
| 5 | Outbox tables (rows are never deleted) | Delete done events after N days. Keep dead ones until resolved. | Not built ([production-readiness.md](production-readiness.md)). |
| 6 | Events beyond what polling the outbox can handle | Keep the outbox and let the relay publish to a broker (SQS, RabbitMQ or Kafka). Handlers stay the same. | Not built ([ADR-0003](../adr/infrastructure/0003-outbox-and-expiry-sweep.md)). |
| 7 | One module outgrows the rest | Split it into its own service. It already owns its tables and talks to the others through events. | Possible, not needed now. |

**Limit by design:** an order for a product locks that product's stock row until it commits, so many orders for the **same** product queue up one after another. That's what keeps stock correct (R-23). Orders for different products don't wait for each other.

**Order lists stay cheap.** They use keyset pagination on `(createdAt, id)`, with an index on `(customerId, createdAt)`, so deep pages cost the same as the first.

## Local shapes

**`pnpm dev`:** one copy of each. `pnpm test:e2e` starts its own copy on separate ports, with a throwaway database.

```mermaid
flowchart LR
  B[Browser] -->|:5173, /api proxy| W[web - Vite dev server]
  W -->|:3000| A[orders-api]
  A --> PG[(Postgres 17<br/>docker compose)]
  K[worker<br/>relay 1 s · sweep 15 s] --> PG
  K --> SIM[Simulated providers<br/>email table · refund · payment outcome]
```

**`pnpm dev:scaled`:** the production shape on one machine.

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

Run it on its own: with `pnpm dev` also running, the `dev` worker can take events too, and they won't show in these logs. Files: [scripts/dev-scaled.mjs](../scripts/dev-scaled.mjs), the `lb` service in [docker-compose.yml](../docker-compose.yml) (profile `scaled`), [infra/nginx-lb.conf](../infra/nginx-lb.conf).

## Implemented, simulated, missing

| Area | Implemented | Simulated | Missing (production) |
|---|---|---|---|
| Catalogue, cart, pricing | Products, live non-binding quote, VAT per country, per-line rounding, coupons, currency selection ([ADR-0005](../adr/domain/0005-order-currency-selection.md), [0007](../adr/domain/0007-pricing-vat-and-rounding.md), [0011](../adr/domain/0011-cart-rules-and-price-preview.md)) | — | VAT rates with effective dates; FX |
| Orders | Create with atomic stock + coupon reservation, idempotent by client UUID, list (keyset pages, period tabs), detail with available actions | — | Search; admin view |
| Payment | 10-minute window (exact per clock), race-safe, idempotent attempts | Provider: the customer picks success or decline | Real PSP, webhooks, 3-D Secure |
| Expiry | Sweep every 15 s, stock and coupon released through events | — | — |
| Outbox | Transactional events, `SKIP LOCKED`, per-handler dedupe, exponential backoff with jitter, dead-letter | — | Broker relay; operator replay of dead events; retention/cleanup |
| Email | Confirmation and refund emails, rendered from the event snapshot, retried, dead-lettered | Delivery: written to a table and shown in the Mailbox; Dev button → 1st try fails; `bounce@` → always fails | Real provider, bounce webhooks |
| Refund | 14-day window (configurable), async two-event chain, restock, exactly once in the database; a refund that gives up shows as "Refund delayed" and is listed on the Alerts page | Provider: always succeeds; the worker tests make it fail | Partial refunds (out of scope); replay for a dead refund |
| Counters, loyalty, risk | Exact counters, loyalty coupon (issue, revoke if unused, restore), sticky risk flag, demo Alerts page | — | Review workflow for flags; real rules (PM-3) |
| Live updates | Polling every 3–5 s while something can change | — | SSE fed by Postgres `LISTEN/NOTIFY` |
| Identity | Every customer endpoint scoped to the email; other customers' orders return 404 ([ADR-0008](../adr/architecture/0008-customer-scoping-without-auth.md)) | The email header stands in for a login | **Authentication** (G-17); staff auth for Alerts |
| Operations | `/health` readiness (checks the DB), graceful shutdown, env config | — | CI, metrics, tracing, alerting, deployment, backups |

How to close the gaps, in priority order: [production-readiness.md](production-readiness.md).
