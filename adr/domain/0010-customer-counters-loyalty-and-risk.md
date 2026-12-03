# ADR-0010: Customer counters, loyalty coupon, risk alert

- **Status:** Accepted (grilling rounds 3–4, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** domain
- **Requirements:** §6.1 (`completedOrdersCount`, `abandonedOrdersCount`); G-31, G-32

## Context

The existing customer structure carries `completedOrdersCount` and `abandonedOrdersCount`. The PDF says the data "reflects existing business rules", so these counters most likely feed rules. The engineer decided that two such rules prevail: **a loyalty coupon** and **a fraud/risk alert**.

Because rules depend on them, the counters must be exact. A refund-and-reorder loop must not earn loyalty rewards.

## Decision (accepted part)

- Counters live in `catalog` (customers belong there). They are updated **only through events** from `orders`/`payments`:
  - `payment.succeeded` → `completedOrdersCount + 1`
  - `refund.completed` → `completedOrdersCount − 1` (this replaces the earlier round-2 answer "unchanged on refund")
  - `order.expired` → `abandonedOrdersCount + 1`
- Each event is applied **exactly once** per handler, using a `processed_events(eventId, handler)` row in the same transaction as the counter update (the outbox delivers at least once).
- After a counter changes, `catalog` evaluates the rules and, if they fire, writes its own events (`loyalty.coupon_issued`, `customer.risk_flagged`).

## Rules (round 4)

**Loyalty coupon**
- Every **5th** completed order (5, 10, 15, …) issues a **10% coupon with no category** to the customer.
- Issued once per threshold, keyed by `loyalty:<customerId>:<n>`, so retries can't issue it twice.
- If a refund drops `completedOrdersCount` below a threshold, the coupon for that threshold is **revoked if it hasn't been used** (marked `expired`). A used coupon stays used. This closes the "buy 5, get the coupon, refund 5" loophole.

**Risk alert**
- Fires when `abandoned / (completed + abandoned) ≥ 50%` **and** `completed + abandoned ≥ 4`, so a new customer isn't flagged after one bad afternoon.
- Action: **flag only**. Set `riskFlagged` on the customer, emit `customer.risk_flagged`, and show it in a demo "Alerts" view. **No blocking**: an invented rule must not cost real sales; a person reviews the flag.

All thresholds come from config. Questions for the PM: the real loyalty and risk rules behind these counters.
