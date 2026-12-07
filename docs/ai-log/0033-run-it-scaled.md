# 0033 — Run it scaled: load balancer, two APIs, two workers

- **Date:** 2026-12-07
- **Stage (§4):** Review, implement

## Prompt (verbatim)

Three prompts in a row, during the review of §5 (multiple instances):

```
in our current state - how can we run multiple instances ?
```

```
web app need another port
```

```
> A small `pnpm dev:scaled` script or a compose profile could start 2 APIs, 2 workers and a load balancer.

please add a script and update architecture
```

## Engineer decisions

- Asked for a script, so a reviewer can see "multiple instances" (§5) working instead of reading that it would.
- Caught that the AI's first answer was wrong: a second Vite dev server needs another port, and Vite 8 also refuses to start it without `--bypass-lock`.

## What the AI did

- **Answer:** the API and worker already run as several copies (`PORT=3001 pnpm --filter @fena/orders-api start`, more `worker` copies), but nothing spread requests across the APIs: the Vite proxy has one target.
- **Script:** `pnpm dev:scaled` ([scripts/dev-scaled.mjs](../../scripts/dev-scaled.mjs)) starts nginx (`lb` service, compose profile `scaled`), two `orders-api` copies on :3011 and :3012, two workers, and the web app as a static build (`vite preview` on :4173, proxying `/api` to the load balancer on :3010). Its own ports, so it runs next to `pnpm dev`. Every log line names its copy. Ctrl-C stops every copy gracefully and then the load balancer.
- **Why a static build for web:** a second Vite dev server shares the dependency cache with the first, which is why Vite locks it. A static build also matches the production diagram (CDN).
- **Bug found while testing:** nginx sent every request to `:3011`. Each nginx worker process keeps its own round-robin counter, and each new connection lands on a fresh one. Fixed with a shared `zone` in the upstream.
- **Checked by hand:** `X-Upstream` alternates; an order created through api-1 was paid through api-2 and its email sent by worker-1; killing api-1 left the app working on :3012 (nginx retried the `GET` on the other copy); Ctrl-C stopped everything in 4 s and left Postgres and `pnpm dev` running.
- **Docs:** "Run it scaled" section in [architecture.md](../architecture.md) with a diagram and what to try; README Run section; scaling table rows 1–2 point to it.
