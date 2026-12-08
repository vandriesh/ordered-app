# @fena/catalog

**Module.** Customers, products, stock and coupons (stands in for Fena's existing functionality, §6).

- `listProducts`, `findProducts`, `findCustomerByEmail`: reads.
- `reserveStock`, `reserveCoupon`: conditional updates inside the order's transaction; they fail instead of overselling or reusing a coupon.
- `releaseOrderReservation`, `restock`: run by the worker on `order.expired`, `order.cancelled` and `refund.completed`.
- `counters.ts`: completed / abandoned counters, loyalty coupon and risk flag ([ADR-0010](../../adr/domain/0010-customer-counters-loyalty-and-risk.md)); rules in `src/rules/`.
