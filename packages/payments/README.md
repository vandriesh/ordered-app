# @fena/payments

**Module.** Simulated payment attempts and refunds (ADR-0004).

- `recordPaymentAttempt`, `findPaymentAttempt`: every attempt is kept, failed ones included; the client-generated id makes retries safe (ADR-0006).
- `openRefund`: one refund per order (full refunds only; unique `orderId`).
- `processRefund`: the simulated provider, run by the worker on `refund.requested`. It always succeeds (no demo failure trigger); the worker tests make it fail to check the retry and the give-up path. The worker then publishes `refund.completed`.

See [ADR-0004](../../adr/domain/0004-order-and-payment-state-machine.md).
