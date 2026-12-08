# ADR-0006: Idempotent writes (client-generated IDs)

- **Status:** Accepted (grilling round 3, decided in a side chat, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** architecture
- **Requirements:** R-09, R-16, R-20, R-23, R-24; G-23

## Context

A client sometimes can't tell whether its request worked: the response was lost (Wi-Fi drop, proxy timeout), the user double-clicked, or a client library retried. With several API instances, the retry may land on a different instance, so only the database can detect it. Without protection:

- **Create order** twice → two orders, stock reserved twice, and the coupon "already reserved" on the second.
- **Pay (succeed)** twice → the second gets `409 already paid`, so a customer who paid sees an error.
- **Refund** twice → the second gets `409`, the same UX problem.

Disabling the button only covers the double-click, not the lost response.

## Decision (POC): client-generated IDs + state-based idempotency

| Endpoint | Mechanism |
|---|---|
| `POST /orders` | The browser creates `id = crypto.randomUUID()` **before** sending and reuses it on every retry. If that ID already exists for this customer, the server returns the existing order (`200`) instead of creating a new one. |
| `POST /orders/:id/payments` | Same pattern with a client-generated `attemptId`. A retried attempt returns its stored result. |
| `POST /orders/:id/refund` | Idempotent through the target state: if the order is already `refund_pending` or `refunded`, return `200` with the current state (not `409`). The first request returns `202`, because the refund runs in the background. |

Rules:
- The client keeps the ID on network errors, timeouts and 5xx, and makes a **new** ID when the cart changes (a different order).
- An ID that belongs to another customer → `404`, and nothing changes (consistent with the order-privacy rule).
- The primary key enforces uniqueness. Collisions are not a practical concern (122 random bits).
- Reusing an ID with a different request → `409 IDEMPOTENCY_CONFLICT`. Orders compare the cart and coupon (`sameRequest()`); payment attempts compare the order and outcome. This is a per-endpoint check, not a general request fingerprint (see the production path).

## Production path (Stripe-style), recorded, not built

1. **Client:** one `Idempotency-Key` (UUID) per logical action. Auto-retry only on network errors, 5xx and `409 in progress`, with exponential backoff + jitter.
2. **API middleware** on every mutating endpoint:
   - the key is required (`400` if missing), scoped to the **authenticated principal**, not an email
   - a request fingerprint (method + path + body hash); the same key with a different request → `422`
   - key state `started → completed`; a concurrent request with the same key → `409`; a lease timeout so the key can be taken over if the holder crashed
   - the stored status and body are replayed, with an `Idempotent-Replayed: true` header
   - keys expire after ~24 h, removed by a cleanup job
3. **Real payment provider:** a request runs in phases with recovery points saved on the key row (order created → charge sent → charge confirmed), because an external charge can't be rolled back. Our key is passed to the provider as its idempotency key. Provider webhooks are deduplicated by event ID.
4. **Internal events:** outbox consumers are deduplicated through `processed_events` (ADR-0003, Q17).
5. **Operations:** metrics on replay rate, fingerprint mismatches and stuck `started` keys. At high volume, the in-progress lock can move to Redis with a TTL, while results stay in Postgres.

References: Stripe API docs, *Idempotent requests*; Brandur Leach, *Implementing Stripe-like Idempotency Keys in Postgres*; IETF HTTP API WG draft, *The Idempotency-Key HTTP Header Field*.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **Client-generated IDs + state-based** (chosen) | No extra table or middleware; the primary key enforces it; covers lost response, double-click and double-pay | Logic is per endpoint; no fingerprint check |
| Stripe-style `Idempotency-Key` middleware | One mechanism for every POST; fingerprint check; replays exact responses | Extra table, hook, lease handling; more than the POC needs |
| UI-only (disable the button) | Trivial | Doesn't cover the lost-response case |
