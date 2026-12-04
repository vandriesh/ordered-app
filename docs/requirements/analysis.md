# Requirements analysis — Orders module

Open business questions: [pm-questions.md](pm-questions.md).

Source: *Fena — Full-Stack Engineering Assessment* (PDF). Section numbers (§) refer to it.
Every requirement has an ID (`R-xx`) and every open question has an ID (`G-xx`) so ADRs, code and tests can point to them.

## 1. Requirements

### Functional

| ID | § | Requirement |
|---|---|---|
| R-01 | 7.1 | Customer can browse products. |
| R-02 | 7.1 | Customer can create an order with one or more products, each with a quantity. |
| R-03 | 7.1 | Customer must give an email when creating an order. |
| R-04 | 7.1 | If no customer has that email, the order is rejected. |
| R-05 | 7.1 | Customer can apply an *eligible* discount coupon. |
| R-06 | 7.1 | Orders only for GB and IE. |
| R-07 | 7.1 | All products use the standard VAT rate of the delivery country. |
| R-08 | 7.1 | Customer can review order details: products, quantities, discounts, taxes, total payable. |
| R-09 | 7.2 | Customer can simulate a successful or failed payment attempt. |
| R-10 | 7.2 | An order still unpaid 10 minutes after creation gets payment status `expired`. |
| R-11 | 7.2 | Expiry must not depend on customer activity or an open browser. |
| R-12 | 7.3 | After successful payment, customer gets a confirmation email with the order details. |
| R-13 | 7.3 | Email must not delay payment completion. |
| R-14 | 7.3 | Email failure must not change payment or order status. |
| R-15 | 7.3 | Temporary email failures must not lose notifications. |
| R-16 | 7.4 | Customer can request a **full** refund for a paid order (partial refunds out of scope). |
| R-17 | 7.4 | Refund processing is simulated locally. |
| R-18 | 7.5 | List orders; view one order; see order and payment status; perform the actions available in the current state. |
| R-19 | 3 | UI works across devices and screen sizes (responsive). Visual design is not a priority. |

### Non-functional / architecture (§5)

| ID | Requirement |
|---|---|
| R-20 | May run as multiple instances. |
| R-21 | Different parts have different workloads. |
| R-22 | Some operations run independently of API requests. |
| R-23 | Many customers act at the same time (concurrency). |
| R-24 | Restarts and temporary component failures happen. |
| R-25 | Workload may grow. |
| R-26 | Runs locally; queues/schedulers/workers may be real or simulated, but simulated ones must show their intended behaviour. |

### Deliverables (§8)

| ID | Deliverable | Where it will live |
|---|---|---|
| D-1 | GitHub repo | this monorepo |
| D-2 | Setup instructions | `README.md` |
| D-3 | High-level production architecture diagram + what is implemented / simulated / missing | `docs/architecture.md` |
| D-4 | Decisions, reasons, business assumptions, known limitations | `adr/` + this file |
| D-5 | Automated tests for the most important scenarios | per package |
| D-6 | Production readiness notes | `docs/production-readiness.md` |
| D-7 | AI usage summary + example prompts | `docs/ai-usage.md` + `docs/ai-log/` |

## 2. Rules implied by the existing data (§6)

The PDF says the data structures "reflect some of the existing business rules". What they imply:

- `Customer.deliveryCountry` (GB/IE) → the order ships to the customer's country; it decides the VAT rate.
- `Customer.orderCurrency` (GBP/EUR) → the order is priced in the customer's currency, not chosen per order.
- `Product.priceList.gbpMinor` / `eurMinor` are **optional** → a product may not be sold in a given currency.
- Prices are in **minor units** and **exclude VAT** → integer money math; VAT is added on top.
- `Product.inStock` + `allowSellingWhenOutOfStock` → stock limits ordering, unless the flag allows backorders.
- `DiscountCoupon.expired` → expired coupons are not eligible.
- `DiscountCoupon.category` (`furniture` / `electronics` / `null`) vs `Product.category` → a category coupon discounts only matching lines; `null` probably means "whole order".
- Coupons belong to a customer → a customer can only use their own coupons.
- `completedOrdersCount` / `abandonedOrdersCount` → the orders module should update these counters (paid → completed? expired → abandoned?).

