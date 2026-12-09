# ADR-0003: Postgres outbox for background work, sweep for expiry

- **Status:** Accepted (grilling round 2, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** infrastructure
- **Requirements:** R-10..R-17, R-20..R-24; G-25, G-33, G-34

## Context

Several things must happen outside the request: sending emails (R-12..R-15), expiring orders (R-10, R-11), processing refunds (R-17), and updating counters across modules (ADR-0001). These must survive crashes, run correctly with several worker copies, and never be lost because a write succeeded while the job enqueue failed.

Prisma (ADR-0002) can't share a transaction with an external job library, so "payment saved" and "email queued" would not be atomic with pg-boss or BullMQ.

## Decision

**Transactional outbox in Postgres, consumed by the `worker` process.**

- Table `outbox_events`: `id`, `type` (e.g. `payment.succeeded`), `payload` (JSON), `status` (`pending | done | dead`), `attempts`, `nextRunAt`, `lastError`, `createdAt`.
- Modules insert events **in the same Prisma transaction** as their business write. If the write commits, the event exists.
- Workers claim one event per transaction with `SELECT … WHERE status='pending' AND "nextRunAt" <= now() ORDER BY "nextRunAt" LIMIT 1 FOR UPDATE SKIP LOCKED` (raw SQL in `@fena/db`), dispatch it to the handlers registered by the modules, and loop until none is due.
- On failure: `attempts += 1`, `nextRunAt = now() + backoff` (exponential with jitter; the attempt limit bounds it). After N attempts (`OUTBOX_MAX_ATTEMPTS`, default 2) the status becomes `dead`, kept for inspection and replay.
- Handlers are **idempotent** (ADR-0001 rule 4). Delivery is at-least-once.
- One event row is consumed by all handlers for its type. Each handler runs in its own savepoint; a handler that succeeds is recorded in `infra.ProcessedEvent` and skipped when the event is retried, so only the failed handlers run again. Handlers stay idempotent because delivery is at-least-once.

**Expiry is a sweep, not a job per order.**

- Every ~15 s each worker runs one transaction: a conditional update that sets matching orders to expired (`paymentStatus='pending' AND "expiresAt" < now()`), plus an `order.expired` event per row (which releases stock and the coupon, and updates the abandoned counter).
- Several workers running the sweep at once is safe: the second `UPDATE` matches no rows.
- The exact 10-minute limit is enforced at payment time (ADR-0004), so a late sweep can't let a late payment through.

## Simulated failures (demo)

The engineer chose **deterministic** failures over random ones, so the reviewer can reproduce retries on purpose (grilling round 4). Since 2026-12-08 the transient failure is asked for **explicitly**, with a Dev button on the order page. It replaced triggers based on the item count, which a reviewer had to know about and could hit by accident. The refund triggers were dropped: a refund retry changes nothing the customer sees, so it showed nothing in the demo.

| Case | Trigger | Shows |
|---|---|---|
| Email, transient | Dev button **"Pay, email fails 1st try"** → 1st delivery attempt fails, retry succeeds | Backoff + retry |
| Email, permanent | Seeded customer `bounce@…` → every attempt fails → `dead` after 2 attempts (demo default, `OUTBOX_MAX_ATTEMPTS`) | Dead-letter; nothing lost; can be replayed |

The button sends `simulate` with the payment, and the `payment.succeeded` event carries it to the worker. The API refuses `simulate` (400 `DEMO_ONLY`) unless `DEMO_STAFF_VIEWS=on`, and the worker ignores it when `SIMULATE_FAILURES=off`. Refund failures have no demo trigger; the worker tests fail the provider on purpose, once (retried, then refunded) and on every try (the refund is marked failed, the customer sees "Refund delayed", and it is listed on the Alerts page).

Backoff is configurable: the demo uses 2 s, 4 s, 8 s… (with jitter); production would use minutes. `SIMULATE_FAILURES=off` disables the triggers in tests that don't need them. The relay records every handler try, failed ones included, in `infra.HandlerRun` (written after the handler's savepoint, so a rollback keeps it); the demo delivery log on the order page reads it.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **Own outbox + sweep** (chosen) | Atomic with business writes; no extra infrastructure; small and readable | We own retry/backoff code (~150 lines); Postgres polling cost at high volume |
| pg-boss / graphile-worker | Mature retries, cron | Not in the Prisma transaction → lost or ghost jobs |
| Redis + BullMQ | Fast, good tooling | One more component; same atomicity problem |
| Delayed job per order for expiry | Expires on time to the second | One job per order; lost jobs mean orders never expire; the sweep is simpler and recovers on its own |

## Consequences

- Local stack is just Postgres.
- Production path: keep the outbox and add a relay that publishes to a broker (SQS/RabbitMQ/Kafka). Handlers stay the same.
- Must test: two workers claiming at once, crash in the middle of a handler, the backoff schedule, dead-lettering.
