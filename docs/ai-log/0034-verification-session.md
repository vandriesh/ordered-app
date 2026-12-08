# 0034 — Verification session

- **Date:** 2026-12-08
- **Stage (§4):** Review, validate, correct, document
- **Input:** a review of the submission at `e2430da`: tests run, guards removed one at a time, claims checked against the code and the git history

Each finding below: what was detected, how the engineer questioned it (verbatim prompts), and the fix.

## 1. "Engineer decisions" left blank in the build entries

**Detected:** 0001, 0008, 0010–0019 and 0023–0027 said "_to be filled_", while ai-usage.md said that section records the engineer's part.

**Prompts:**
```
I thought it should've been part of grill phase in the beginning
```

**Fix:** each placeholder replaced with what the step records: "no new decisions, built to ADR-…", or the decision made during the step (0014: `cancelled` after a refund; 0015: the missing order list; 0018: the corrected E2E design). The log index now says the main decisions live in the grilling rounds and ADRs. (`9ede5f1`)

## 2. Stock and coupon guards: removing them failed no test

**Detected:** with the conditional `UPDATE` removed from `reserveCoupon` or `reserveStock`, the suite stayed green. The quote's in-memory check refused the second order first, so the SQL guard never ran. DELIVERABLES claimed every important test was mutation-checked.

**Prompts:**
```
so, show me on example how guard is working in test case - how it's removed - and how tests fails/pass beause of that - and what should've happen (I suppose the fail)
```
```
how does the code with guard removed looks like (share a diff please)
```
```
The guard was only to make "more specific" select and specify. If we have something to buy then we make the reservation.
```

**Fix:** a first attempt (a 10-way race) still passed with the stock guard removed, because the race sometimes didn't overlap. It was replaced by tests that hold the row lock: the order's quote sees the item as free, and only the SQL guard can refuse it. Each test failed 5 of 5 runs with its guard removed. The DELIVERABLES claim now names which guards have a failing test and which back up another check. (`a0e7db7`)

## 3. "The 10-minute window is exact"

**Detected:** the API and the worker each use their own clock, so with several servers the edge moves by their clock skew.

**Prompts:**
```
for #3 - what's the pros and cons ( from user/ and app correctness view of point)
```

**Fix:** the engineer chose to reword, not change the code. The claim is now "exact for a given clock". The docs say the status guard already prevents an order being both paid and expired, and name the database's `now()` as the production fix. (`ddddcb0`)

## 4. "Exactly once" with real providers

**Detected:** true for database writes only. Handlers run inside the relay's transaction, so a real email or refund call could repeat after a crash.

**Fix:** architecture.md and DELIVERABLES now say this, and name the production fix: no network call inside the transaction, plus a provider idempotency key. (`ddddcb0`)

## 5. A refund that gives up stayed "Refund in progress" forever

**Detected:** the refund handler had no `onGiveUp`. A dead refund left the order `refund_pending`, and nobody was told.

**Prompts:**
```
we might need to add some notes alert - to let the reviewer know that it's a dev tool/logic ... similar to dev email send logs - WDYT ? worth to mention on READM.md (under pnpm dev)
```

**Fix:** the refund is marked failed, and the order stays `refund_pending` with `refundFailedAt`, because the money may have gone out. The customer sees "Refund delayed", and the refund is listed on the Alerts page. Demo trigger: exactly 3 items. On the engineer's suggestion, a README note under `pnpm dev` and a Dev hint on the order page say the demo failures are dev logic. Checked in the browser. Test-first. (`ddddcb0`)

## 6. ADRs and docs that no longer matched the code

**Detected:**
- ADR-0003: 5 retries instead of 2
- ADR-0006: "no fingerprint check"; 202 instead of 200
- ADR-0001: module ownership, and where event types live
- ADR-0007: file name and how rates are stored
- ADR-0009: raw SQL use and E2E scope
- architecture.md: the exports claim, and a duplicate paragraph
- log 0018: E2E scope

**Prompts:**
```
#8 why we switched to 200 ?
```

**Fix:** 200 kept for a repeat refund, because nothing new starts and an already-refunded order has nothing pending. It had been an AI decision in step 5 that was listed for review and never reviewed. Every ADR and doc line corrected, and an unused `./domain` export removed. (`1579950`)

## 7. API 500s leaked internals

**Detected:** with Postgres down, a 500 included Prisma messages and file paths.

**Fix:** an error handler returns a plain `500 INTERNAL` and logs the detail; 4xx answers are unchanged. Test-first, against a database that can't be reached. (`3264591`)

## AI mistakes found along the way

- The first coupon race (`b686add`) was mutation-checked once and reported as proven. It passed by timing; replaced in `a0e7db7`.
- DELIVERABLES' "each important test was checked by removing its guard" was the AI's summary, and was false for coupon and stock until this session.

## Engineer decisions

| # | Question | Decision |
|---|---|---|
| 1 | Blank "Engineer decisions" | Point to the grilling rounds and ADRs; record only what changed during the step |
| 2 | Is a guard test real? | Accepted only after seeing the guard removed, the diff, and the test failing |
| 3 | 10-minute window across servers | Reword ("exact per clock"); database `now()` named as the production fix |
| 5 | A refund that gives up | Stays `refund_pending`, marked failed, "Refund delayed", listed for staff; not back to `paid` |
| 5 | How a reviewer finds the demo failures | README note and in-app Dev hint (engineer's idea); trigger: exactly 3 items |
| 6 | Repeat refund: 202 or 200 | Keep 200; correct the ADR |
| — | Git history | Don't rewrite it; make the claims match it |
