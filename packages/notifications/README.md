# @fena/notifications

**Module.** Simulated confirmation and refund emails, delivered through the outbox with retries and dead-lettering (ADR-0003). The `notifications.Email` table is the demo Mailbox (`GET /orders/:id/emails`, shown on the order page).

- `render.ts`: pure; builds each email from the event's order snapshot, so this module reads no other module's tables.
- `deliverEmail`: one email per order and kind (`dedupeKey`); throws on a simulated failure so the relay retries.
- `recordUndeliverableEmail`: called by the relay when it gives up; keeps the email as `dead` with the last error.
- Demo failures (`SIMULATE_FAILURES=off` disables): the Dev button "Pay, email fails 1st try" (`demoEmailFailsOnce` in the event) → 1st attempt fails; `bounce@…` → always fails.

