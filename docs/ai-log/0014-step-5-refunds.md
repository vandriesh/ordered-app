# 0014 — Step 5: refunds (TDD)

- **Date:** 2026-12-04
- **Stage (§4):** Plan, implement, review, validate

## Prompts (verbatim)

```
proceed to next step
```

The AI proposed four seams (domain `decide` for refund / complete_refund; `POST /orders/:id/refund`; worker integration through `refundOrder` + `runRelayOnce`; UI by hand) and four decisions: `orderStatus` after a refund (recommended `cancelled`), a dead refund stays `refund_pending` for a person, `REFUND_WINDOW_DAYS`, and deferring "coupon used on payment" again to step 6.

```
confirm
```

## How the AI worked

- Red → green: 3 domain cycles, 3 API cycles, 1 worker cycle for the full chain, then 4 worker behaviours that the chain already covered.
- Those 4 were reported as passing immediately and mutation-checked: disabling the odd-quantity provider rule, and restocking through the expiry release (which gives the coupon back), were both caught by the worker tests. Removing the `paid` guard from the refund request was **not** caught by the worker test (one order rarely interleaves, and the unique `Refund.orderId` is a second guard). The AI ran the same mutation against the 10-order API race test, which caught it (500 from the unique key).
- A test failed for the wrong reason (10 orders of 2 desks exceed desk stock); the AI said so and fixed the setup before treating it as red.
- Browser walkthrough against `pnpm dev`: paid odd-quantity order → "Request a refund" → inline confirmation → "Refund in progress" → refunded ~3 s later (provider failed once, retried); stock 5 → 6; refund email "Sent on try 2"; page updated without reload.

## Design

`POST /orders/:id/refund` → (one transaction) `refund_pending` + `payments.Refund` + `refund.requested` →
worker: `payments.processRefund` (simulated provider) → `refund.completed` →
`orders.markRefunded` (`refunded` / `cancelled`), `catalog.restock`, `notifications.refund_confirmation`.
Every event carries an `OrderSnapshot`, shared with `payment.succeeded`.

## Decisions the AI made that the engineer should review

- **ADR-0004 needs an update (not edited by the AI):** refunded orders get `orderStatus = cancelled` (your choice in this step), and the refund chain is two events (`refund.requested`, `refund.completed`) instead of one.
- **`restock` split from `releaseOrderReservation`:** expiry releases stock and the coupon; a refund only restocks (G-12).
- **Repeat refund request = 200 with current state**, also once refunded. A request that loses a race to a non-refund change returns `ORDER_NOT_REFUNDABLE`.
- **Refund email** reuses the email pipeline (`deliverEmail(kind)`), so it also follows the demo failures and the `bounce@` dead-letter.
- **Not built:** refund window shown in the UI ("refundable until"), an operator path for a dead refund.

## Engineer decisions

Chose `orderStatus = cancelled` after a refund. Confirmed the other three defaults: a dead refund stays `refund_pending` for a person, `REFUND_WINDOW_DAYS`, and "coupon used on payment" moves to step 6.
