# AI-assisted development log

For the reviewer (§4, §8.7 of the assessment). Each entry has the prompt as written, what the AI did, and what I (the engineer) decided, changed or rejected. The main decisions were made in the grilling rounds (0002–0007) and recorded as ADRs; the build entries record only what was confirmed, corrected or added during that step.
Tool: Claude Code (Claude Opus 5.5) in the terminal.

| # | Date | Stage (§4) | Entry |
|---|---|---|---|
| 0001 | 2026-12-03 | Analyse requirements, plan | [Requirements analysis and repo structure](0001-requirements-analysis-and-structure.md) |
| 0002 | 2026-12-03 | Analyse, research | [Grilling round 1: core decisions](0002-grilling-round-1.md) |
| 0003 | 2026-12-03 | Plan, research | [Grilling round 2: modules, jobs, state machine, currency](0003-grilling-round-2.md) |
| 0004 | 2026-12-03 | Research | [Side chat: idempotency (Q20 / G-23)](0004-idempotency-side-chat.md) |
| 0005 | 2026-12-03 | Plan, research | [Grilling round 3: counters, scoping, pricing, stack](0005-grilling-round-3.md) |
| 0006 | 2026-12-03 | Plan | [Grilling round 4: loyalty, risk, demo failures, cart rules](0006-grilling-round-4.md) |
| 0007 | 2026-12-03 | Plan | [Grilling round 5: last items](0007-grilling-round-5.md) |
| 0008 | 2026-12-03 | Implement | [Slice 1: infrastructure](0008-slice-1-infrastructure.md) |
| 0009 | 2026-12-03 | Review | [Clarification: negative stock and backorders](0009-backorder-clarification.md) |
| 0010 | 2026-12-03 | Implement, review | [Step 2: order creation (TDD)](0010-step-2-order-creation.md) |
| 0011 | 2026-12-04 | Validate | [What can be verified after step 2](0011-what-can-be-verified.md) |
| 0012 | 2026-12-04 | Plan, implement, review | [Step 3: payment, expiry, outbox (TDD)](0012-step-3-payment-expiry-outbox.md) |
| 0013 | 2026-12-04 | Plan, implement, review | [Step 4: confirmation email (TDD)](0013-step-4-confirmation-email.md) |
| 0014 | 2026-12-04 | Plan, implement, review | [Step 5: refunds (TDD)](0014-step-5-refunds.md) |
| 0015 | 2026-12-04 | Review, plan, implement | [Step 5b: order list (missed in the plan)](0015-step-5b-order-list.md) |
| 0016 | 2026-12-04 | Plan, review | [Revisit the build list after step 5b](0016-revisit-build-list.md) |
| 0017 | 2026-12-04 | Plan, implement, review | [Step 6: counters, loyalty coupon, risk flag (TDD)](0017-step-6-counters-loyalty-risk.md) |
| 0018 | 2026-12-04 | Plan, implement, review | [Step 6b: Playwright E2E (missed in the plan)](0018-step-6b-e2e.md) |
| 0019 | 2026-12-04 | Document, review | [Step 7: architecture, production readiness, AI usage](0019-step-7-docs.md) |
| 0020 | 2026-12-04 | Review, validate, correct | [Council review: fit to the assessment](0020-council-assessment-fit.md) |
| 0021 | 2026-12-04 | Review, correct, document | [Fix what the council left open](0021-fix-council-leftovers.md) |
| 0022 | 2026-12-05 | Implement, review | [Order list and status explanations](0022-order-list-polish.md) |
| 0023 | 2026-12-05 | Implement | [Breadcrumbs and user menu](0023-breadcrumbs-and-user-menu.md) |
| 0024 | 2026-12-05 | Implement, design | [Order page: status cards, warning for a decline](0024-order-page-status-cards.md) |
| 0025 | 2026-12-05 | Implement | [Pages without a card wrapper](0025-no-page-cards.md) |
| 0026 | 2026-12-05 | Implement | [One status card while awaiting payment](0026-one-card-while-awaiting-payment.md) |
| 0027 | 2026-12-05 | Review, implement | [Mailbox: openable emails, order link in emails](0027-mailbox-affordance-and-order-link.md) |
| 0028 | 2026-12-05 | Implement | [Email sending state, dev delivery log, two tries](0028-delivery-log-and-two-tries.md) |
| 0029 | 2026-12-05 | Fix | [Keep the cart in localStorage](0029-cart-in-localstorage.md) |
| 0030 | 2026-12-06 | Implement | [Phone: Products and Cart as tabs](0030-mobile-shop-tabs.md) |
| 0031 | 2026-12-06 | Implement | [Earned coupon as an info notice](0031-earned-coupon-info-alert.md) |
| 0032 | 2026-12-06 | Fix | [Tech-stack gaps from review (§2)](0032-tech-stack-gaps.md) |
| 0033 | 2026-12-07 | Review, implement | [Run it scaled: load balancer, two APIs, two workers](0033-run-it-scaled.md) |
| 0034 | 2026-12-08 | Review, validate, correct | [Verification session](0034-verification-session.md) |
| 0035 | 2026-12-08 | Implement | [Cancel an unpaid order](0035-cancel-unpaid-order.md) |
