import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, inject, it } from "vitest";
import { listEmailsForOrder } from "@fena/notifications";
import { shop, useTestDb } from "./helpers";

const db = useTestDb();
const { placeOrder, pay } = shop(db);

/** The real worker process (src/main.ts), as deployed, against the test database. */
function startWorker(): { proc: ChildProcess; exited: Promise<number | null> } {
  // tsx directly, not through pnpm: pnpm would die from the signal and hide the worker's exit code.
  const proc = spawn(fileURLToPath(new URL("../../../node_modules/.bin/tsx", import.meta.url)), ["src/main.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, DATABASE_URL: inject("databaseUrl"), RELAY_INTERVAL_MS: "100", SWEEP_INTERVAL_MS: "100" },
    stdio: "ignore",
  });
  const exited = new Promise<number | null>((resolve) => proc.on("exit", (code) => resolve(code)));
  return { proc, exited };
}

async function stopWorker(w: { proc: ChildProcess; exited: Promise<number | null> }) {
  w.proc.kill("SIGTERM"); // tsx passes it on to the worker, which finishes its pass and exits 0
  return w.exited;
}

async function waitUntil(check: () => Promise<boolean>, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("timed out");
}

describe("worker restart (R-13..R-15)", () => {
  it("a payment made while the worker is down gets exactly one confirmation once it runs, also across a restart", { timeout: 60_000 }, async () => {
    const now = new Date();
    const id = await placeOrder("alice@example.com", [{ productId: "prd_oak_desk", quantity: 2 }], now); // even: no simulated failure
    await pay("alice@example.com", id, now);
    expect(await listEmailsForOrder(db, id)).toEqual([]); // no worker running: the event waits in the outbox

    const first = startWorker();
    try {
      await waitUntil(async () => (await listEmailsForOrder(db, id)).some((e) => e.status === "sent"));
    } finally {
      expect(await stopWorker(first)).toBe(0); // graceful: finishes the current pass, then exits
    }

    const second = startWorker();
    try {
      await new Promise((r) => setTimeout(r, 2_000)); // many relay passes at 100 ms
    } finally {
      expect(await stopWorker(second)).toBe(0);
    }

    const emails = await listEmailsForOrder(db, id);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ kind: "order_confirmation", status: "sent", attempts: 1 });
    expect(await db.outboxEvent.count({ where: { status: { not: "done" } } })).toBe(0);
  });
});
