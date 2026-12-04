# ADR-0011: Cart rules and price preview

- **Status:** Accepted (grilling round 4, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** domain
- **Requirements:** R-02, R-05, R-08

## Decision

**Cart rules** (validated by zod in `@fena/contracts` and again in `orders/domain`):
- Quantity per line: an integer from 1 to 99.
- One line per product: the client merges duplicates; the server rejects a request that contains duplicates (`400`).
- At most 50 lines per order.

**Coupon before checkout, with a visible effect.** The engineer required that the customer enter the coupon **before** creating the order and see what it does.
- `POST /orders/quote` takes the same body as `POST /orders` (without `id` and `expected`) and returns the full breakdown: lines, discount per line, VAT, totals, chosen currency (ADR-0005), and coupon errors such as "doesn't apply to any item".
- The quote is computed by the same pure pricing function as order creation (ADR-0007), so the two can't disagree.
- The quote **writes nothing and reserves nothing**. It isn't binding: `POST /orders` recalculates. If stock ran out or the coupon was used elsewhere in the meantime, creation is rejected and the cart shows the error. If a price changed, the order carries the new total, which is what the customer sees and pays: the client sends the preview total and currency it showed (`expected`), the response says `totalChanged: true` when either differs, and the order page shows the old and new totals before payment.
- The coupon can't be changed after the order is created; the total is fixed once payment can start.
