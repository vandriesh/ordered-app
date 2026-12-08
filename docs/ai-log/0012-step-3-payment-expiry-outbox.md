# 0012 — Step 3: payment, expiry and outbox (TDD)

- **Date:** 2026-12-04
- **Stage (§4):** Plan, implement, review, validate

## Prompts (verbatim)

```
pnpm dev
```

(Interrupted before the servers started.)

```
/tdd let's proceed to next step
```

The AI read the plan (analysis.md Q29/Q30: infra → create order → **pay/expiry/outbox** → email → refund → counters → docs), ADR-0003 and ADR-0004, and proposed four seams (domain transitions; HTTP API; worker functions on real Postgres; UI by hand) with behaviours per seam, plus three defaults (injected clock, release stock for backorderable products too, 5 attempts with 2 s exponential backoff + jitter).

```
confirm
```

## How the AI worked

- Red → green per behaviour: 7 domain cycles, 8 API cycles, 8 worker cycles, 1 API cycle for the UI.
- **Tests that passed immediately were reported, then mutation-checked** (guard removed → test fails → guard restored): cross-customer pay (scoping), concurrent sweeps (`paymentStatus='pending'` guard), pay-vs-expiry race (conditional UPDATE in pay), dead-letter limit (`>=` → `>`), concurrent relays (`FOR UPDATE SKIP LOCKED`).
- The first "two payments racing" test passed by timing alone (the requests ran one after another). It was changed to race ten orders, which made it fail reliably before the guard existed.
- Browser walkthrough (Playwright) against `pnpm dev`: declined payment → retry message; pay → confirmed, buttons hidden; window closed → "will be cancelled shortly", no Pay button; worker sweep → expired, desk stock 9 → 10 within 4 s; phone width. To skip the 10-minute wait, the AI backdated `expiresAt` on its own test order in the local DB.

## Issues found and fixed along the way

| Found by | Issue | Fix |
|---|---|---|
| Test (idempotency race) | Same attempt id sent twice at once → 500 (primary-key clash) | Replay check after a failed insert, like order creation |
| Test (pay race) | Two payments at once both returned 201 | Conditional `UPDATE … WHERE paymentStatus='pending' AND expiresAt > now`; 0 rows → roll back the attempt and report the real state |
| Runtime | Prisma `updateManyAndReturn` can't select relations | Lines loaded in a second query in the same transaction |
| Tooling | `prisma migrate reset` refuses to run for an AI agent without the user's consent | Not needed: re-ran the idempotent seed instead |

## Decisions the AI made that the engineer should review

- **Pay and expire are complementary at the boundary:** pay needs `now < expiresAt`, expire needs `now ≥ expiresAt` (ADR-0004 says `expiresAt < now()` for expiry, which leaves a 1 ms instant where neither applies).
- **Attempts on a non-payable order are rejected (409) and not recorded.** ADR-0004 says an attempt "always inserts a row"; read here as "fail and succeed both insert".
- **A failed payment is `201` with `attempt.outcome = "failed"`**, not an HTTP error: the attempt was recorded successfully.
- **Deferred by TDD, no test needs them yet:** `payment.succeeded` event (first consumer: email, step 4) and marking the coupon *used* on payment (first observable effect: refund revokes it, step 5). Until then a paid order's coupon stays *reserved*, which already blocks reuse and is never released, because paid orders don't expire.
- **Relay runs handlers in per-handler savepoints** with `ProcessedEvent` rows, so on retry only the failed handler runs again. `lastError` names the handler.
- **Test setup moved:** the Testcontainers global setup now lives in `@fena/db` (`test-global-setup`) and is shared by `orders-api` and `worker`.
- New `GET /orders/:id` field `availableActions` (R-18), computed from the same domain function.

## Engineer decisions

Confirmed the AI's seams and its three defaults: injected clock, release stock for backorderable products too, and 5 attempts with exponential backoff. Everything else was built to ADR-0003 and ADR-0004.
