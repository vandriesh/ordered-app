# ADR-0002: PostgreSQL with Prisma

- **Status:** Accepted (grilling round 1, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** data
- **Requirements:** R-20, R-23, R-24; G-02, G-15, G-21

## Context

The Orders module needs:
- atomic multi-row writes: order + lines + stock reservation + coupon reservation in one transaction
- safe concurrency, so two customers can't both buy the last item (G-15) and a payment can't race the expiry (G-21)
- a durable place for background work (outbox, jobs) that several worker copies can share (R-20, R-24)

The engineer also wants the data layer to read as plainly as possible to a reviewer.

## Decision

- **PostgreSQL 17** (run locally in Docker) is the only datastore.
- **Prisma** is the ORM: `schema.prisma` is the single readable description of the data model, migrations are generated, and queries are typed.
- Concurrency-critical writes use **conditional updates** that Prisma supports natively, e.g. `updateMany({ where: { id, paymentStatus: 'pending' }, data: … })`, and they check the affected-row count.
- Where Prisma can't express what we need (`FOR UPDATE SKIP LOCKED` to claim outbox/jobs), we use **`$queryRaw`**, kept in one small module in `packages/db`.
- Money is stored as integer minor units (`Int`), never floats.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **Postgres + Prisma** (chosen) | Most readable schema; typed client; migrations | Some locking patterns need raw SQL; its own query engine/adapter layer |
| Postgres + Drizzle / Kysely | Closer to SQL, `SKIP LOCKED` built in | Less readable for non-SQL reviewers |
| Postgres + raw `pg` | Full control | More code, no schema file |
| MongoDB | Flexible documents | Multi-document transactions and locking are weaker fits for stock/coupon races |
| SQLite | Zero setup | Single writer, no `SKIP LOCKED`; doesn't model multiple instances honestly |

## Consequences

- One `docker compose up` gives the whole data layer.
- Raw SQL is limited to job claiming. It's documented in one place and covered by integration tests against a real Postgres.
- Module table ownership (ADR-0001) is kept by convention: one Prisma schema file per module (multi-file schema), with no relations that cross modules.
