# 0032 — Tech-stack gaps from review (§2)

- **Date:** 2026-12-06
- **Stage (§4):** Fix

## Prompt (verbatim)

```
Fix the small tech-stack gaps (assessment §2) found in review. Keep each fix minimal; one commit per item.

1. TypeScript versions. Root pins typescript 7.0.2, packages/web pins ~6.0.2.
   - First find out why web is on 6 (vite/plugin-react, typescript-eslint or `tsc -b` compatibility with TS 7?).
   - If web runs on 7.0.2 (`pnpm --filter @fena/web typecheck`, `lint` and `build` all pass): align it to 7.0.2.
   - If not: keep 6 and add a one-line reason to ADR-0009 (adr/process/0009-tech-stack-and-testing.md).
   - Show me what you found before changing anything.

2. No build step on the backend. orders-api and worker `start` scripts run through tsx.
   - Don't add a build pipeline. Add a bullet to docs/production-readiness.md: compile TS to JS (or bundle), build container images per deployable (web static, orders-api, worker), run `prisma migrate deploy` as a release step.

3. Lint covers only packages/web.
   - Propose two options and ask me to choose: (a) a shared root ESLint + Prettier config that also covers the backend packages, with a `pnpm lint` script; or (b) no change in code, and list it under known limitations in the README.
   - If I pick (a), fix or explicitly disable any new lint errors. Don't change behaviour.

4. Mixed version pinning. Backend pins exact versions; web uses ^ ranges.
   - Pin web's dependencies and devDependencies to the exact versions in pnpm-lock.yaml. The lockfile must not change resolved versions (check `git diff pnpm-lock.yaml` shows only specifier changes).

5. Move `shadcn` (CLI) from dependencies to devDependencies in packages/web/package.json.

After all items: run `pnpm install`, `pnpm typecheck`, `pnpm test`, and `pnpm --filter @fena/web build`, and report the results. Don't push.
```

## Engineer decisions

- Item 3: option (a), a root ESLint config only. Prettier stays web-only, so the backend files aren't reformatted.
- Item 1: _open._ Asked "can't we upgrade typescript-eslint to be on TS 7.0?"

## What the AI did

- **Item 1 (findings):** `web` came from the shadcn/Vite template with TS 6. Typecheck and build pass on TS 7.0.2. Lint can't run on it: `typescript@7.0.2` (the native compiler) exports only `version` from JS and has no compiler API. `typescript-eslint` 8.74.0, the latest version (canary is the same), needs the peer `typescript <6.1.0`, and supports TS 7 only through TS 7.1 prereleases.
- **Item 2:** added a "Build and release" bullet to `docs/production-readiness.md`.
- **Item 3:** made a dry run first: the backend had only 2 lint problems, both unused `_` placeholders. Prettier would have reformatted 53+ files, because the backend uses semicolons. Added `@fena/eslint-config` (js + typescript-eslint recommended, Node globals, `^_` allowed as unused). The config package has its own `typescript@6.0.3`, so typescript-eslint works while the root stays on TS 7. Added a root `eslint.config.mjs` and `pnpm lint`. ESLint 10 uses the nearest config for each file, so `web` keeps its React config and the root command lints all packages.
- **Item 4:** pinned every `^`/`~` range in `web` to the version in the lockfile. The lockfile diff is specifier-only.
- **Item 5:** moved `shadcn` to devDependencies. `index.css` imports `shadcn/tailwind.css`, but Vite resolves it at build time.
- **Checks:** `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm test` (149 tests) and the web build all pass.
