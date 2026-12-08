# 0013 — Step 4: confirmation email (TDD)

- **Date:** 2026-12-04
- **Stage (§4):** Plan, implement, review, validate

## Prompts (verbatim)

```
proceed to next step
```

The AI proposed four seams (pure renderer; worker integration through `payOrder` + `runRelayOnce`; `GET /orders/:id/emails`; UI by hand) and three defaults (`onGiveUp` hook so a dead email shows as failed; Mailbox on the order page; no replay tool yet).

```
confirm
```

## How the AI worked

- Red → green per behaviour: 2 render cycles, 5 worker cycles, 1 API cycle (+ scoping).
- Reported which tests passed immediately and why: no-coupon/EUR rendering (branch written a cycle early), R-13 and "declined → no email" (true by design), exactly-once (guarded by `SKIP LOCKED` and the unique `dedupeKey`). Mutation checks: discount line condition, enqueue outside the `succeed` branch, unscoped emails route.
- One mutation attempt produced a syntax error and proved nothing; the AI said so, restored the code exactly and used a simpler mutation.
- Browser walkthrough against `pnpm dev`: even quantity → sent on try 1; odd → "Sent on try 2" ~4 s after payment; `bounce@` → "Not delivered", gave up after 5 tries in 28 s, order still Paid; phone width.

## Issues found and fixed along the way

| Found by | Issue | Fix |
|---|---|---|
| Automated security review (after commit) | `GET /orders/:id/emails` returned `lastError`, which can hold internal error text (e.g. a DB error) | API drops `lastError` and returns a fixed `failureReason`; the raw error stays in the operator-only outbox and Email row. Test-first. |

## Decisions the AI made that the engineer should review

- **Self-contained event:** `payment.succeeded` carries the customer's name/email, lines and totals, so `notifications` never reads `orders.*` or `catalog.*`.
- **No `pending` email row:** an email row appears only when delivered or given up on; until then the UI says "sending…". Retry count before success isn't visible (it is in `infra.OutboxEvent.attempts`).
- **`onGiveUp` hook:** the relay calls it in the same transaction that marks the event dead. If the hook itself throws, the event stays pending and is retried (not yet tested).
- **Email body lists line net amounts** (before discount and VAT), then subtotal, discount, VAT and total, matching the order page.
- **Refund email** deferred to step 5 (G-27).

## Engineer decisions

Confirmed the AI's seams and its three defaults: an `onGiveUp` hook, the Mailbox on the order page, no replay tool yet. Everything else was built to ADR-0003.
