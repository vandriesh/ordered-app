# Production readiness

Deliverable D-6. What must change before this runs for real customers, roughly in priority order. Items marked **blocker** must be done before launch. These are proposals; none is decided by an ADR yet.

## Blockers

| # | Item | Why | Proposal |
|---|---|---|---|
| 1 | **Authentication** | Anyone who knows an email can read that customer's orders and act on them (G-17, ADR-0008). | Customer login (OIDC or magic link); the API takes the customer from the token, not a header. The scoping code stays as it is. |
| 2 | **Staff authorisation** | `GET /alerts` lists flagged customers and `GET /orders/:id/delivery-log` shows raw provider errors. Today both only exist with `DEMO_STAFF_VIEWS=on`. | Separate staff role and app; audit log for who viewed what. |
| 3 | **Real payment provider** | Payment is a button that picks the outcome. | PSP integration with idempotency keys, webhooks as the source of truth, and the same conditional `UPDATE` guarding the 10-minute window. |
| 4 | **Real email provider** | Emails are rows in a table. | Provider API in the existing handler; bounce/complaint webhooks; keep the retry and dead-letter path. |
| 5 | **Operator path for dead events** | A dead refund stays "Refund in progress"; a dead email is only visible in the Mailbox. | Dead-letter dashboard with replay (reset the event's `status`/`attempts`; for email also clear the `dead` email row, because delivery skips any existing row with the same key), plus an alert when anything dies. |
| 6 | **CI and deployment** | No pipeline yet. | CI running typecheck, unit, integration (Testcontainers) and E2E; migrations applied by a single job before the new version rolls out (expand → migrate → contract). |

## Reliability and operations

- **Build and release:** `orders-api` and `worker` run TypeScript through `tsx`, with no build step. Compile TS to JS (or bundle), build one container image per deployable (`web` as static files, `orders-api`, `worker`), and run `prisma migrate deploy` as a release step.
- **Metrics and alerts:** outbox backlog and oldest pending event age, dead events, handler failure rate, sweep lag (oldest pending order past `expiresAt`), payment/refund outcomes, API latency and errors.
- **Tracing and logs:** carry a correlation id from the request into the outbox event and its handlers; structured logs exist in the API (Fastify/pino), not yet in the worker.
- **Retention:** `OutboxEvent`, `ProcessedEvent`, `HandlerRun` and email rows grow forever. Archive or delete done events after N days; keep dead ones until resolved.
- **Personal data in events:** event payloads carry an order snapshot with the customer's name and email. Limit who can read the outbox, and include it in data-deletion requests.
- **Backups and recovery:** point-in-time recovery for Postgres; test restores.
- **Known gap:** if a handler's `onGiveUp` hook itself throws, the event stays pending and is retried. It is untested.

## Scale (R-25)

- API and worker are stateless; add copies. `SKIP LOCKED` already lets many workers share the outbox.
- When Postgres polling becomes the bottleneck, keep the outbox and let the relay publish to a broker (SQS, RabbitMQ or Kafka); handlers stay the same (ADR-0003).
- Order lists use keyset pagination on `(createdAt, id)` with an index on `(customerId, createdAt)`, so deep pages stay cheap; move list reads to a replica when needed.
- Replace UI polling with SSE fed by `LISTEN/NOTIFY` (analysis.md, R-18 row).

## Security

- Rate limiting on order creation, quote and payment (per customer and per IP).
- Stripe-style `Idempotency-Key` middleware instead of client-generated ids only (ADR-0006).
- Secrets from a secret manager; `.env` is for local development only.
- Customer-facing errors never include internal details (already done for emails: `failureReason` instead of the raw error).

## Business rules still to confirm

The PM questions in [pm-questions.md](requirements/pm-questions.md) have proposed answers that were built as defaults: backorder limit (PM-1), mixed currencies (PM-2), the real loyalty and risk rules (PM-3), per-line rounding (PM-4), the 14-day refund window (PM-5), coupons on refund (PM-6), shipping (PM-7). VAT rates need effective dates before any rate change.
