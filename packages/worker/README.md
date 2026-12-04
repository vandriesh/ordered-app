# @fena/worker

**Deployable, safe to run as several instances.** Runs the outbox relay (dispatches events to module handlers) and the expiry sweep. Holds no business rules; those live in the modules.

- `src/relay.ts`: claims due events (`FOR UPDATE SKIP LOCKED`), runs each handler in a savepoint, records successes in `ProcessedEvent`, retries failures with exponential backoff + jitter, dead-letters after N attempts.
- `src/expiry.ts`: the expiry sweep (rule in `@fena/orders`).
- `src/handlers.ts`: which module handles which event.
- `src/main.ts`: the process loop; settings via env (see the file header).

See [ADR-0003](../../adr/infrastructure/0003-outbox-and-expiry-sweep.md).
