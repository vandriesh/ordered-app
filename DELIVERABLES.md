# Deliverables: Fena Orders module

One short answer per deliverable in §8 of the assessment. Each answer links to the longer document behind it. Full docs list: [README: Docs](README.md#docs).

## 8.1 Source code

https://github.com/vandriesh/ordered-app

One pnpm monorepo with three deployables and four business modules:

| Package | What it is |
|---|---|
| `web` | React SPA: shop, cart, order page, my orders, mailbox |
| `orders-api` | Stateless HTTP API (Fastify + zod) |
| `worker` | Outbox relay (every 1 s) and expiry sweep (every 15 s) |
| `catalog`, `orders`, `payments`, `notifications` | Business modules. Each owns its tables (one Postgres schema each) |
| `db`, `contracts` | Prisma schema and migrations; API request and response schemas |

## 8.2 Setup instructions

Needs Node.js 24, pnpm 10 (`corepack enable`) and Docker.

```bash
cp .env.example .env
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev          # web http://localhost:5173 · API :3000 · worker
```

Open http://localhost:5173 and pick a demo customer. Each one shows a different case: VAT country, currency, loyalty coupon, risk flag, failing email. See [SEED-DATA.md](SEED-DATA.md#customers).

`pnpm dev:scaled` runs the production shape on one machine: a load balancer, two API copies and two workers. Settings and details: [README: Setup](README.md#setup).

## 8.3 High-level architecture

```mermaid
flowchart LR
  B[Browser<br/>React SPA] -->|HTTPS /api| LB[Load balancer<br/>TLS, auth, rate limits]
  LB --> A[orders-api × N<br/>validates, scopes to the customer,<br/>writes business rows + event]
  A -->|one transaction| PG[(PostgreSQL<br/>module tables + outbox)]
  PG -->|claim event, SKIP LOCKED| W[worker × M<br/>relay: emails, counters, refunds<br/>sweep: expires unpaid orders]
  W -->|handler writes| PG
  W -.-> ESP[Email provider]
  W -.-> PSP[Payment provider]
  A -.-> PSP
```

**How it works:**
- **The API** answers the customer at once. Every change writes its event to the outbox **in the same transaction**, so a side effect can't be lost or happen without the change.
- **The worker** does the slow work later: emails, counters, the loyalty coupon, the risk flag, refunds. It also expires unpaid orders after 10 minutes. Failed work is retried with backoff and dead-lettered.
- **The browser** sees background results by polling.

| | Components |
|---|---|
| **Implemented** | Web app, orders-api, worker (relay + sweep), Postgres with the outbox. All are stateless except Postgres, so they scale by adding copies. |
| **Simulated** | Payment provider: the customer picks success or decline. Refund provider. Email provider: emails go to a table, shown in the Mailbox. Failures are triggered by the request content, e.g. an odd quantity fails the 1st email try, and exactly 3 items make a refund fail every try (list: [README](README.md#run)). |
| **Needed for production** | Authentication, real payment and email providers (with webhooks), a load balancer with TLS, CI/CD, logs, metrics and alerts, a CDN. Later, if load requires it: a connection pooler and a message broker. |

The full diagram, with the implemented / simulated / missing status on each part, plus the scaling steps: [docs/architecture.md](docs/architecture.md). One sequence diagram per use case: [docs/flows.md](docs/flows.md).

## 8.4 Technical decisions and assumptions

**Key decisions**
- **Modular monolith, built to split into microservices later.** Today it's three deployables on one Postgres, simple to run. It's shaped for a later split:
  - each module owns its tables, with no cross-module joins;
  - modules use only each other's public functions and events;
  - API shapes live in `contracts`, and event payloads are typed by the module that publishes them;
  - every handler is idempotent.

  After a split, the outbox would publish to a broker and the handlers stay the same. The suggested order is `notifications`, then `payments`, then `orders`. `orders` is the expensive one: creating an order reserves stock and the coupon in one transaction, which would become a saga ([ADR-0001](adr/architecture/0001-monorepo-and-deployable-units.md)).
- **Transactional outbox in Postgres instead of a broker.** The event commits with the change, so nothing is lost and payment never waits for email ([ADR-0003](adr/infrastructure/0003-outbox-and-expiry-sweep.md)).
- **The 10-minute window is exact for a given clock.** Payment checks `expiresAt` in the same conditional update that marks the order paid. A background sweep only tidies up afterwards, releasing stock and the coupon ([ADR-0004](adr/domain/0004-order-and-payment-state-machine.md)). Pay and expiry both require `paymentStatus = 'pending'`, so an order is never both paid and expired. But the API and the worker each use their own clock, so with several servers the edge moves by their clock skew (milliseconds with NTP). Production would use the database's `now()` in both updates.
- **Concurrency is handled in the database.** Stock, coupons, payments, refunds and counters use conditional or atomic updates, never read-then-write in code.
- **Safe retries.** Orders and payment attempts use client-generated IDs, so a repeated request does nothing twice ([ADR-0006](adr/architecture/0006-idempotent-writes.md)).
- **Money as integer minor units.** VAT follows the delivery country, and rounding is done per line ([ADR-0007](adr/domain/0007-pricing-vat-and-rounding.md)).

**Technology choices** ([ADR-0002](adr/data/0002-postgresql-with-prisma.md), [ADR-0009](adr/process/0009-tech-stack-and-testing.md)): TypeScript end to end, so the API schemas (zod) are shared with the web app.
- **Postgres:** for transactions, row locks and `SKIP LOCKED`.
- **Prisma:** for a readable schema and typed queries.
- **Fastify:** small and fast.
- **React with Vite:** a quick SPA.
- **Vitest, Testcontainers and Playwright:** tests against a real database and a real browser.

**Business assumptions** (all open to change: [questions for the PM](docs/requirements/pm-questions.md))
- **Identity:** the customer is identified by email, with no login. Every request is scoped to that customer ([ADR-0008](adr/architecture/0008-customer-scoping-without-auth.md)).
- **Currency:** the order is charged in the customer's currency when every item has a price in it. Otherwise it uses a currency every item shares. Otherwise the order is refused; there is no FX ([ADR-0005](adr/domain/0005-order-currency-selection.md)).
- **Stock:** reserved when the order is created, released on expiry and returned on refund. Backorderable products have no limit.
- **Coupons:** single use, and not given back on refund.
- **Refunds:** full refunds only, within 14 days of payment (configurable).
- **Counters:** the two counters drive an invented rule: every 5th completed order earns a 10% coupon, and many abandoned orders raise a risk flag ([ADR-0010](adr/domain/0010-customer-counters-loyalty-and-risk.md)).

**Known limitations**
- **No authentication:** the email header is trusted, and the demo Alerts view (`DEMO_STAFF_VIEWS=on`) is open to anyone.
- **Simulated providers:** payment, refund and email are simulated.
- **Unpaid orders are cancelled up to about 15 s late.** Payment is refused exactly 10 minutes after the order is created. But the order is marked expired, and its stock and coupon released, only by the worker's sweep, which runs every 15 s. In between, the order still shows "Awaiting payment" in the order list. The order page already shows "Payment window closed".
- **Dead events:** there is no operator tool to replay them yet. Dead emails show in the Mailbox; other dead events only in the database.
- **Live updates:** they use polling (every 1–5 s), not push.
- **Browsers:** responsive layout is checked by hand only; E2E tests run on desktop Chromium.

All decisions with the options we rejected: [ADR index](adr/index.md).

## 8.5 Automated tests

`pnpm test` runs 157 unit and integration tests. `pnpm test:e2e` runs 5 browser tests. Both use a throwaway Postgres in Docker.

**Why these scenarios:** I tested where a bug would cost money or trust, not to reach a coverage number:

| Risk | Tested by |
|---|---|
| Wrong price | Pricing, VAT, rounding, coupon and currency rules (unit) |
| Selling stock twice, or a coupon used twice | Two customers order the last item at the same moment: one wins. Another order takes the last item, or the coupon, after this order's price check but before it reserves them: refused with 409. The test holds the row lock to force that timing (real Postgres). |
| Paying an expired order, or paying twice | Payment accepted at 9:59 and refused at exactly 10:00; a payment and the sweep racing at the deadline; two payments racing for one order |
| Lost or duplicate side effects | Retries, dead-letter, per-handler dedupe, two relays at once, a worker restart. One email and one counter update per event. |
| A refund done twice, lost, or after the window | Two refund requests at the same moment start one refund; a refund the provider keeps refusing is marked failed, shown as delayed and listed for staff, not left "in progress"; refused 14 days after payment; stock and refund email exactly once (simulated providers: with a real one, delivery is at least once, see [architecture](docs/architecture.md#transactions-and-the-outbox)) |
| Seeing another customer's order | Every endpoint returns 404 for another customer's order |
| The user never sees the result | Browser tests run the whole stack: pay → email sent; declined then paid; email retried; email dead-lettered; loyalty coupon; expiry; refund |

**Approach:**
- **Real database:** integration tests run against real Postgres (Testcontainers), not mocks, because the concurrency guarantees live in the database.
- **Tests proven to catch bugs:** each money guard (stock, coupon, payment, refund) has a test that fails when the guard is removed. A race that only sometimes interleaves is forced: the test holds the row lock, or runs the race ten times. Three guards back up another check (the payment deadline is also checked in `decide()`; `ProcessedEvent` also stops a repeated email or refund), so removing only one of a pair fails no test, by design.
- **Browser tests:** they use the same simulated providers as the app. The request content picks the outcome, so no special test mode is needed.

How to run them: [README: Test](README.md#test). The test names describe each scenario, e.g. *"two payments racing for one order: exactly one succeeds"*.

## 8.6 Production readiness

**Before launch:**
1. **Authentication** for customers, and a separate staff role for the Alerts view.
2. **Real payment and email providers,** with webhooks and idempotency keys.
3. **An operator tool** to see and replay dead events, plus an alert when an event dies.
4. **CI/CD:** typecheck, all tests, built container images, and migrations run as a release step.

**To operate it:**
- **Metrics and alerts:** outbox backlog, dead events and API errors.
- **Tracing:** a correlation id from the request through to the event's handlers.
- **Logs:** structured logs in the worker.
- **Backups:** point-in-time Postgres backups, with restore tests.
- **Cleanup:** remove old outbox rows.

**To scale:** add API and worker copies (this works today: `pnpm dev:scaled`). Then add a connection pooler, server push (SSE) instead of polling, and a broker behind the outbox if event volume needs it.

Full list in priority order: [docs/production-readiness.md](docs/production-readiness.md). Scaling steps: [docs/architecture.md: How to scale](docs/architecture.md#how-to-scale-r-25).

## 8.7 AI-assisted development

**Tool:** Claude Code in the terminal (Claude Opus), plus a second model (GPT Sol) for reviews.

**How I worked with it:**
1. **Brief.** I gave the AI the assignment. It turned it into requirements and open gaps, each with a suggested default.
2. **Grilling.** I had it question me with Matt Pocock's [`/grill-me`](https://github.com/mattpocock/skills/blob/main/skills/productivity/grill-me/SKILL.md) skill: five rounds on the first day. The outcomes (my decisions, or the AI's defaults I accepted) became ADRs.
3. **POC.** The AI built the POC step by step, test-first. For each step I confirmed the proposed tests and defaults. On the way I caught that the plan had no order list.
4. **Review.** Two models (`/council`) checked the POC against the assignment, and the findings were fixed.
5. **Use and fine-tune.** I used the app myself and reshaped the UI and behaviour from screenshots: order list, status cards, a dev delivery log, phone layout, cancelling an unpaid order.
6. **Improve.** Aligned TypeScript versions, added lint for every package, pinned dependencies, and added a script that runs several API and worker instances.
7. **Verify and audit.** A final review checked the claims against the code. It found AI mistakes I had missed: two guards with no failing test, and a race test that passed by timing. All were fixed. Since then, a guard counts as tested only if removing it makes a test fail.

**Three representative interactions:**

| What happened | Entry |
|---|---|
| **Research before deciding.** I didn't understand one idempotency gap, so I asked: *"help me with q20 (g23) - I don't understand the use case we are trying to figure out how to solve"*. The AI explained the trade-offs before I chose. | [0004](docs/ai-log/0004-idempotency-side-chat.md) |
| **Catching a gap in the plan.** The AI followed the build plan faithfully, but the plan had no order list. I asked: *"do we already the order list where we can ask for a refund? is it in the plan?"*. We traced it back to requirement R-18 and added it. | [0015](docs/ai-log/0015-step-5b-order-list.md) |
| **Correcting the AI.** The AI misread how the failure scenarios should work and started building a separate setup. I stopped it: one environment, and the request content decides the response. | [0018](docs/ai-log/0018-step-6b-e2e.md) |

**Further reading:**
- the summary: [docs/ai-usage.md](docs/ai-usage.md);
- the step-by-step log of prompts and decisions: [docs/ai-log](docs/ai-log/index.md). Logging stopped after entry 0035, during the final review follow-up.
