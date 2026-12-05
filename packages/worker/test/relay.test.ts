import { describe, expect, it } from "vitest";
import { enqueueEvent, listDeadEvents, listHandlerRunsForOrder } from "@fena/db";
import { runRelayOnce, type HandlerRegistry } from "../src/relay";
import { later, useTestDb } from "./helpers";

const db = useTestDb();
const t0 = new Date("2026-12-04T10:00:00Z");
const seconds = (n: number) => n * 1000;

const publish = (type: string, payload: object = {}) => db.$transaction((tx) => enqueueEvent(tx, type, payload, t0));

/** A handler that fails its first `failures` calls, and records every call. */
function flaky(name: string, failures: number) {
  const calls: unknown[] = [];
  return {
    calls,
    handler: {
      name,
      async handle(_tx: unknown, event: { payload: unknown }) {
        calls.push(event.payload);
        if (calls.length <= failures) throw new Error(`${name} failed (call ${calls.length})`);
      },
    },
  };
}

// 2 s, 4 s, 8 s … plus up to 50% jitter. 5 tries here (the demo default is 2) so the backoff growth shows (ADR-0003).
const retry = { maxAttempts: 5, baseDelayMs: seconds(2) };

describe("outbox relay (ADR-0003)", () => {
  it("retries a failed event after its backoff delay, not before", async () => {
    const h = flaky("test.flaky", 1);
    const registry: HandlerRegistry = { "test.event": [h.handler] };
    await publish("test.event", { n: 1 });

    await runRelayOnce(db, registry, t0, retry);
    await runRelayOnce(db, registry, later(t0, seconds(1)), retry); // 2 s backoff not over yet
    expect(h.calls).toHaveLength(1);

    await runRelayOnce(db, registry, later(t0, seconds(3)), retry); // 2 s + ≤ 50% jitter has passed
    await runRelayOnce(db, registry, later(t0, seconds(60)), retry); // done: never handled again
    expect(h.calls).toEqual([{ n: 1 }, { n: 1 }]);
  });

  it("gives up after 5 failed attempts and keeps the event as dead; other events still go through", async () => {
    const broken = flaky("test.broken", Infinity);
    const fine = flaky("test.fine", 0);
    const registry: HandlerRegistry = { "test.broken": [broken.handler], "test.fine": [fine.handler] };
    await publish("test.broken", { n: 1 });
    await publish("test.fine", { n: 2 });

    // An hour apart, so every backoff has passed before the next pass.
    for (let hour = 0; hour < 8; hour++) await runRelayOnce(db, registry, later(t0, hour * 3_600_000), retry);

    expect(broken.calls).toHaveLength(5);
    expect(fine.calls).toEqual([{ n: 2 }]);
    expect(await listDeadEvents(db)).toEqual([
      expect.objectContaining({ type: "test.broken", attempts: 5, lastError: "test.broken: test.broken failed (call 5)" }),
    ]);
  });

  it("on retry, only the handlers that failed run again; the ones that succeeded don't repeat", async () => {
    const first = flaky("test.first", 0);
    const second = flaky("test.second", 1);
    const registry: HandlerRegistry = { "test.event": [first.handler, second.handler] };
    await publish("test.event", { n: 1 });

    await runRelayOnce(db, registry, t0, retry);
    await runRelayOnce(db, registry, later(t0, seconds(60)), retry);

    expect(first.calls).toHaveLength(1);
    expect(second.calls).toHaveLength(2);
  });

  it("two relays running at once handle each event exactly once", async () => {
    const seen: number[] = [];
    const slow: HandlerRegistry = {
      "test.event": [{ name: "test.slow", handle: async (_tx, e) => { seen.push((e.payload as { n: number }).n); await new Promise((r) => setTimeout(r, 20)); } }],
    };
    for (let n = 1; n <= 10; n++) await publish("test.event", { n });

    const taken = await Promise.all([runRelayOnce(db, slow, t0, retry), runRelayOnce(db, slow, t0, retry)]);

    expect(seen.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(taken[0]! + taken[1]!).toBe(10);
    expect(Math.min(...taken)).toBeGreaterThan(0); // both relays did share the work
  });

  it("records every handler try, failed ones too, for the delivery log", async () => {
    const h = flaky("notifications.test", 1);
    const registry: HandlerRegistry = { "test.event": [h.handler] };
    await publish("test.event", { orderId: "ord-1" });

    await runRelayOnce(db, registry, t0, { maxAttempts: 2, baseDelayMs: seconds(2) });
    await runRelayOnce(db, registry, later(t0, seconds(60)), { maxAttempts: 2, baseDelayMs: seconds(2) });

    expect(await listHandlerRunsForOrder(db, "ord-1", "notifications.")).toEqual([
      expect.objectContaining({ attempt: 1, outcome: "failed", error: "notifications.test failed (call 1)", retryAt: expect.any(Date), gaveUp: false }),
      expect.objectContaining({ attempt: 2, outcome: "ok", error: null, retryAt: null, gaveUp: false }),
    ]);
  });

  it("marks the last failed try as given up, with no retry", async () => {
    const h = flaky("notifications.test", Infinity);
    await publish("test.event", { orderId: "ord-2" });

    for (let hour = 0; hour < 3; hour++) await runRelayOnce(db, { "test.event": [h.handler] }, later(t0, hour * 3_600_000), { maxAttempts: 2, baseDelayMs: seconds(2) });

    expect(await listHandlerRunsForOrder(db, "ord-2")).toEqual([
      expect.objectContaining({ attempt: 1, outcome: "failed", gaveUp: false }),
      expect.objectContaining({ attempt: 2, outcome: "failed", retryAt: null, gaveUp: true }),
    ]);
  });
});
