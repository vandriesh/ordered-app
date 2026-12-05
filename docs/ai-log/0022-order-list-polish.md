# 0022 — Order list and status explanations

- **Date:** 2026-12-05
- **Stage (§4):** Implement, review

## Prompt (verbatim)

```
let's make my order page better: [screenshot of an order-list row, annotated]
1) no need to show id
2) make the whole row to be a link to the order page
3) move date as sub title (smaller fonf, on 2nd row)
4) remove canceled (kinda duplicated refunded) - we might have business status different but for UI it kinds repeats that longer is no longer valid
5) order details page might contains extra info explain what cancelled status is, I mean both statuse  to be clear what the difference is
```

## What the AI did

- Order list row: no order id; the item summary is the title and the date is a smaller second line. The whole row is a "stretched link" (the link's `::after` covers the row), so the Pay button stays a real button above it, because a button can't be nested in a link. Hover background and keyboard focus ring added.
- Only the payment badge is shown in the list; the separate order status line ("Cancelled") is gone.
- Order page: a Payment / Order block names both statuses with one plain sentence each (payment is about the money, the order is about delivery). The order sentence depends on the payment, because while a refund is in progress the order is still `confirmed` and "will be delivered" would mislead.

Checks: lint, typecheck. E2E not run: the engineer's `pnpm dev` was running, and Vite refuses a second dev server for the same project.

## Engineer decisions

- The list shows one status (payment). Both statuses are explained on the order page.
