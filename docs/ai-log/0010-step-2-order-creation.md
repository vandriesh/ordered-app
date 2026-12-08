# 0010 — Step 2: order creation (TDD)

- **Date:** 2026-12-03
- **Stage (§4):** Implement, review, validate, correct

## Prompts (verbatim)

```
ready for step 2 (tdd)
```

The AI proposed the seams to test (pure `quoteOrder` domain function; HTTP API via `app.inject()` on a real Postgres; UI checked manually in this step) and the behaviours per seam.

```
confirm
```

## How the AI worked

- Red → green per behaviour: 9 domain cycles, then API cycles. Expected values were worked out by hand in test comments, never with the code's own formula.
- **Tests that passed immediately were reported as such** (IE VAT, per-line rounding, race, cross-customer GET): the code from an earlier cycle already covered them. For the race and cross-customer guards, the AI did a **mutation check**: it removed the guard, saw the test fail, and restored it. The race test also showed the DB `CHECK` constraint catching an oversell when the code guard was missing (500 instead of 409).
- Browser walkthrough (Playwright) after the UI: currency fallback, "can't be bought together", coupon effect, phone width, cross-customer order URL.

## Issues found and fixed along the way

| Found by | Issue | Fix |
|---|---|---|
| Automated security review | Oversized cart reached the DB before the 50-line limit | `validateCartShape()` runs before any query |
| Test (idempotency) | A retried create failed with `COUPON_IN_USE`, because its own first attempt held the coupon | Replay check before business rules, and again after a conflict |
| Browser walkthrough | Switching customer kept the old order URL; 404s were retried 3× and looked like endless loading | Reset URL to `/` on switch; never retry 4xx |
| Scaffold | `shadcn create` failed: `git` resolved to the x86_64 slice | Ran the CLI under `arch -arm64` |
| Scaffold | Template's `typecheck` (`tsc --noEmit` on a references-only tsconfig) checked nothing | Changed to `tsc -b` |

## Decisions the AI made that the engineer should review

- **HTTP status split:** state conflicts (`OUT_OF_STOCK`, `COUPON_IN_USE`, `IDEMPOTENCY_CONFLICT`) → 409; broken rules → 422; another customer's order → 404.
- **New endpoint `GET /me`** (not in the agreed list) for the email screen; test-first.
- **Security finding acknowledged, not changed:** identity from `X-Customer-Email` is the accepted limitation in ADR-0008.
- `web` keeps the template's TypeScript 6; the rest of the repo uses TypeScript 7.

## Engineer decisions

No new decisions: built to the plan (ADR-0004, ADR-0006, ADR-0008). Confirmed the test seams the AI proposed. The four AI choices listed above were kept.
