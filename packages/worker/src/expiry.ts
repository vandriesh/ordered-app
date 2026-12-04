import type { PrismaClient } from "@fena/db";
import { expireOverdueOrders } from "@fena/orders";

/** One pass of the expiry sweep. The worker runs it every ~15 s (ADR-0003); the rule lives in @fena/orders. */
export async function runExpirySweep(db: PrismaClient, now: Date = new Date()): Promise<number> {
  return expireOverdueOrders(db, now);
}
