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

## Engineer decisions

_(to fill in)_
