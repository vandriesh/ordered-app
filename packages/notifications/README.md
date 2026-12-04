# @fena/notifications

**Module.** Simulated confirmation emails, delivered through the outbox with retries and dead-lettering (ADR-0003). The `notifications.Email` table is the demo Mailbox (`GET /orders/:id/emails`, shown on the order page).

- `renderOrderConfirmation`: pure; built from the `payment.succeeded` snapshot, so this module reads no other module's tables.
- `deliverOrderConfirmation`: one email per order (`dedupeKey`); throws on a simulated failure so the relay retries.
- `recordUndeliverableConfirmation`: called by the relay when it gives up; keeps the email as `dead` with the last error.
- Demo failures (`SIMULATE_FAILURES=off` disables): odd total quantity → 1st attempt fails; `bounce@…` → always fails.

Refund emails come in step 5.
