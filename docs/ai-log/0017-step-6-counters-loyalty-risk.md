# 0017 — Step 6: customer counters, loyalty coupon, risk flag (TDD)

- **Date:** 2026-12-04
- **Stage (§4):** Plan, implement, review

## Prompts (verbatim)

```
done resetting
```

The AI answered with the step 6 seams (pure rules in `catalog`; three counter functions run as relay handlers; worker tests through the real event chain; `/me` and `/alerts`; web header, coupon and Alerts page) and six defaults to confirm (a–f below).

```
i think we can proceed to step 6
```

Taken as confirming all six defaults.

## What the AI did

1. **Rules (unit, red → green):** `loyaltyThresholdsReached` and `isRisky` in `catalog/src/rules`, all thresholds configurable.
2. **Counters (worker integration, 13 tests, all red first for the right reason):** `recordOrderCompleted` (payment.succeeded: +1, coupon marked *used*, loyalty coupon per threshold, risk check), `recordOrderAbandoned` (order.expired), `recordOrderRefunded` (refund.completed: −1, revoke unused loyalty coupons above the count). Each changes the counter with an atomic `UPDATE … RETURNING`, so concurrent events for one customer serialise on the row lock.
3. **Mutation checks, all caught:** not marking the coupon used; revoking used coupons; no restore on re-earning; reading the count before the update (caught by both concurrency tests); ignoring the minimum order count; not publishing the rule events (that test passed on first run, so it was mutation-checked).
4. **API:** `/me` gains the counters and usable loyalty coupons; a test guards that the risk flag is never sent to the customer (mutation-checked). `GET /alerts` for the demo staff view.
5. **Security review (automated):** `/alerts` let anyone list flagged customers' emails, which is worse than G-17 (there you must already know an email). Fixed test-first: the route only exists with `DEMO_STAFF_VIEWS=on`, which `pnpm dev` sets.
6. **Found during the walkthrough:** after the engineer's `pnpm db:reset` the dev database was empty: Prisma 7's `migrate reset` no longer runs the seed. Ran `pnpm db:seed` (safe) and changed the root `db:reset` script to seed afterwards.
7. **Browser walkthrough (Playwright):** Dana pays her 5th order → header shows 5 completed → "You earned LOYALTY5" in the cart, Use it applies −10%; refunding that order → back to 4, typing LOYALTY5 gives "Coupon LOYALTY5 has expired". Eoin's new order expired (only that test order was back-dated in the dev DB) → 3 abandoned → listed in Alerts as "3 of 4 orders abandoned". Checked at phone width.

## Decisions

| # | Question | Decision |
|---|---|---|
| a | Loyalty coupon code | `LOYALTY5`, `LOYALTY10`, …; 10%, no category (confirmed) |
| b | Revoking a coupon an unpaid order has reserved | It is marked expired; that order keeps its discount and uses the coupon if paid (confirmed) |
| c | Clearing the risk flag | Never automatically; a person reviews it (confirmed) |
| d | Rule events | `loyalty.coupon_issued` and `customer.risk_flagged` published, no consumer yet; no loyalty email (confirmed) |
| e | `/alerts` scope | Not customer-scoped; **changed after the security review:** off unless `DEMO_STAFF_VIEWS=on` |
| f | Config | `LOYALTY_EVERY`, `LOYALTY_PERCENT`, `RISK_RATIO`, `RISK_MIN_ORDERS` (confirmed) |
| g | **Added during the build, to review:** customer re-reaches a threshold after a revoke | The revoked coupon is restored if unused (the count is exact, so the refund loop stays closed) |
| h | **Added during the build, to review:** how the customer learns about the coupon | The plan wrongly said `/me` already listed coupons. `/me` now lists usable loyalty coupons only; seed coupons stay entered by code (G-13) |
| i | Revoked coupon message | Reuses "Coupon … has expired"; no separate "revoked" wording |

## Engineer decisions

Confirmed defaults a–f. Items g–i were added during the build and kept as built.
