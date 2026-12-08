# 0024 — Order page: status cards, warning for a decline

- **Date:** 2026-12-05
- **Stage (§4):** Implement, design

## Prompt (verbatim)

```
lst comment:
[screenshot: order id struck out in the order page header]  remove order id from order page
1) make the decline as warning variant card
2) [screenshot: the Payment / Order status block]  this card has mixed content - separate as info cards, do you have better ideas?
```

## What the AI did

- Order page header: no order id. It now reads "Placed <date> · ships to GB".
- Alert gained `warning`, `info`, `success` and `muted` tones (light and dark). A declined payment shows as a warning card with an icon, and so does the "total changed since your preview" notice.
- Idea offered and built: splitting the block into two cards alone would still repeat the status lines above it ("Pay within…", "Refunded on…"). So those lines moved into two side-by-side cards, **Payment** (the money: countdown, paid/refund dates) and **Order** (delivery: reserved, confirmed, or cancelled and why). Each fact appears once, and the card colour shows the tone.

Checks: lint, typecheck. E2E not run (`pnpm dev` running); the texts it checks ("Your order is confirmed.", "The payment was declined.") are unchanged.

## Follow-up

```
please, no more cards in cards in cards
[screenshot: refund confirmation box inside the "Problem with this order?" box inside the order card]
```

Flattened: "Problem with this order?" is now a section with a top rule (like Emails), the refund confirmation has no box, and the Mailbox lists emails with dividers instead of bordered boxes. The status cards stay as the only tinted blocks, one level inside the order card.

## Engineer decisions

Removed the order id from the page and made a decline a warning card. Accepted the AI's idea of two status cards, then asked for no nested cards.
