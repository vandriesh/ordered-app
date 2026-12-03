# Questions for the PM

Business rules we had to assume. Each one is implemented as stated in "Our assumption". Most are config values or small changes, so a PM answer is cheap to apply.

| # | Question | Our assumption | Source |
|---|---|---|---|
| PM-1 | Is there a limit on backorders? Today a customer can order 99 bookshelves while stock is 0. | No limit: `inStock` can go as low as needed for products with `allowSellingWhenOutOfStock`. A cap would be one extra condition in the stock update. | G-16 |
| PM-2 | Should carts with mixed currencies be allowed, using admin-managed exchange rates? | No conversion. Items that share no currency can't be bought together. | ADR-0005 |
| PM-3 | Which real business rules read `completedOrdersCount` / `abandonedOrdersCount`? | Loyalty coupon every 5th completed order; risk flag when ≥ 50% of ≥ 4 orders were abandoned. | ADR-0010 |
| PM-4 | Is per-line VAT rounding acceptable to finance? | Yes. The total can differ by 1–2 minor units from rounding the order total. | ADR-0007 |
| PM-5 | Is a 14-day refund window right? | 14 days after payment (configurable). | ADR-0004 |
| PM-6 | Is a coupon given back when the order is refunded? | No. Loyalty coupons that haven't been used are revoked if a refund drops the count below the threshold. | G-12, ADR-0010 |
| PM-7 | Is there a shipping cost? | None. | G-08 |