## 3. Decided

| Gap | Decision | Where recorded |
|---|---|---|
| ADR-0001 | Workload split (API + worker, one DB), built as a modular monolith that can be split later | ADR-0001 |
| G-01 | No data from Fena; we generate our own seed that covers the edge cases | this file |
| G-02 | PostgreSQL + Prisma | ADR-0002 |
| G-10 | One coupon per order | this file |
| G-14 | Reserve stock when the order is created; release it on expiry | this file |
| G-19 | Separate `orderStatus` and `paymentStatus` fields, plus a separate `payment_attempts` table | ADR-0004 |
| Q7 | Modules are packages directly under `packages/` (`@fena/orders`, …); no `modules/` level | ADR-0001 |
| G-33 | Our own outbox table, written in the same Prisma transaction; workers claim rows with `SKIP LOCKED`; retries with backoff; dead-letter | ADR-0003 |
| G-34 | Expiry is a periodic sweep (~15 s), not one delayed job per order | ADR-0003 |
| G-20..G-22 | `expiresAt` stored; a payment succeeds only if `paymentStatus='pending' AND expiresAt > now()`; failed attempts don't change the order, and the customer can retry until it expires | ADR-0004 |
| G-11, G-12 | A category coupon with no matching line is rejected. Coupons are single-use: reserved at creation, used up on payment, released on expiry, not given back on a refund | this file |
| G-28 | Refund runs asynchronously through the outbox (`refund_pending → refunded`) with a simulated, deterministic provider failure (ADR-0003); stock goes back to inventory; refund email sent | ADR-0004 |
| G-03, G-07 | No currency conversion. Order currency = the customer's preferred currency if every line has a price in it, else a currency all lines share (with a notice), else reject. The order stores its currency. VAT follows `deliveryCountry`. Every product has at least one price. | ADR-0005 |
| G-23 | Client-generated UUIDs for orders and payment attempts; refund idempotent by target state. Stripe-style keys recorded as the production path. | ADR-0006 |
| Q25 | Loyalty: every 5th completed order → 10% coupon (no category); revoked if unused after a refund drops below the threshold | ADR-0010 |
| Q26 | Risk: abandon ratio ≥ 50% with ≥ 4 orders → flag + alert, no blocking | ADR-0010 |
| Q27 | Demo failures: odd total quantity → 1st email/refund attempt fails; `bounce@…` customer → email dead-letters after 5 attempts; demo backoff 2 s, 4 s, 8 s… | ADR-0003 |
| Q28 | Qty 1–99; duplicate products merged on the client and rejected on the server; ≤ 50 lines; coupon entered before checkout, and the customer sees its effect in a price preview | ADR-0011 |
| Q29, Q30 | `git init` now; build in vertical slices (infra → create order → pay/expiry/outbox → email → refund → counters → docs), test-first for slices 2–6 | ai-log 0006 |
| R-18 (step 5b) | The order list was missed in the Q29/Q30 plan (it was in R-18, G-18 and §5 item 5). Added as step 5b, before counters: "My orders" page (all statuses, newest first, 20 per page, keyset on `createdAt, id`), tabs This week (Mon–Sun) / month / year / All in the browser's timezone, Pay now on the list, refunds under "Problem with this order?" on the order page, `refundableUntil` on every order, seeded history that matches the counters. Updates by polling every 3 s while something can change; **production path: SSE fed by Postgres `LISTEN/NOTIFY`** (not built). | ai-log 0015 |
| Q31 | The price preview is not binding; `POST /orders` recalculates and reports any change | ADR-0011 |
| G-31, G-32 (step 6) | Built as ADR-0010 with these defaults, confirmed in ai-log 0017: loyalty codes `LOYALTY5`, `LOYALTY10`, …; revoking also covers a coupon reserved by an unpaid order (that order keeps its discount); the risk flag is never cleared automatically; `loyalty.coupon_issued` / `customer.risk_flagged` are published with no consumer yet; thresholds from env. Added during the build (to review): reaching a threshold again restores a revoked, unused coupon; `GET /me` lists usable loyalty coupons (seed coupons stay entered by code); `/alerts` exists only with `DEMO_STAFF_VIEWS=on`. | ai-log 0017 |
| G-29 | Refunds allowed within **14 days** of payment (configurable) | ADR-0004 |
| G-16 (follow-up) | No cap on backorders; asked the PM | pm-questions.md PM-1 |
| Q16 | Package scope `@fena/*` | ADR-0001 |
| G-31, G-32 | Counters feed two rules: a loyalty coupon and a fraud/risk alert. Counters must be exact: paid +1 completed, refund −1 completed, expired +1 abandoned, each event applied once (`processed_events`). Overrides the Q12 "counter unchanged on refund". | ADR-0010 |
| G-13, G-17, G-18 | Every order/coupon/action endpoint is scoped to the customer's email; another customer's order returns 404. How auth works is out of scope. | ADR-0008 |
| G-04..G-06, G-09 | VAT rates from config (GB 20%, IE 23%); per line: discount on net, then VAT, each rounded half-up in minor units; totals are sums of lines; lines snapshot price/VAT/discount | ADR-0007 |
| G-26 | Failures simulated deterministically for the demo (e.g. odd item count → first email attempt fails, then the retry succeeds); switchable by config (`SIMULATE_FAILURES`). Triggers listed in ADR-0003. | ADR-0003 |
| G-35, G-37 | Vite + React Router + TanStack Query + shadcn/ui (Tailwind) created with the current shadcn CLI; poll every ~3 s while pending; countdown to `expiresAt` | ADR-0009 |
| G-36 | Vitest; domain unit tests; integration on real Postgres (Testcontainers) **through Prisma**; one Playwright E2E. Fastify + zod for the API. | ADR-0009 |

