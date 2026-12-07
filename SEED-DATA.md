# Seed data

Demo data for trying the app by hand. Every customer, product and past order below is loaded by `pnpm db:seed`. Each one is there to show one business rule.

## Customers

| Customer (email) | Country / currency | Shows |
|---|---|---|
| alice@example.com | GB / GBP | Happy path; whole-order, furniture and expired coupons |
| brendan@example.com | IE / EUR | 23% VAT; electronics-only coupon |
| charlotte@example.com | GB / EUR | VAT follows country, price follows currency |
| dana@example.com | IE / EUR | 4 completed orders → next payment earns a loyalty coupon |
| eoin@example.com | GB / GBP | 1 completed, 2 abandoned → one more expiry raises a risk flag |
| bounce@example.com | GB / GBP | Confirmation emails always fail → dead-letter |

## Past orders (R-18)

Alice has a refundable order (1 day old), one past the 14-day window (20 days) and a refund from last year; Dana has orders 1, 13, 15 days and 11 months old; Eoin has one paid and two expired orders. They match the counters above and are re-dated on every `pnpm db:seed`. See [seed-history.ts](packages/worker/src/seed-history.ts).

## Products

Products include a last-item chair, a backorderable bookshelf, a sold-out keyboard, a GBP-only lamp and an EUR-only throw. See [seed-data.ts](packages/db/src/seed-data.ts).

## Seeding

| Command | What it does |
|---|---|
| `pnpm db:seed` | Loads the demo customers, products and past orders. Past orders are dated relative to now. Meant for a fresh database: re-running it resets stock and counters to the values above. |
| `pnpm db:reset` | Drops everything, re-applies migrations and re-seeds. Use it for a clean start. |

Tests don't use this database. Integration tests reset a throwaway Postgres to the seed customers and products before each test, and the E2E run seeds its own the same way. Neither loads the past orders.
