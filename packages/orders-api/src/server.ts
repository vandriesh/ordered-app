import { createPrismaClient } from "@fena/db";
import { DEFAULT_POLICY } from "@fena/orders";
import { buildApp } from "./app";

const db = createPrismaClient();
// REFUND_WINDOW_DAYS: how long after payment a refund may be requested (G-29, default 14).
const refundWindowDays = Number(process.env.REFUND_WINDOW_DAYS);
const policy = Number.isFinite(refundWindowDays) && refundWindowDays > 0
  ? { ...DEFAULT_POLICY, refundWindowMs: refundWindowDays * 24 * 60 * 60 * 1000 }
  : DEFAULT_POLICY;
const app = buildApp({ db, policy, demoStaffViews: process.env.DEMO_STAFF_VIEWS === "on" }, { logger: true });
const port = Number(process.env.PORT ?? 3000);

await app.listen({ port, host: "0.0.0.0" });

// Graceful shutdown: finish in-flight requests, then release DB connections.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.$disconnect();
    process.exit(0);
  });
}
