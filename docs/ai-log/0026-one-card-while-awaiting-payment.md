# 0026 — One status card while the order waits for payment

- **Date:** 2026-12-05
- **Stage (§4):** Implement

## Prompt (verbatim)

```
[screenshot: two cards, both titled "Awaiting payment" (PAYMENT / ORDER)]
make 1  card
1. state product is reserverd for x:xx minutes (btw, 9:30 minutes sounds ok to you?)

that's it 1 card should be suffice to tell customer it's reserverd for limited time and waiting for the payment
```

## What the AI did

- While payment is pending, the order page shows one card: "Awaiting payment. Your items are reserved for the next 9 min 30 s. Pay before then, or the order expires and they go back on sale." Once time runs out: a warning card, "Payment window closed".
- Answered the wording question: "9:30 minutes" repeats the unit, and "9:30" alone can read as a clock time, so the countdown is written as "9 min 30 s" (or "45 s").
- The two cards (Payment / Order) stay for the later states, where they mean different things (paid vs. confirmed, refunded vs. cancelled).

Checks: lint, typecheck.

## Follow-up

```
[screenshot: "Paid / PAYMENT" and "Confirmed / ORDER" cards side by side]
2 confirmations? - why not 1 to summarise what's going on?
```

Agreed: two cards only help where the statuses differ, and one sentence can say that. Every state now has one summary card (tone, title, text): Awaiting payment, Payment window closed, **Paid and confirmed**, **Refund in progress** (order stays confirmed until the refund completes), **Refunded and cancelled**, **Expired** (cancelled, nothing charged). The E2E check moved from "Your order is confirmed." to the "Paid and confirmed" title.

## Engineer decisions

One summary card per state, instead of separate Payment and Order cards.
