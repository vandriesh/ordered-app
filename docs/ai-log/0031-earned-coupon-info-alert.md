# 0031 — Earned coupon as an info notice

- **Date:** 2026-12-06
- **Stage (§4):** Implement

## Prompt (verbatim)

```
Nice. Also please make it a notification: the alert about earning a coupon - use info variant.
```

## Engineer decisions

- Show the earned-coupon message as a notice, using the `info` alert variant.

## What the AI did

In the cart, the "You earned …" box was a dashed border around plain text. It is now an `Alert` with `variant="info"` (sky tone), a gift icon, and a title: "You earned a coupon", or "You earned N coupons" when there are several. Each coupon keeps its own line with the code, the discount and a "Use it" button. The button is now `outline`, so it stands out on the blue background. The alert uses `role="status"` instead of `role="alert"`: a reward is not urgent, so screen readers don't interrupt for it. This applies at every screen width.

Checked in the browser at 390 px, with a loyalty coupon injected into the `/me` response.
