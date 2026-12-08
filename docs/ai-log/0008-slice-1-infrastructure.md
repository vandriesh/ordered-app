# 0008 — Slice 1: infrastructure

- **Date:** 2026-12-03
- **Stage (§4):** Implement functionality

## Prompt (verbatim)

```
yes, we are in agreement.
each step create a separate commit
and start with infra (step1)
```

## What the AI did

One commit per step: workspace tooling → docker-compose Postgres → Prisma schema + migration → seed → docs.

## Notable AI choices (for review)

- **Pinned Prisma 7.10.1**, because npm's `latest` tag for `prisma` pointed to an 8.0 release candidate.
- Prisma 7 specifics: `prisma.config.ts` holds the DB URL, the client uses the `@prisma/adapter-pg` driver adapter, and `migrate dev` no longer runs `generate`, so `postinstall` does it.
- **One Postgres schema per module** (`@@schema`), so module ownership (ADR-0001) is visible in the database, not only in code.
- Business rules Prisma can't express were added as SQL `CHECK` constraints in the migration and verified by trying to break them (no price, negative stock without backorder).

## Engineer decisions

No new decisions: built to the plan from the grilling rounds (build order Q29/Q30, [ADR-0001](../../adr/architecture/0001-monorepo-and-deployable-units.md)). Asked for one commit per step. The AI's choices above (Prisma 7.10.1, one schema per module, `CHECK` constraints) were kept.
