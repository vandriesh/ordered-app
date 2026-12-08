# @fena/orders

**Module.** Orders and order lines.

- `src/domain/`: pure rules, no I/O, most unit tests: pricing, VAT, rounding, coupons, currency (`quote.ts`); the order and payment state machine (`transitions.ts`, [ADR-0004](../../adr/domain/0004-order-and-payment-state-machine.md)).
- `src/service/`: quote, create, pay, cancel, refund, expire, list. Each change writes its event (`payment.succeeded`, `order.cancelled`, `order.expired`, `refund.requested`) in the same transaction, carrying an order snapshot.
