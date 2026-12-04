# 0021 — Fix what the council left open

- **Date:** 2026-12-04
- **Stage (§4):** Review, correct, document

## Prompt (verbatim)

```
what's left to fix?
```

```
please fix
```

## What the AI did

Listed the four items left open after council round 2 (0020) and fixed them:

- **Web lint:** the order list called `Date.now()` during render, so a Pay button could stay visible past the deadline until the next poll. Added a `useNow()` clock hook (`web/src/lib/clock.ts`), shared with the order page's countdown. Fixed the `useMemo` dependency warning in the cart. `eslint` is clean.
- **README §8.4:** added "Decisions, assumptions and limitations" (key decisions, business assumptions, known limitations), linking to the existing ADRs and PM questions.
- **Your decisions made visible:** the ~15 s gap before the status reads `expired`, and the 14-day refund window, are both in that section.
- **ADR-0011:** the repricing notice is marked "Not built yet" and listed as a known limitation. Nothing was built, and the decision itself was not changed.

Checks: lint, typecheck, E2E (3/3).

## Council round 3

Both reviewers re-checked `60b1cf9`: **9.5/10** each. Then:

```
fix 1-3
```

Fixed the three points from the Opus review, plus Sol's wording points:

1. README: stock is also returned on refund.
2. `CartPanel`: the retry-safe order id moved from `useMemo` (React may drop it) to a ref, made on submit and kept while the cart is unchanged.
3. Order list: the 1-second clock ticks only while an order on the page is still pending.
- Sol: the expiry lag is "a little over 15 s" (pause plus sweep time), the relay releases stock after the sweep, a failing email is kept as `dead`, polling is every 2–5 s, and ADR-0011 no longer contradicts itself.

| Delegate | Round 1 | Round 2 | Round 3 | Round 4 |
| --- | --- | --- | --- | --- |
| Claude Opus | 8.5/10 | 9/10 | 9.5/10 | 9.5/10 |
| GPT Sol | 8.5/10 | 9/10 | 9.5/10 | 9.3/10 |

## Item 4 built after all

```
looks like we agreed to fix all of them
```

The engineer chose to build the ADR-0011 notice rather than only document it (decided in a side thread). `POST /orders` takes an optional `expected` (the preview total and currency the cart showed) and returns `totalChanged`. When it's true, the order page shows the old and new totals before payment. 4 API tests added; the "Not built yet" note and the README limitation were removed. Checks: 145 unit/integration tests, E2E 3/3, lint, typecheck.

Council round 4 (**Opus 9.5/10, Sol 9.3/10**) found: a previous cart's placeholder quote could be sent as the expected total (now only a quote for the current cart is sent); a currency change wasn't flagged and the old total was shown in the new currency (now `expected` carries the currency too); and the banner and ADR-0011 named stock and coupons as causes, though those reject the order instead. All fixed.

## Engineer decisions

- Build the price-change notice (ADR-0011) instead of listing it as a limitation.

_(to fill in)_