## 4. Gaps — original list with suggested defaults

Kept for traceability. **All were settled in grilling rounds 1–4**; the decision is in §3 above (it can differ from the default shown here).

### Data & inputs

| ID | Gap | Suggested default |
|---|---|---|
| G-01 | **The PDF mentions initial customer/product data, but none is attached.** | Ask Fena for it; meanwhile write our own seed that covers every edge case (missing price, out-of-stock with/without backorder, expired coupon, null-category product, GB+EUR mismatch). |
| G-02 | Database engine. | PostgreSQL (transactions, row locks, `SKIP LOCKED` for job queues). |
| G-03 | Can `deliveryCountry` and `orderCurrency` disagree (GB customer paying EUR)? | Allowed; VAT follows country, prices follow currency. |

### Pricing

| ID | Gap | Suggested default |
|---|---|---|
| G-04 | VAT rates. | GB 20%, IE 23%, stored as config with an effective date, not hard-coded. |
| G-05 | Order of operations: discount before VAT? | Discount on net (ex-VAT) amount, then VAT on the discounted net. |
| G-06 | Rounding: per line or per order, which mode? | Per line, half-up, integer minor units. |
| G-07 | Product has no price in the customer's currency. | Hide it from that customer's catalogue and reject it at order creation. |
| G-08 | Shipping cost? | None (not mentioned). |
| G-09 | Price snapshot: if a product price changes after the order is created? | Copy unit price, VAT rate and discount onto order lines at creation. |

### Coupons

| ID | Gap | Suggested default |
|---|---|---|
| G-10 | How many coupons per order? | One. |
| G-11 | Category coupon on an order with no matching products. | Reject as not eligible. |
| G-12 | Is a coupon single-use? When is it consumed: at creation or at payment? What if the order expires or is refunded? | Single-use; reserved at creation, consumed on payment, released on expiry/failed. On refund: not returned (to decide). |
| G-13 | Who sees eligible coupons? The customer has no login. | Order form lists the customer's coupons after email lookup — but this leaks data (see G-17). |

### Stock

| ID | Gap | Suggested default |
|---|---|---|
| G-14 | When is stock reduced: at creation (reserve) or at payment? | Reserve at creation with a row lock; release on expiry; keep on payment; return on refund. |
| G-15 | Concurrency: two customers buy the last item. | Atomic conditional update (`inStock >= qty`) in the same transaction as the order insert. |
| G-16 | With `allowSellingWhenOutOfStock`, can `inStock` go negative? | Yes; negative = backorder count. |

### Identity & access

