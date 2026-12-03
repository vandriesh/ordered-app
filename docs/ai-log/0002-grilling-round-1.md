# 0002 — Grilling round 1: core decisions

- **Date:** 2026-12-03
- **Stage (§4):** Analyse requirements, research technical solutions
- **Method:** the AI asks numbered design questions, each with a recommended answer; the engineer decides.

## Side question (separate thread), verbatim

```
q1: by workload split - how exactly would this work? cause if we go microservices we will end with service register and event driven architecture + each service with its own DB - it might sound "complex" and if it is - we might go with option B proposed by you - I just need to know that we can pivot later to microservices if such decision arise
```

AI answer, in short: two processes (API, worker) share Postgres and hand work over through DB rows (outbox, `SKIP LOCKED`). Whether a later split is cheap depends on module boundaries, not on how many processes run. It proposed 4 rules (modules own their tables, communicate through events, contracts in a shared package, idempotent handlers) and a pivot order (notifications → payments → orders). It named the real cost of splitting: the order/stock/coupon transaction becomes a saga.

## Prompt (verbatim)

```
q1: [Thread: Workload Split and Microservices Pivot]
q2: postgress + prismic ORM to make it "as human as possible" (if possible)
q3: no data , generate our data with edge cases
q4: separate + separate attempts table
q5: agree with suggestion: reserver until it's expired
q6: 1 coupon per order
```

## Engineer decisions

| Q | Decision |
|---|---|
| Q1 | Option B (workload split), built as a modular monolith with the 4 extraction rules → ADR-0001 Accepted |
| Q2 | PostgreSQL + Prisma, chosen for a readable schema → ADR-0002 |
| Q3 | Generate our own seed that covers the edge cases |
| Q4 | Separate `orderStatus` / `paymentStatus` + `payment_attempts` table |
| Q5 | Reserve stock at order creation; release it on expiry |
| Q6 | One coupon per order (other coupon rules still open) |

## Notable AI pushback

- It noted that Prisma can't express `FOR UPDATE SKIP LOCKED`, so job claiming will use `$queryRaw`, kept in one module.
