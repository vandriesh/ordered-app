# 0018 — Step 6b: Playwright E2E (missed in the plan)

- **Date:** 2026-12-04
- **Stage (§4):** Plan, implement, review

## Prompts (verbatim)

```
proceed to the next step
```

The AI proposed a `packages/e2e` on its own throwaway stack and defaults a–e; (b) was "simulated failures off, so the happy path stays deterministic".

```
b: maybe 2 scenarios   - + setup env accordingly
```

The AI read this as "failures on, two email scenarios" and started building; the engineer stopped the install and corrected it:

```
It's not like that. I meant you have a scenario with a happy path. The next scenario provides, or the environment, depending on the content, gives you back different responses. In one case, based on the parameters, the response is an okay scenario and the other scenario's use case sends different content, based on which the environment will respond with failures so you can check our handling of a failure. Does it make sense?
```

The AI mapped this to the existing content-driven triggers (odd quantity, `bounce@`, declined payment) and asked whether to cover all three.

```
if possible - and test will look simple - do in 1  scenario
```

## What the AI did

1. **Stack (`global-setup.ts`):** Testcontainers Postgres with the real migrations and seed; orders-api on :3100, the worker with `SIMULATE_FAILURES` on and 200 ms relay/backoff, Vite on :5174 (`API_URL` now sets the proxy target). Each server runs in its own process group so teardown stops tsx/vite too. Never touches the dev database.
2. **Scenarios (`tests/orders.spec.ts`):**
   - Happy path: Alice, 2 cables → Pay now → Paid → email "Sent".
   - Failures, one test with `test.step`s: Alice, 1 cable → declined (still awaiting payment) → Pay now → Paid → email "Sent on try 2"; bounce@, 2 cables → Paid → email "Not delivered", order still Paid.
   - Loyalty: Dana's 5th order → "You earned LOYALTY5" → Use it → discount line.
3. **Red first only for locators:** the behaviour already existed, so the first failures were selector problems (too-broad product locator; the "Problem with this order?" `<details>`). Mutation runs instead: unregistering the `payment.succeeded` handlers failed all 3; `OUTBOX_MAX_ATTEMPTS=1` failed only the failure scenario at "Sent on try 2".
4. `pnpm test:e2e` at the root, separate from `pnpm test`; Playwright output git-ignored.

## Decisions

| # | Question | Decision |
|---|---|---|
| a | How to run | Separate `pnpm test:e2e` (needs browsers, 3 servers, ~30 s) |
| b | Failures | **Engineer:** environment with failures on; request content decides the response; all failure kinds in one scenario if it stays simple |
| c | Speed | 200 ms relay and base backoff |
| d | Scope | Happy path, failures, loyalty; no expiry/refund E2E (need clock control; covered by integration tests). **Later added** in `269340e`: browser tests for expiry (the order is back-dated through `E2E_DATABASE_URL`) and refund. |
| e | Phone width | Not in E2E; checked by hand |

## Engineer decisions

Corrected the AI's reading of (b): one environment where the request content decides the response, with every failure kind in one scenario if it stays simple. Defaults a and c–e were accepted.