| ID | Gap | Suggested default |
|---|---|---|
| G-17 | No authentication (out of scope), yet the email identifies the customer. Anyone who knows an email can create orders and see orders/coupons. | Accept for the assessment; document as a known limitation and a production blocker. |
| G-18 | Order list: all orders (back-office view) or only the current customer's? | List filtered by email; no admin view. |

### Payments & lifecycle

| ID | Gap | Suggested default |
|---|---|---|
| G-19 | Statuses. The PDF names "payment status" and "order status" separately but defines neither. | Order: `pending_payment → paid → refund_pending → refunded`, `pending_payment → expired`. Payment attempts stored separately as `succeeded` / `failed`. |
| G-20 | After a failed payment, can the customer retry? | Yes, until the order expires. |
| G-21 | Race: payment succeeds at 9:59.999 while the expiry job runs. | Both use a conditional state transition (`WHERE status = 'pending_payment'`); first writer wins; the loser gets a clear error. |
| G-22 | Is "10 minutes" exact, or "within a short time after 10 minutes"? | Expires within ~seconds after 10 min; API also treats an overdue order as expired on read, so no one can pay a late order. |
| G-23 | Idempotency: double-click on "Pay" or "Create order". | Idempotency key on create and pay. |
| G-24 | Can a customer cancel an unpaid order? | Not required; skip. |

### Email

| ID | Gap | Suggested default |
|---|---|---|
| G-25 | How to avoid losing emails. | Transactional outbox: write the email job in the same transaction as the payment; worker sends with retries + exponential backoff; dead-letter after N tries. |
| G-26 | How to simulate email and failures. | Write emails to a table/folder (or Mailpit container) and fail randomly with a configurable rate to show retries. |
| G-27 | Emails for other events (failed payment, expiry, refund)? | Only confirmation is required; refund email is a cheap extra. |

### Refunds

| ID | Gap | Suggested default |
|---|---|---|
| G-28 | Is a refund instant or async? Can it fail? | Async via worker (`refund_pending → refunded`), with a simulated failure to show retry. |
| G-29 | Refund time limit? | None. |
| G-30 | Effects of a refund on stock, coupon and `completedOrdersCount`. | Restock; coupon not returned; decrement `completedOrdersCount` (to decide). |

### Counters

| ID | Gap | Suggested default |
|---|---|---|
| G-31 | What makes an order "completed" or "abandoned"? | Paid → completed; expired → abandoned. Failed attempts alone don't count. |
| G-32 | Do these counters drive any rule (e.g. loyalty, fraud)? | Unknown; only update them. |

### Infrastructure

| ID | Gap | Suggested default |
|---|---|---|
| G-33 | Job mechanism: Postgres-backed queue (pg-boss / graphile-worker) vs Redis + BullMQ vs a real broker. | Postgres-backed: one fewer component, jobs share the transaction with business writes (outbox for free). Redis/RabbitMQ named as the production scale-up path. |
| G-34 | Expiry: one delayed job per order vs a periodic sweep. | Periodic sweep every ~15 s (`UPDATE ... WHERE status='pending_payment' AND created_at < now()-10min`). Simple, self-healing after restarts. |
| G-35 | Real-time status in the UI. | Polling the order endpoint; no websockets. |

### Process

| ID | Gap | Suggested default |
|---|---|---|
| G-36 | Test strategy. | Unit tests in `domain` (pricing, coupons, state machine); integration tests for API + worker against a real Postgres (Testcontainers); one E2E happy path. |
| G-37 | Frontend stack details (Vite, routing, data fetching, UI kit). | Vite + React Router + TanStack Query, plain CSS. |
| G-38 | API style. | REST + JSON, schemas shared from `contracts` (zod). |

## 5. Proposed scope for the POC (first slice)

Smallest slice that proves the architecture end-to-end:

1. Seed customers/products (G-01).
2. `POST /orders` with pricing, VAT and one coupon (R-02..R-08).
3. `POST /orders/:id/payments` with `succeed` / `fail` (R-09).
4. Worker: expiry sweep (R-10, R-11) and email outbox with retries (R-12..R-15).
5. React: catalogue → cart → order summary → pay → order list/detail.

Refunds (R-16, R-17) come next, reusing the same worker pattern.
