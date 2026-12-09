# Glossary (ubiquitous language)

The shared vocabulary of the Orders module. **One word, one meaning**, used the same way in conversation, docs, code and tests. Each term gives the name in the code, so a reader can go from the word to the implementation.

Rules:
- If a term here doesn't match the code, one of them is wrong. Fix it, don't add a synonym.
- The **Avoid** column lists words that cause confusion. Use the term on the left instead.
- Several words mean different things in different places (`pending`, `cancelled`, `expired`, `failed`, `attempt`). They are listed in [Words that mean different things](#words-that-mean-different-things).

**Contents:** [Modules](#modules-bounded-contexts) · [Customer and catalogue](#customer-and-catalogue) · [Cart and pricing](#cart-and-pricing) · [Coupons](#coupons) · [Stock](#stock) · [Order lifecycle](#order-lifecycle) · [Payment](#payment) · [Refund](#refund) · [Counters and rules](#customer-counters-and-rules) · [Notifications](#notifications) · [Events](#events) · [Background processing](#background-processing) · [Identity](#identity-and-access) · [Demo-only](#demo-only-terms) · [Ambiguous words](#words-that-mean-different-things) · [Error codes](#error-codes)

## Modules (bounded contexts)

Each module owns its own tables, in its own Postgres schema ([ADR-0001](../adr/architecture/0001-monorepo-and-deployable-units.md)). Modules refer to each other's data **by id only** and talk through [events](#events).

| Module | Package | Owns | Meaning |
|---|---|---|---|
| **catalog** | `@fena/catalog` | Customer, DiscountCoupon, Product | The "existing" system built by another developer (§6). For us it's read-only, except through catalog's own functions: stock and coupon reservations, counters, loyalty and risk. |
| **orders** | `@fena/orders` | Order, OrderLine | The module we were asked to build: quoting, ordering, the order lifecycle. Pure rules live in `src/domain/`. |
| **payments** | `@fena/payments` | PaymentAttempt, Refund | Simulated payment provider: attempts and refunds. |
| **notifications** | `@fena/notifications` | Email | Simulated email delivery. |
| **infra** | `@fena/db` | OutboxEvent, ProcessedEvent, HandlerRun | Not a business module: the shared machinery for events. |

## Customer and catalogue

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Customer** | `Customer` | A person who can order. Exists before ordering; we never create one (§6). | user, account, buyer |
| **Delivery country** | `Customer.deliveryCountry`, snapshot on `Order.deliveryCountry` | `GB` or `IE`. Decides the **VAT rate**. Nothing else. | country (alone), region |
| **Preferred currency** | `Customer.orderCurrency` | The currency the customer would like to pay in. Only a preference: see [order currency](#cart-and-pricing). ⚠️ The field name comes from the given data structure. | order currency (that's on the order) |
| **Product** | `Product` | Something for sale, with a stock level and a price list. | item (that's a cart line), SKU |
| **Category** | `Product.category`, `DiscountCoupon.category` | `furniture`, `electronics` or none. Decides which lines a **category coupon** applies to. | type, department |
| **Price list** | `Product.priceList` (`priceGbpMinor`, `priceEurMinor` in the DB) | A product's prices, **excluding VAT**, in minor units. Either price may be missing; at least one must exist (DB `CHECK`). | price (alone, which is ambiguous about VAT) |
| **Catalogue** | `GET /products` | All products, as shown in the shop. | inventory |

## Cart and pricing

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Cart** | `web/src/lib/cart.ts` | What the customer is about to order. Lives in the browser only (localStorage, per customer). The server never stores a cart. | basket, draft order |
| **Item** / **Cart line** | `QuoteItem { productId, quantity }` | One product in the cart, with a quantity of 1–99. One line per product. | product (a product is the catalogue entry) |
| **Quote** | `quoteOrder()`, `POST /orders/quote`, `Quote` | The priced breakdown of a cart: lines, discount, VAT, total, currency. **Read-only and not binding**: it reserves nothing, and placing the order recalculates ([ADR-0011](../adr/domain/0011-cart-rules-and-price-preview.md)). | estimate, preview order, draft |
| **Price preview** | the cart panel in the UI | The quote as the customer sees it, updated after every cart or coupon change. | — |
| **Order currency** | `Order.currency`, `Quote.currency` | The currency the order is actually charged in. It's the preferred currency if every line has a price in it, otherwise a currency every line shares. Fixed at creation ([ADR-0005](../adr/domain/0005-order-currency-selection.md)). | — |
| **Currency notice** | `Quote.currencyNotice` | Message shown when the order currency is not the preferred one. | — |
| **Minor units** | `…Minor` fields | Integer pence or cents. All money is stored and calculated as integers. | cents (wrong for GBP), amount (alone) |
| **Basis points** | `vatRateBp` | Rates as integers: 2000 = 20%. | — |
| **Net** | `netMinor` | Unit price × quantity, before discount and VAT. | price, subtotal (that's the sum) |
| **Discount** | `discountMinor`, `discountPct` | Amount taken off a line by the coupon, **before VAT**. | rebate, saving |
| **Taxable amount** | net − discount (computed, not stored) | What VAT is charged on. | — |
| **VAT** | `vatMinor`, `VAT_RATES_BP` | Value-added tax at the standard rate of the delivery country: GB 20%, IE 23%. | tax (alone) |
| **Gross** | `grossMinor` | One line's final amount: taxable amount + VAT. | total (that's the whole order) |
| **Subtotal / Discount total / VAT total / Total** | `subtotalMinor`, `discountTotalMinor`, `vatTotalMinor`, `totalMinor` | Sums of the line values. **Total** is the amount payable. | grand total, amount due |
| **Per-line rounding** | `applyPct`, `applyBp` | Each line is rounded half-up on its own, and the totals are sums of the rounded lines ([ADR-0007](../adr/domain/0007-pricing-vat-and-rounding.md)). | — |
| **Snapshot** | `OrderLine.unitPriceMinor`, `productName`, `vatRateBp`, `discountPct` | Values copied onto the order at creation, so later catalogue changes don't alter it. | — |

## Coupons

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Coupon** | `DiscountCoupon` | A percentage discount that belongs to **one customer**, entered by its **code**. At most one per order. | voucher, promo code, discount code |
| **Whole-order coupon** | `category = null` | Applies to every line. | general coupon |
| **Category coupon** | `category = furniture / electronics` | Applies only to lines in that category. If no line matches, the coupon is **not applicable** and is rejected. | — |
| **Eligible coupon** | passes `quoteOrder()` checks | Exists for this customer, not expired, not in use, applies to at least one line. | valid coupon |
| **Reserve (a coupon)** | `reserveCoupon()`, `reservedByOrderId` | Held by an unpaid order, so no other order can take it. Released when the order expires or is cancelled. | lock, claim |
| **Use (a coupon)** | `usedByOrderId` | Consumed by a **paid** order. Single-use. Not given back on a refund (PM-6). | redeem |
| **In use** | `QuoteCoupon.inUse` | Reserved or used. | taken |
| **Seed coupon** | `source = seed` | A coupon that came with the existing customer data. | — |
| **Loyalty coupon** | `source = loyalty`, `loyaltyKey` | 10% whole-order coupon issued at every 5th completed order ([ADR-0010](../adr/domain/0010-customer-counters-loyalty-and-risk.md)). | reward |
| **Revoke** | sets `expired = true` | Withdraw an **unused** loyalty coupon after a refund drops the completed count below its threshold. | cancel, delete |

## Stock

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Stock** | `Product.inStock` | Units on hand. Can be negative only for backorder products: then it counts units sold but not yet in stock. | inventory, quantity |
| **Backorder** | `allowSellingWhenOutOfStock = true` | A product we keep selling after it runs out. No limit today (PM-1). | pre-order |
| **Sold out** | `inStock ≤ 0` and no backorder | Can't be ordered. | out of stock (that's the error code) |
| **Reserve (stock)** | `reserveStock()` | Take stock **when the order is created**, through an atomic conditional update. | allocate, hold |
| **Release** | `catalog.releaseOrderReservation` | Give back the stock **and** the coupon held by an order that expired or was cancelled. | rollback, unreserve |
| **Restock** | `catalog.restock` | Put stock back after a **refund** completes. Different from release: the order had been paid. | — |

## Order lifecycle

An order has **two statuses**: what happens to the order, and what happens to the money ([ADR-0004](../adr/domain/0004-order-and-payment-state-machine.md)). The only place that decides transitions is `decide()` in `orders/src/domain/transitions.ts`.

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Order** | `Order` | A priced, placed cart that holds stock (and maybe a coupon) while it waits for payment. Its id is generated by the client ([ADR-0006](../adr/architecture/0006-idempotent-writes.md)). | purchase, basket, checkout |
| **Order line** | `OrderLine` | One product on an order, with its price snapshot. | item |
| **Place an order** | `POST /orders`, `createOrder()` | Turn a cart into an order: price it, reserve stock and coupon, all in one transaction. | create, submit, checkout |
| **Payment window** | `expiresAt` = createdAt + 10 min | The time the customer has to pay. Exact: payment is refused from `expiresAt` on, even if the sweep hasn't run yet. | timeout, TTL |
| **Order status** | `orderStatus` | `awaiting_payment` → `confirmed`, or → `cancelled`. | state |
| **Payment status** | `paymentStatus` | `pending` → `paid` → `refund_pending` → `refunded`; or `pending` → `expired` / `cancelled`. | — |
| **Action** | `OrderAction`: `pay`, `cancel`, `expire`, `refund`, `complete_refund` | Something that changes an order. The UI shows only the actions `decide()` allows (R-18). | operation, command |
| **Expire** | `expire`, sweep | The system closes an unpaid order once its payment window has passed. | time out, abandon |
| **Cancel** | `cancel`, `POST /orders/:id/cancel` | The **customer** gives up an unpaid order before the window closes (G-24). | delete, void |
| **Abandoned order** | `abandonedOrdersCount` | An order that ended **unpaid**: expired **or** cancelled. A failed payment attempt alone does not make an order abandoned. | failed order |
| **Completed order** | `completedOrdersCount` | A paid order. A refund un-completes it (the count goes down). | fulfilled, delivered (we don't ship anything) |

### Status combinations and UI labels

| `paymentStatus` | `orderStatus` | UI label | Meaning |
|---|---|---|---|
| `pending` | `awaiting_payment` | Awaiting payment | Placed, inside the payment window |
| `paid` | `confirmed` | Paid | Payment succeeded |
| `expired` | `cancelled` | Expired | The window passed without payment |
| `cancelled` | `cancelled` | Cancelled | The customer cancelled before paying |
| `refund_pending` | `confirmed` | Refund in progress | Refund requested, worker processing it |
| `refund_pending` + `refundFailedAt` | `confirmed` | Refund delayed | The worker gave up; a person must check (Alerts) |
| `refunded` | `cancelled` | Refunded | Money returned, stock restocked |

## Payment

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Payment attempt** | `PaymentAttempt`, `POST /orders/:id/payments` | One simulated try to pay, with outcome `succeeded` or `failed`. Has a client-generated id, so a retry of the same click isn't a second attempt. | transaction, charge |
| **Failed payment** | `outcome = failed` | The simulated provider declined. The order stays `pending`, and the customer may try again inside the window. | payment error |
| **Paid** | `paymentStatus = paid`, `paidAt` | Payment succeeded. `paidAt` starts the refund window. | complete, settled |

## Refund

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Refund** | `Refund`, `POST /orders/:id/refund` | Return of the **full** amount of a paid order (partial refunds are out of scope). At most one per order. | return, chargeback, reversal |
| **Refund window** | `refundWindowMs` (14 days) | How long after `paidAt` a refund may be requested (PM-5). | — |
| **Request a refund** | `refund` action → `refund_pending` | The customer asks; the worker processes it asynchronously. | — |
| **Complete a refund** | `complete_refund` → `refunded` | The simulated provider confirmed; stock is restocked, the refund email is sent. | — |
| **Refund gave up** | `Refund.status = failed`, `Order.refundFailedAt` | The provider kept refusing, so the worker stopped retrying. The order **stays `refund_pending`** (the money may have gone out) and waits for a person. | refund failed (sounds final; it isn't) |

## Customer counters and rules

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Counters** | `completedOrdersCount`, `abandonedOrdersCount` | Per-customer totals, updated only by events, each event applied once. | stats |
| **Loyalty rule** | `loyaltyThresholdsReached()` | Every 5th completed order issues one loyalty coupon. Assumed (PM-3). | — |
| **Threshold** | 5, 10, 15, … | A completed count that earns a loyalty coupon. | milestone |
| **Risk rule** | `isRisky()` | Abandoned share ≥ 50% over ≥ 4 orders. Assumed (PM-3). | fraud rule (we don't know it's fraud) |
| **Risk flag** | `Customer.riskFlagged`, `customer.risk_flagged` | The customer matched the risk rule. **Only flags**: nothing is blocked, and a person reviews it. | blocked, banned |

## Notifications

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Email** | `Email` | One simulated email: `order_confirmation` or `refund_confirmation`. One per business fact (`dedupeKey`). | message, notification (too broad) |
| **Sent / Dead** | `EmailStatus` | Delivered, or given up after the maximum attempts. A dead email shows "Not delivered". | bounced |
| **Mailbox** | order page, `GET /orders/:id/emails` | The order's emails as the customer would have received them (simulated delivery). | inbox |

## Events

An **event** is a fact that already happened, named `<module>.<past tense>`. It's written to the outbox in the same transaction as the change it describes. One event can have several handlers.

| Event | Raised when | Handlers (in `worker/src/handlers.ts`) |
|---|---|---|
| `payment.succeeded` | An order is paid | `catalog.recordOrderCompleted` (coupon used, counter +1, loyalty), `notifications.sendOrderConfirmation` |
| `order.expired` | The sweep expires an order | `catalog.releaseOrderReservation`, `catalog.recordOrderAbandoned` (counter +1, risk) |
| `order.cancelled` | The customer cancels | same as `order.expired` |
| `refund.requested` | The customer requests a refund | `payments.processRefund` |
| `refund.completed` | The provider confirmed the refund | `orders.markRefunded`, `catalog.restock`, `catalog.recordOrderRefunded` (counter −1, revoke loyalty), refund email |
| `loyalty.coupon_issued` | The loyalty rule issued a coupon | (informational) |
| `customer.risk_flagged` | The risk rule flagged a customer | (informational) |

## Background processing

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Worker** | `@fena/worker` | The background process. Runs the relay and the sweep. Safe to run as several copies. | job server, cron |
| **Outbox** | `OutboxEvent`, `enqueueEvent()` | Table of events waiting to be handled, written in the business transaction ([ADR-0003](../adr/infrastructure/0003-outbox-and-expiry-sweep.md)). | queue (it plays that role, but it's a table) |
| **Relay** | `worker/src/relay.ts` | Claims due events (`FOR UPDATE SKIP LOCKED`) and runs each handler once, in its own savepoint. | consumer, dispatcher |
| **Handler** | e.g. `catalog.restock` | One reaction to one event type, named `<module>.<verb>`. Idempotent. | listener, subscriber |
| **Processed event** | `ProcessedEvent(eventId, handler)` | Proof that a handler already applied an event, so a redelivery has no effect. | — |
| **Retry / backoff** | `nextRunAt`, `OUTBOX_BASE_DELAY_MS` | After a failure the event is tried again later, with growing delays. | — |
| **Dead (event)** | `OutboxStatus.dead`, `OUTBOX_MAX_ATTEMPTS` | Given up after the maximum attempts. Kept for inspection. | failed, dropped |
| **Give up** | `onGiveUp`, `HandlerRun.gaveUp` | What a handler does when its event goes dead (e.g. a refund is marked failed). | — |
| **Expiry sweep** | `worker/src/expiry.ts`, `SWEEP_INTERVAL_MS` | Every ~15 s, expires every unpaid order past its window. Several workers running it at once is safe. | cron job, scheduler |
| **Handler run** | `HandlerRun` | One record per handler try (ok / failed, error, retry time). Feeds the delivery log. | — |
| **Simulated failure** | demo triggers | Deterministic failures for the demo, asked for explicitly (e.g. the Dev button "Pay, email fails 1st try"). See the README. | random error |

## Identity and access

| Term | In code | Meaning | Avoid |
|---|---|---|---|
| **Customer email** | `X-Customer-Email` header | Picks which customer the request acts as. **Not authentication** ([ADR-0008](../adr/architecture/0008-customer-scoping-without-auth.md)). | login, session, auth |
| **Scoping** | `customerScope()` | Every query is limited to the calling customer. Another customer's order looks missing (404). | permissions |
| **Idempotent request** | client-generated `id` / `attemptId` | Sending the same request twice has the effect of sending it once ([ADR-0006](../adr/architecture/0006-idempotent-writes.md)). | — |
| **Replay** | `replayed: true` → `200` | The server recognises a retry and returns the original result. | duplicate |

## Demo-only terms

These exist so a reviewer can watch the system work. They are not part of the domain and are switched on by `DEMO_STAFF_VIEWS=on` (set by `pnpm dev`).

| Term | Meaning |
|---|---|
| **Alerts page** (`GET /alerts`) | Risk-flagged customers and refunds that gave up: the things a person would follow up. |
| **Delivery log** (`GET /orders/:id/delivery-log`) | Every handler try for an order, with the raw error. |
| **Demo customers** | The seeded customers, each set up to show one rule ([SEED-DATA.md](../SEED-DATA.md)). |

## Words that mean different things

| Word | Meanings | How to say it unambiguously |
|---|---|---|
| **pending** | Payment status (unpaid, in window); refund `pending`; email `pending`; outbox event `pending` | "unpaid order", "refund in progress", "email not sent yet", "event waiting" |
| **cancelled** | `orderStatus = cancelled`: the order ended for **any** reason (expired, cancelled, refunded). `paymentStatus = cancelled`: the **customer** cancelled before paying | Say "cancelled by the customer" for the action; "closed order" for the order status |
| **expired** | An order past its payment window; a coupon's `expired` flag (also used to **revoke** loyalty coupons) | "expired order" vs "expired coupon" |
| **failed** | A declined payment attempt (order still payable); a refund that gave up (still `refund_pending`); a handler try that will be retried | "declined payment", "refund gave up", "failed try" |
| **completed** | A paid order (counter); a finished refund (`RefundStatus.completed`) | "completed order" vs "refund completed" |
| **attempt** | A payment attempt (customer action); an outbox attempt (worker try) | "payment attempt" vs "try" |
| **reserve** | Stock and coupon held by an unpaid order | Always say what is reserved |
| **order currency** | `Customer.orderCurrency` (preference) vs `Order.currency` (actual) | "preferred currency" vs "order currency" |

## Error codes

Returned as `{ error: { code, message } }`. **409** = the current state blocks it, **422** = a rule is broken, **404** = not found or not yours.

| Group | Codes |
|---|---|
| Cart (422) | `EMPTY_CART`, `TOO_MANY_LINES`, `INVALID_QUANTITY`, `DUPLICATE_PRODUCT`, `UNKNOWN_PRODUCT`, `NO_COMMON_CURRENCY` |
| Coupon | `COUPON_NOT_FOUND`, `COUPON_EXPIRED`, `COUPON_NOT_APPLICABLE` (422); `COUPON_IN_USE` (409) |
| Stock (409) | `OUT_OF_STOCK` |
| Order actions (409) | `ORDER_EXPIRED`, `ORDER_ALREADY_PAID`, `ORDER_CANCELLED`, `ORDER_NOT_CANCELLABLE`, `ORDER_NOT_REFUNDABLE`, `REFUND_WINDOW_CLOSED`, `IDEMPOTENCY_CONFLICT` |
| Worker only (never reach HTTP) | `ORDER_NOT_EXPIRABLE` (the sweep found nothing to do), `NO_REFUND_IN_PROGRESS` (refund completion arrived twice) |
| Declared, never raised | `ORDER_NOT_PAYABLE`: in `TransitionErrorCode` but no code path returns it |
| Identity | `MISSING_CUSTOMER_EMAIL` (400), `CUSTOMER_NOT_FOUND` (404), `ORDER_NOT_FOUND` (404) |
| Other | `INVALID_CURSOR` (400, order list paging), `INTERNAL` (500, no details) |
