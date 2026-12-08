# 0019 — Step 7: architecture, production readiness, AI usage summary

- **Date:** 2026-12-04
- **Stage (§4):** Document, review

## Prompt (verbatim)

```
proceed
```

## What the AI did

Read the ADRs, analysis.md, pm-questions.md and the AI log, checked claims against the code (health probe, worker logging, indexes, no CI, no retention), then wrote:

- `docs/architecture.md` (D-3): proposed production diagram, the local build, the event flow, and an implemented / simulated / missing table.
- `docs/production-readiness.md` (D-6): blockers (auth, staff auth, real PSP and email, dead-event operator path, CI), operations, scale, security, open PM questions. All marked as proposals.
- `docs/ai-usage.md` (D-7): how work was split between AI and engineer, the rules the AI worked under, where it was corrected, example prompts.

One claim was corrected while checking: the order-list index is `(customerId, createdAt)`, not `(customerId, createdAt, id)`.

## Noted, not changed (the engineer's ADRs)

- ADR-0003 says a failed handler makes the whole event retry all handlers; the relay records each finished handler in `ProcessedEvent` and skips it on retry.
- ADR-0004: refunded orders end `cancelled`; refunds run as two events.
- ADR-0009: SSE as the production path for live updates.
- ADR index "Expected next ADRs" (stock reservation, coupon eligibility) are decided in analysis.md but have no ADR.

## Engineer decisions

No new decisions: a write-up of what was already decided.
