# 0005 — Grilling round 3: counters, scoping, pricing, stack

- **Date:** 2026-12-03
- **Stage (§4):** Plan, research technical solutions

## Prompt (verbatim)

```
q16 - go for "@fena/*"
q17: rule to count towards a coupon and fraud alert prevails
q18: it's a problem - the scope for now is to filter by email to see only user's orders and do not mix it - how auth works - is out of scope
q19: each line rounded
q20: [Thread: Clarify Q20 G23 Use Case]q21:  for the sake of demo, each odd order cam trigger retry, or odd number of items can trigger retry situation - just for sake of demo
q22: fastify+zod - agree
q23: agree + use latest mothod to create shadcn project (tailwind)
q24: agree (make sure prisma is used to "talk" to postgres
```

## Engineer decisions

| Q | Decision | Record |
|---|---|---|
| Q16 | Scope `@fena/*` (rejected the AI's `@ordered`) | ADR-0001, all packages |
| Q17 | Counters feed a loyalty coupon and a fraud alert. Counters must be exact, so a refund now decrements `completedOrdersCount` | ADR-0010 (Proposed) |
| Q18 | Scope by email; no mixing between customers; auth out of scope | ADR-0008 |
| Q19 | Per-line rounding | ADR-0007 |
| Q20 | Client-generated IDs (side chat, see 0004) | ADR-0006 |
| Q21 | Deterministic demo failures (odd order / odd item count) instead of a random rate (engineer's change) | ADR-0003 |
| Q22 | Fastify + zod | ADR-0009 |
| Q23 | + shadcn/ui on Tailwind with the current CLI (engineer's addition) | ADR-0009 |
| Q24 | Testing approach; all DB access through Prisma | ADR-0009 |

## Notable AI pushback

- It pointed out that "counters feed rules" conflicts with the round-2 answer "refund doesn't change the counter" (buy 5, refund 5, still loyal). The engineer's choice resolves it.
- It noted that email scoping is not security: an email is not a secret. Recorded as a known limitation.
