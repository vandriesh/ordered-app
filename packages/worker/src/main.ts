/**
 * Worker process (ADR-0001, ADR-0003). Safe to run several copies: the relay claims events with
 * SKIP LOCKED and the sweep is a conditional UPDATE. No business rules here; they live in the modules.
 *
 * Env: DATABASE_URL; RELAY_INTERVAL_MS (1000); SWEEP_INTERVAL_MS (15000);
 *      OUTBOX_MAX_ATTEMPTS (5); OUTBOX_BASE_DELAY_MS (2000: demo value, production would use minutes);
 *      SIMULATE_FAILURES ("off" disables the ADR-0003 demo failures).
 */
import { DEFAULT_RULES } from "@fena/catalog";
import { createPrismaClient } from "@fena/db";
import { runExpirySweep } from "./expiry";
import { buildHandlers } from "./handlers";
import { defaultRetryPolicy, runRelayOnce } from "./relay";

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

const db = createPrismaClient();
const policy = {
  maxAttempts: num("OUTBOX_MAX_ATTEMPTS", defaultRetryPolicy.maxAttempts),
  baseDelayMs: num("OUTBOX_BASE_DELAY_MS", defaultRetryPolicy.baseDelayMs),
};
const handlers = buildHandlers({
  simulateFailures: process.env.SIMULATE_FAILURES !== "off",
  rules: {
    loyaltyEvery: num("LOYALTY_EVERY", DEFAULT_RULES.loyaltyEvery),
    loyaltyPercent: num("LOYALTY_PERCENT", DEFAULT_RULES.loyaltyPercent),
    riskRatio: num("RISK_RATIO", DEFAULT_RULES.riskRatio),
    riskMinOrders: num("RISK_MIN_ORDERS", DEFAULT_RULES.riskMinOrders),
  },
});
let stopping = false;

/** Runs `task` every `intervalMs` (never overlapping itself) until shutdown. Errors are logged, not fatal. */
async function every(name: string, intervalMs: number, task: () => Promise<number>) {
  while (!stopping) {
    try {
      const n = await task();
      if (n > 0) console.log(`[worker] ${name}: ${n}`);
    } catch (err) {
      console.error(`[worker] ${name} failed`, err);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

const loops = Promise.all([
  every("relay", num("RELAY_INTERVAL_MS", 1000), () => runRelayOnce(db, handlers, new Date(), policy)),
  every("expiry sweep", num("SWEEP_INTERVAL_MS", 15_000), () => runExpirySweep(db)),
]);
console.log("[worker] started");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    stopping = true; // finish the current pass, then exit
    await loops;
    await db.$disconnect();
    process.exit(0);
  });
}
