# 0035 — Cancel an unpaid order

- **Date:** 2026-12-08
- **Stage (§4):** Implement

## Prompt (verbatim)

```
last improvement - and cancel order button - to "release the locks", including the coupon
```
```
place the button (destructive on the same raw as `Pay now`)
```
```
right aligned
```
```
sime bg/ just destructive text
```
```
no bg/ just destructive text
```
```
hover bg should be also destructive
```
```
awesome, add e2e test, verify this scenario, than commit and push
```

## Engineer decisions

- The cancel button is a destructive button in the same row as "Pay now", aligned to the right, with no background, only red (destructive) text, and a light red background on hover.
- Reverse G-24 ("Can a customer cancel an unpaid order? Not required; skip."): the customer can cancel an unpaid order, and its stock and coupon are released.
- Agreed with the AI's three defaults below: a new `cancelled` payment status; cancel only before `expiresAt`; a cancelled order counts as abandoned.

## What the AI did

**State machine (ADR-0004).** A new customer action, `cancel`: `pending → cancelled` (order status `cancelled`), allowed only before `expiresAt`. It uses the same guard as pay, so pay and cancel can't both win. After `expiresAt` the sweep expires the order, as before. `availableActions` now lists `cancel` for an unpaid order. A new payment status `cancelled` and a `cancelledAt` column (migration `order_cancel`).

**Release.** `POST /orders/:id/cancel` changes the status and writes an `order.cancelled` event in one transaction. The worker gives it the same handlers as `order.expired`: release the stock and the coupon reservation, and count the order as abandoned. The handler names are shared, which is safe: the dedupe key is the event id plus the handler name. Cancelling again returns the cancelled order (200, ADR-0006). Paying a cancelled order is a 409 `ORDER_CANCELLED`.

**UI.** A "Cancel order" button in the same row as "Pay now", pushed to the right edge, with no background, only red (destructive) text (a `ghost` button), and a light red background on hover (the engineer's placement; the first version was a quiet link below the row). It asks for confirmation ("Nothing has been charged. Its items go back on sale and coupon … can be used again"), as the refund does. A cancelled order shows a "Cancelled" badge and card.

**Defaults (agreed by the engineer):**

| Choice | Default taken | Why | Alternative |
|---|---|---|---|
| Status name | New `cancelled` payment status | `expired` would misreport what happened | Reuse `expired` (no migration) |
| When | Only before `expiresAt` | Pay and expire stay complementary; after the deadline the sweep does the same release | Also allow it in the ≤15 s before the sweep |
| Counters (ADR-0010) | Counts as abandoned | Otherwise a customer avoids the risk flag by cancelling instead of letting orders expire | Not counted: cancelling is honest, expiry is not |

**Tests.** Domain: cancel within the window, refused at `expiresAt`, refused for paid, expired and cancelled orders. A cancelled order can't be paid or expired. API: cancel, cancel again, pay after cancel, cancel after pay, cancel after the window, another customer's order. A payment that lands between the cancel's read and its update wins: the test holds the row lock (the 0034 technique). It fails 5 of 5 runs with the SQL guard removed, while a plain race passed 5 of 5 without it. Worker: the coupon is quotable again and the abandoned count goes up. Two cancels plus a later sweep give the stock back once. E2E: Alice places an order with WELCOME10. A second cart is refused the coupon ("already used by another order"). She cancels the order, after which it can't be paid, and WELCOME10 applies again in the cart without waiting 10 minutes. With the `order.cancelled` handlers removed, this test fails. The e2e web server now starts with `--bypass-lock`, so the suite runs while `pnpm dev` is up (Vite allowed only one dev server per project).

**Also fixed:** a type error in `orders.test.ts` from `a0e7db7` (`noUncheckedIndexedAccess`). Its lock helper moved to `test/helpers.ts` so both test files use it.
