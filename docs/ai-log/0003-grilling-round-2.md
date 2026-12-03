# 0003 — Grilling round 2: modules, jobs, state machine, currency

- **Date:** 2026-12-03
- **Stage (§4):** Plan, research technical solutions

## Prompt (verbatim)

```
q7: packages/modules - both packages and modules sounds same to me, place features (modules) direct under packages - which in a way will defined (imported from) "@acme/orders" -> real path packages/orders

q8: option a
q9: agree with proposal
q10: accepted the proposal
q11: agreed to reject
q12: agreed with proposal
q13: this is the case we have to cover:
> **3. The counters probably feed rules we can't see (G-32).** Likely uses are loyalty coupons ("5 completed orders earns a 10% coupon") or a risk flag ("many abandoned orders").

q14: right, auth is not our concern - but we treat orders as it is . user with 1 email must not see user 2's orders - makes sense?
q15:
G-07 / G-03 decided (side chat):
- A product must have at least one price; a product with no price is invalid.
- Bank-conversion model: we never convert currency. We charge in a currency the product has a price for; the customer's bank converts if needed.
- Order currency: the customer's orderCurrency (now read as "preferred") when every line has a price in it; otherwise a currency all lines share, with a clear notice; otherwise reject "these items can't be bought together".
- Order stores its currency.
- VAT always follows deliveryCountry.
- Seed: all products have both prices, except one GBP-only (optionally one EUR-only) to show the rule.
- Future improvements / questions for PM: admin-managed FX rates to allow mixed-currency carts.
```

## Engineer decisions

| Q | Decision | Record |
|---|---|---|
| Q7 | Engineer rejected the AI's `packages/modules/` nesting: modules sit directly under `packages/` | ADR-0001 |
| Q8 | Own outbox table in the Prisma transaction | ADR-0003 |
| Q9 | Expiry sweep | ADR-0003 |
| Q10 | State machine with `expiresAt` guard | ADR-0004 |
| Q11 | Reject a coupon that matches no line | analysis.md |
| Q12 | Async refund, restock, refund email | ADR-0004 |
| Q13 | Counters must support hidden rules (loyalty/risk) → follow-up in round 3 | — |
| Q14 | Orders scoped to their owner's email → follow-up in round 3 | — |
| Q15 | Currency selection without FX (decided in a side chat) | ADR-0005 |
