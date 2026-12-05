# 0028 — Email sending state, dev delivery log, two tries

- **Date:** 2026-12-05
- **Stage (§4):** Implement

## Prompt (verbatim)

```
I think option A looks better,
the bottom Area (with Emails):
1) looks strange - why plural
2) maybe would be nice to add dev area to show the logs - a tool to show what's going on - like in a AI conversation where different events (llm,resoaning,tools are decorated differently to show the nature of event)
3) also reduce attempts to 2
4) once logs are done (success or failure attempts - slowly collapse (animation) the "dev/debug with email events" area
```

## Engineer decisions

- Option A (spinner + demo hint) over simulate buttons: the worker stays automatic.
- A dev-only delivery log on the order page, styled per event kind.
- Retry limit cut from 5 to 2 tries.
- The log folds away with an animation once every email is sent or given up on.

## What the AI did

1. **Heading:** "Emails" became "Inbox", one word whether the order has one email or two (confirmation, then refund). Each email still being sent shows a spinner, "· sending…", and "Your order is already confirmed; failed tries are retried."
2. **Delivery log:** a failed try used to leave no trace (the handler's savepoint rolls back), so the relay now writes one `infra.HandlerRun` row per handler try after the savepoint: attempt, outcome, raw error, retry time, gave up. New migration `handler_runs`. `GET /orders/:id/delivery-log` serves the order's email tries, customer-scoped and only with `DEMO_STAFF_VIEWS=on` (raw errors are operator data). The dashed "Dev · delivery log" panel shows one line per step: event (violet, lightning), failed try (red), retry scheduled with its backoff (amber, clock), sent (green), gave up (red, ban), and a spinner while waiting. It holds the demo-failure hint and is hidden when the endpoint is off.
3. **Two tries:** `OUTBOX_MAX_ATTEMPTS` defaults to 2 (refunds too: an odd quantity still fails once, then succeeds). Updated in README, ADR-0003, analysis Q27, the worker header and the tests.
4. **Fold:** 1.5 s after the last email is sent or given up on, the panel folds over 0.7 s (grid-rows transition) to a one-line header ("2 tries" / "not delivered"), placed under the emails; clicking it reopens. An order that's already finished loads folded with no animation; a new email (refund) opens it again.

Tests: two relay tests (tries recorded, last one marked given up) and two API tests (log contents and scoping, 404 outside the demo); worker 42 and API 56 pass. Checked live with an odd-quantity order and bounce@example.com.

## Follow-up

- Open, for the engineer: "Inbox" is the AI's pick for the heading.

```
change
> Your order 6a96a8d4 is confirmed.

to
Your order is confirmed.
```

The confirmation email now says "Thank you for your payment. Your order is confirmed." with no order number, so it has no order link in the demo inbox. The refund email still says "We've refunded your order 6a96a8d4 in full." Renderer test and E2E check updated.

```
[screenshot: order breakdown — lines, Subtotal, VAT 20%, Total]
make subtotal/vat area gray and smaller font
```

Subtotal, discount and VAT rows are now `text-xs` in the muted grey, so the lines and the total stand out. The breakdown is shared, so the cart preview changed too.

```
[screenshot: Inbox — "Your order is confirmed" (Not delivered), opened, "Your order is still confirmed." selected]
move [screenshot] at right (similar to cart position ) separate by vertical bar - Change Inbox to Emailing...
```

Read as: move the whole email area into a right-hand column. Once an order is paid, the order page is two columns on wide screens (order left, emails right, vertical divider, right column sticky), the same pattern as the shop page and its cart; on phones the emails stack below with a top border. Unpaid and expired orders keep the single narrow column (no emails yet). Heading "Inbox" → "Emailing", styled like the "Cart" heading.

```
once again - why all emails fail ?
```

Checked the database: all 25 undelivered emails went to bounce@example.com (the seeded "always fails" customer the engineer was signed in as); every other customer's 12 emails were sent. Nothing to fix. The AI offered to label that customer in the picker ("emails always fail"); not decided.

```
please use shadcn widget for "problem with this order" toggler
```

Added shadcn's Collapsible (`pnpm dlx shadcn@latest add collapsible`) and replaced the native `<details>` with it: a button trigger with a chevron that turns when open, content indented under the label.

```
[screenshot: Cart — item rows with − 1 +, coupon field, "Remove coupon LOYALTY5" link, price breakdown]
1) make item in the card list odd/even bg differ - better readability
2) move remove coupon "button" to the same ljne as `discout (layalty) ... ` - as a gray (red o n hover/destruction  variant)  cross xs button
```

1. Cart item rows are striped (every other row on the muted background, rounded, padded) so each name lines up with its quantity buttons.
2. The "Remove coupon" link is gone; the Discount row has an extra-small ghost × button, grey, red on hover (`aria-label` "Remove coupon CODE"). Only the cart passes `onRemoveCoupon`, so the order page has no button. In the cart, an applied coupon keeps its Discount row even when it takes nothing off, so it can always be removed.

```
also input with apply imho is not needed since we have already use it button - which is kinda apply it
```

Not changed. The AI pointed out that "Use it" only lists earned loyalty coupons (and only when the customer has one); seed coupons such as FURNITURE20 are entered by code (ai-log 0017), and the input is also how a reviewer tries the rejected cases for R-05 (expired, another customer's, category with no matching item). Options offered: keep the input but fold it behind an "Have a coupon code?" link; or list all the customer's coupons as "Use it" buttons and drop the input (reverses the 0017 decision). Open: awaiting the engineer's choice.

```
I like 1, go for it
```

Engineer chose option 1. The cart shows earned coupons ("Use it") first, then a "Have a coupon code?" link; clicking it opens the code field (focused) with Apply. While a coupon is applied there is no link or field (one coupon per order, G-10); a rejected code keeps the field open with the error so it can be fixed; removing the coupon (×) folds it back to the link. Checked in the browser: link → BOGUS rejected → FURNITURE20 applied → removed.
