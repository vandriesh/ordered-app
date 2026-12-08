# 0023 — Breadcrumbs and user menu

- **Date:** 2026-12-05
- **Stage (§4):** Implement

## Prompt (verbatim)

```
next UI transformations: [screenshot of the header and order page, annotated: "breadcrumbs", "menu", "user dropdown menu"]

1) move to breadcrumbs (for app)
2) create user menu with most of info that now resides next to top nav
```

## What the AI did

- `Breadcrumbs` in the header, built from the URL: Fena shop / My orders / Order (and / Alerts). The last crumb is the current page, not a link. The order card's "← My orders" link is gone, since the breadcrumb replaces it.
- `UserMenu` (Radix dropdown, already a dependency): the trigger shows initials and, from `sm` up, the name. The menu shows name, email, ships to, currency, completed/abandoned counters and "Switch customer". "My orders" and "Alerts" stay as the top menu.
- E2E: "Switch customer" and the "5 completed" check now open the account menu first.

Checks: lint, typecheck. E2E not run: the engineer's `pnpm dev` was running.

## Engineer decisions

The request itself: breadcrumbs, and a user menu holding the account details. The result was accepted as built.
