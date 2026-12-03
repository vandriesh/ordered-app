# 0004 — Side chat: idempotency (Q20 / G-23)

- **Date:** 2026-12-03
- **Stage (§4):** Research and explore technical solutions
- **Why it's here:** an example of using AI to *understand* a problem before deciding, not just to generate code.

## Prompts (verbatim, in order)

```
help me with q20 (g23) - I don't understand the use case we are trying to figure out how to solve
```
```
so, how Stripe option works?
```
```
which one is simplest?
```
```
but how that UUID get to the client if the "connection" failed or other exception ? so we need to provide this ID, how this id is generated?
```
```
ok let's do it.
for the cord how  "production grade" solution would look like?
```
```
ok, let do this simple way and record stripe "way" production ready list of decisions
```

## What the AI explained

1. **The use case:** a lost response (the server created the order, the client never got the answer) makes the client retry, which creates duplicate orders, double stock reservations, or a false "already paid" error. Disabling the button only fixes double-clicks.
2. **Stripe's model:** a client key per action; the server stores the first response and replays it; same key with a different body → error; concurrent request → 409; ~24 h TTL. In Postgres, a unique-index insert inside the business transaction makes concurrent duplicates wait.
3. **The simplest option:** a client-generated resource ID (the primary key does the dedup) + state-based idempotency for refunds.
4. **Where the ID comes from:** the browser generates it (`crypto.randomUUID()`) *before* sending, so a lost response can't lose it. The server scopes it to the customer, so a foreign ID returns 404.
5. **Production-grade list:** middleware, fingerprint, `started/completed` + lease, replay header, TTL, recovery points for real payment provider calls, provider key propagation, webhook dedup, metrics.

## Engineer decisions

- Build the simple version (client-generated IDs) for the POC.
- Record the Stripe-style approach as the production path → **ADR-0006**.
