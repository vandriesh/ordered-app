# ADR-0009: Tech stack and testing approach

- **Status:** Accepted (grilling round 3, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** process
- **Requirements:** §2, R-19, §8.5; G-35..G-38

## Decision

| Area | Choice | Why |
|---|---|---|
| Workspace | pnpm workspaces, packages scoped `@fena/*` | One repo, one install, strict dependency boundaries between modules |
| API | **Fastify + zod** (`fastify-type-provider-zod`), schemas in `@fena/contracts` | Typed routes, built-in pino logging; lighter than NestJS, whose module system overlaps with our package-per-module design |
| Data access | **Prisma for all DB access** (ADR-0002). Raw SQL only where Prisma has no API: the outbox claim (`FOR UPDATE SKIP LOCKED`) and the relay's per-handler savepoints | One readable schema; even the raw SQL goes through the Prisma client |
| Frontend | **Vite + React + React Router + TanStack Query**; UI built with **shadcn/ui on Tailwind**, set up with the current `shadcn` CLI init for Vite | Fast setup; accessible, responsive components (R-19) without custom design work |
| Live status | Poll the order every ~3 s while it's `pending` or `refund_pending` (not once a refund has given up); countdown to `expiresAt` | Simple, works with any number of instances; no websockets |
| Local runtime | `docker compose up` (Postgres), then `pnpm dev` | One command per layer |

### Testing

| Layer | Tool | What |
|---|---|---|
| Unit | Vitest | `orders/domain`: pricing/VAT/rounding, coupon eligibility, currency selection, state transitions |
| Integration | Vitest + **Testcontainers Postgres**, through **Prisma** (real migrations) | Pay vs. expire race; two workers claiming the outbox at once; email retry → dead-letter; concurrent orders for the last item; idempotent create/pay; cross-customer 404; counters applied once |
| E2E | Playwright | 5 tests through the whole stack: happy path (order → pay → confirmation email), simulated failures (declined payment, email retry, dead email), loyalty coupon, expiry, refund |

The integration tests carry the most weight: the concurrency and failure guarantees are what §5 asks about, and mocks can't prove them.
