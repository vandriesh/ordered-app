# @fena/db

**Library.** Prisma 7 client (node-postgres adapter), migrations, seed. Shared by every module.

- `prisma/schema/*.prisma`: one file **and one Postgres schema** per module (`catalog`, `orders`, `payments`, `notifications`, `infra`). No relations across modules.
- `prisma/migrations/`: the init migration adds the CHECK constraints Prisma can't express (at least one price, no negative stock without backorder, qty 1–99, coupon 1–100%).
- `src/seed-data.ts`: demo fixtures, also used by tests. `prisma/seed.ts` upserts them.
- Generated client: `src/generated/` (git-ignored, created on `pnpm install`).

See [ADR-0002](../../adr/data/0002-postgresql-with-prisma.md).
