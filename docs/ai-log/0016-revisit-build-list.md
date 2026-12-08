# 0016 — Revisit the build list after step 5b

- **Date:** 2026-12-04
- **Stage (§4):** Plan, review

## Prompt (verbatim)

```
revisit our building list
 what's next?
```

## What the AI did

Compared the Q29/Q30 build order and the step 5b thread with the requirements (R-xx), deliverables (D-x) and ADRs. Found what is left: step 6 (counters, loyalty coupon, risk flag, coupon used on payment; ADR-0010) and step 7 (docs). Found one more item missing from the plan: the single Playwright E2E test that ADR-0009 lists (happy path → confirmation email in the Mailbox). Also listed what the engineer still owns: `pnpm db:reset` before step 6, ADR-0004/0009 updates, and the "Engineer decisions" sections.

## Engineer decisions

Agreed the remaining order: step 6, then the E2E test the AI found missing ([0018](0018-step-6b-e2e.md)), then docs.
