# @fena/orders-api

**Deployable, stateless.** Fastify HTTP API. Validates requests (zod), scopes every customer route to the `X-Customer-Email` customer ([ADR-0008](../../adr/architecture/0008-customer-scoping-without-auth.md)), calls the modules, and maps their errors to 400 / 404 / 409 / 422. Slow or retryable work goes to the outbox, never inline (R-13).

- `src/app.ts`: routes. `src/customer-scope.ts`: the customer lookup. `src/server.ts`: the process (env: `PORT`, `REFUND_WINDOW_DAYS`, `DEMO_STAFF_VIEWS`).
