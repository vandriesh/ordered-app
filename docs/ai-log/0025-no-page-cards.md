# 0025 — Pages without a card wrapper

- **Date:** 2026-12-05
- **Stage (§4):** Implement

## Prompt (verbatim)

```
ok,
next - I see every page is make like cards, except "/" route - remove page "card" wrapper
```

## What the AI did

My orders, Order and Alerts no longer sit in a `Card`. They use a plain page header (an `h1` styled like the shop's "Products" heading, plus a muted description) and the same widths as before. Cards are left only where they mean something: product cards, the cart, and the order's status cards.

Checks: lint, typecheck.
