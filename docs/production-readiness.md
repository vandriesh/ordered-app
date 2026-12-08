# Production readiness

Deliverable §8.6, in depth. The short version is in [DELIVERABLES.md](../DELIVERABLES.md#86-production-readiness). What must change before this runs for real customers, roughly in priority order. Items marked **blocker** must be done before launch. These are proposals; none is decided by an ADR yet.

## Blockers

| # | Item | Why | Proposal |
|---|---|---|---|
| 1 | **Authentication** | Anyone who knows an email can read that customer's orders and act on them (G-17, ADR-0008). | Customer login (OIDC or magic link); the API takes the customer from the token, not a header. The scoping code stays as it is. |
| 2 | **Staff authorisation** | `GET /alerts` lists flagged customers and `GET /orders/:id/delivery-log` shows raw provider errors. Today both only exist with `DEMO_STAFF_VIEWS=on`. | Separate staff role and app; audit log for who viewed what. |
| 3 | **Real payment provider** | Payment is a button that picks the outcome. | PSP integration with idempotency keys, webhooks as the source of truth, and the same conditional `UPDATE` guarding the 10-minute window. |
| 4 | **Real email provider** | Emails are rows in a table. | Provider API called outside the relay's DB transaction, with an idempotency key (event id + handler), so a retry after a crash doesn't send twice; bounce/complaint webhooks; keep the retry and dead-letter path. The same applies to the refund call. |
| 5 | **Operator path for dead events** | A dead refund is marked failed, shows as "Refund delayed" to the customer and is listed on the demo Alerts page, but nobody is notified and there's no way to retry it. A dead email is only visible in the Mailbox; any other dead handler (e.g. restock) is silent. | Dead-letter dashboard with replay (reset the event's `status`/`attempts`; for email also clear the `dead` email row, because delivery skips any existing row with the same key), plus an alert when anything dies. |
| 6 | **CI and deployment** | No pipeline yet. | CI running typecheck, unit, integration (Testcontainers) and E2E; migrations applied by a single job before the new version rolls out (expand → migrate → contract). |

## Reliability and operations

- **Build and release:** `orders-api` and `worker` run TypeScript through `tsx`, with no build step. Compile TS to JS (or bundle), build one container image per deployable (`web` as static files, `orders-api`, `worker`), and run `prisma migrate deploy` as a release step.
- **Metrics and alerts:** outbox backlog and oldest pending event age, dead events, handler failure rate, sweep lag (oldest pending order past `expiresAt`), payment/refund outcomes, API latency and errors.
- **Tracing and logs:** carry a correlation id from the request into the outbox event and its handlers; structured logs exist in the API (Fastify/pino), not yet in the worker.
- **Retention:** `OutboxEvent`, `ProcessedEvent`, `HandlerRun` and email rows grow forever. Archive or delete done events after N days; keep dead ones until resolved.
- **Personal data in events:** event payloads carry an order snapshot with the customer's name and email. Limit who can read the outbox, and include it in data-deletion requests.
- **Backups and recovery:** point-in-time recovery for Postgres; test restores.
- **One clock for the deadline:** the API and the worker each read their own clock, so the 10-minute edge moves by their skew. Use the database's `now()` in the create, pay and expire updates, and keep NTP on every host.
- **Known gap:** if a handler's `onGiveUp` hook itself throws, the event stays pending and is retried. It is untested.

## Scale (R-25)

The steps, in order, are in [architecture.md, How to scale](architecture.md#how-to-scale-r-25).

## Security

- Rate limiting on order creation, quote and payment (per customer and per IP).
- Stripe-style `Idempotency-Key` middleware instead of client-generated ids only (ADR-0006).
- Secrets from a secret manager; `.env` is for local development only.
- Customer-facing errors never include internal details. Done for the API (an unexpected error returns a plain `500 INTERNAL`; the detail goes to the log) and for emails (`failureReason` instead of the raw error). Next: a request id in the 500 body and the log line, so support can find it.

## Business rules still to confirm

The PM questions in [pm-questions.md](requirements/pm-questions.md) have proposed answers that were built as defaults: backorder limit (PM-1), mixed currencies (PM-2), the real loyalty and risk rules (PM-3), per-line rounding (PM-4), the 14-day refund window (PM-5), coupons on refund (PM-6), shipping (PM-7). VAT rates need effective dates before any rate change.
