# 0015 — Step 5b: order list (missed in the plan; grilling + TDD)

- **Date:** 2026-12-04
- **Stage (§4):** Review, plan, implement, validate

## How the gap was found

After step 5 the engineer asked, in a side chat, where a customer would see their orders and ask for a refund.

```
so - do we already the order list where we can ask for a refund?
```

The AI checked: there was no list page, and only `/` and `/orders/:id` existed. R-18 ("List orders; view one order…"), G-18, ADR-0008, §5 item 5 and the `(customerId, createdAt)` index all called for one.

```
is it in the plan?
```

**No.** The Q29/Q30 build plan (infra → create order → pay/expiry/outbox → email → refund → counters → docs) never listed it. The AI had followed that plan step by step, so it missed the list too, and it said so.

## Grilling (verbatim prompts)

```
agree, /grill-with-docs requirements and functionality of the order list
```

The `domain-modeling` part of that skill doesn't exist here. The AI ran the grilling skill and said so. Round 1 asked Q1–Q10: page and route, which statuses, paging, row content, actions on the list, how to show the refund, live updates, the API shape, search, and placement in the plan.

```
q1-q5: agree with proposed options / q6: it's unusual for more to see always this refundable message - it's almost like asking to do it. instead maybe a separatea area - not satisfied - you can refund - or maybe part of troubleshouting ? WDYT? / q7: (SSE to notify about refresh ?) WDYT ? / q8: agree with option a / q9: no need search - but filtering by date (this week/month/year would be helpful - also good idea to create a each seed data to cover edge cases (like order 1 day/moth/year ago , that will cover case for refundable and not refundable / q10: are we ok to implement now?
```

```
agree with your views on my points (q6-q9) / Q11: agree / q12: current week, current month/ current year | **all** (selected by default ) <-- how about these (tabs)? / q13: ok / q14-q15: ok with option a / q10 - ok - stick where is leat to be pre-built (all the dependencies will be ready to be on top of)
```

```
q16: this week is till next Monday (not included) - makse sense ?
```

```
not quite : a week is Monday 00:00 -> Sunday 23:59:59
```

The AI explained that it's the same week. "Monday 00:00 to Sunday 23:59:59" is how a person reads it. The code checks `createdAt < next Monday 00:00` because timestamps carry milliseconds, so an order at 23:59:59.500 isn't lost. The screen uses the engineer's wording ("Mon 30 Nov – Sun 6 Dec"). The API only sends the start.

```
confirm
```

### What was agreed

| # | Decision |
|---|---|
| Q1–Q4 | A "My orders" page at `/orders`, linked from the header. It shows all statuses, newest first, 20 per page with Load more (keyset on `createdAt, id`). Each row has the date, short reference, item summary, total, payment badge and order status. |
| Q5, Q6, Q11 | **Engineer's idea:** an always-visible "refundable" message reads like an invitation to refund. The list offers **Pay now** only. The order page puts refunds under a collapsed **"Problem with this order?"** section, which shows the deadline only once opened, or "The refund period … ended on …". |
| Q7 | Poll every 3 s while any order on screen is awaiting payment or has a refund in progress. **The engineer suggested SSE.** It is recorded as the production path (SSE fed by Postgres `LISTEN/NOTIFY`) and not built. |
| Q8 | `GET /orders` returns the same order shape as `GET /orders/:id`, plus `refundableUntil` on both. |
| Q9, Q12, Q16 | No search. **Engineer's idea:** tabs This week (Mon–Sun) / This month / This year / All (default All), calendar periods in the browser's timezone. |
| Q10 | Build it now, as step 5b. It depends only on what already exists, and step 6 can build on its seeded history. |
| Q13–Q15 | **Engineer's idea:** seed past orders to cover both sides of the refund window. They match the existing counters, use full records (no stock changes, no events), have fixed ids and are re-dated on every seed run. |

## How the AI worked (TDD)

- **Domain:**
  - `refundableUntil`: 3 tests, red then green.
  - `decide("refund")` now uses `refundableUntil`, so there is one deadline rule.
- **API:** 6 tests for `GET /orders`, all red (404) before the route existed:
  - customer scoping
  - newest first
  - every order exactly once across pages when **all orders share one timestamp**
  - default page size of 20
  - `createdFrom`
  - 400 for a bad cursor or limit
- **Mutations, each caught by exactly one test:**
  - dropping the `id` tie-break
  - dropping the customer scope
  - dropping the `createdFrom` filter
- **Seed history:** 6 worker tests:
  - counters agree with the history
  - both sides of the refund window
  - payment, refund and emails recorded
  - re-running moves the dates and adds nothing
  - unique short references
  - no stock changes or events
- **Seed mutations, all caught:**
  - flipping one of Alice's orders to refunded
  - moving her recent order to 14 days
  - skipping the payment-attempt cleanup
- **Browser walkthrough (Playwright):**
  - Dana's list and all four tabs (ranges checked)
  - "Problem with this order?" open on a 13-day order (deadline + button) and on a 15-day order (period ended, no button)
  - Pay now on Brendan's list (row → Paid / Confirmed)
  - phone width (390 px)
- **Found in the walkthrough and fixed:**
  - Every seeded order showed the same short reference (`5eed0000`). A test was added (red), then the ids were fixed.
  - "Awaiting payment" appeared twice on a row.
  - At phone width, "All" wrapped onto its own line.

## Decisions the AI made that the engineer should review

- **History seed lives in `worker`, not `db`:**
  - It prices orders with `quoteForCustomer` and writes emails with `deliverEmail`.
  - Doing that from `@fena/db` would create a package cycle or copy the rules.
  - `pnpm db:seed` now runs both seeds.
  - Per-test resets stay catalog-only, so existing tests are unaffected.
  - It writes module tables directly, like the catalog seed does. It's a dev/test fixture, not a runtime path.
- **Cursor:** opaque base64url of `[createdAt, id]`. A malformed cursor gets a 400 `INVALID_CURSOR`. `limit` is 1–100, default 20.
- **`refundableUntil` is the exclusive end**, null if the order was never paid. The UI shows it only for paid orders.
- **Dev database cleanup:** the first seed run used ids that all started `5eed0000`. The AI counted those rows (10 orders, 8 payments, 9 emails, 1 refund, exactly what it had seeded), deleted them and re-seeded. It did not run `db:reset`.
- **Known dev-data drift:** Alice and others have orders from earlier manual walkthroughs, so on the dev database their counters no longer match their history. Only `pnpm db:reset` clears that, and it needs the engineer's consent.
- **ADR not edited:** the polling-vs-SSE note is in analysis.md (R-18 row). Moving it into ADR-0009 is the engineer's call.

## Engineer decisions

Spotted that the order list was missing from the plan, and added it as step 5b. The decisions are in [What was agreed](#what-was-agreed). The engineer's own ideas were the refund option behind "Problem with this order?" (Q6), SSE as the production path (Q7), the period tabs (Q12) and seeding past orders on both sides of the refund window (Q13).
