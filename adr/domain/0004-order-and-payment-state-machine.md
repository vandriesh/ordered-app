# ADR-0004: Order and payment state machine

- **Status:** Accepted (grilling round 2, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** domain
- **Requirements:** R-09, R-10, R-16, R-18; G-19..G-22, G-28

## Decision

Two status fields on `orders`, plus a `payment_attempts` table.

```
paymentStatus:  pending ──pay ok──► paid ──refund requested──► refund_pending ──refund done──► refunded
                   │                                                   ▲   │
                   ├──expiresAt passed──► expired                       └───┘ refund failed: retried by the outbox
                   └──customer cancels──► cancelled   (G-24, before expiresAt)

orderStatus:    awaiting_payment ──paid──► confirmed
                       └──expired or cancelled by the customer──► cancelled
```

- `expiresAt = createdAt + 10 min` is stored on the order.
- **Payment attempt** (`POST /orders/:id/payments { outcome: "succeed" | "fail" }`) always inserts a `payment_attempts` row.
  - `fail` → the order doesn't change; the customer can retry until it expires.
  - `succeed` → conditional update `WHERE paymentStatus='pending' AND expiresAt > now()`. If 0 rows change, the order has expired or is already paid → `409`. On success, the same transaction writes `payment.succeeded`.
- **Expiry** (ADR-0003 sweep) uses the same kind of guard (`paymentStatus='pending' AND expiresAt < now()`). Pay and expire can't both win.
- **Cancel** (`POST /orders/:id/cancel`, G-24, added 2026-12-08): the customer gives up an unpaid order before `expiresAt`. Same guard as pay (`paymentStatus='pending' AND expiresAt > now`), so pay and cancel can't both win; from `expiresAt` on, the sweep expires it instead. Sets `cancelled`/`cancelled` and `cancelledAt`, and writes `order.cancelled`, which has the same handlers as `order.expired` (release stock and coupon, count as abandoned). Cancelling again returns the cancelled order (200).
- **Refund** (`POST /orders/:id/refund`) is only allowed from `paid` and **within 14 days of `paidAt`** (configurable; grilling round 5). After that → `409 refund window closed`, and the UI hides the action. It sets `refund_pending` and writes `refund.requested`. The worker simulates the provider (demo failures from ADR-0003: an odd total quantity fails the 1st attempt, retried with backoff; exactly 3 items fail every attempt; `SIMULATE_FAILURES=off` disables it) and writes `refund.completed`. The `refund.completed` handlers set `refunded`, return stock to inventory and send the refund email.
- Every transition goes through one function in `@fena/orders/domain` that lists the allowed transitions. The API and the worker use it, so the UI can show "available actions" (R-18) from the same source.

## Consequences

- The 10-minute limit is exact at payment time, even if the sweep runs late. It is measured by the API's clock; with several servers the edge moves by their clock skew (production: the database's `now()`).
- A failed refund never reverts to `paid` on its own; after N attempts it dead-letters and needs a person (documented limitation). It is marked failed, the customer sees "Refund delayed", and it is listed on the Alerts page.
