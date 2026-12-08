/**
 * Module: payments — simulated payment attempts (ADR-0004). Only this module reads or writes
 * payments.* tables (ADR-0001). The orders module calls it inside its own transaction.
 */
import type { Tx } from "@fena/db";

export type SimulatedOutcome = "succeed" | "fail";

export interface PaymentAttemptView {
  id: string;
  orderId: string;
  outcome: "succeeded" | "failed";
  amountMinor: number;
  currency: "GBP" | "EUR";
  createdAt: Date;
}

export interface RecordAttemptCommand {
  id: string;
  orderId: string;
  customerId: string;
  outcome: SimulatedOutcome;
  amountMinor: number;
  currency: "GBP" | "EUR";
  now: Date;
}

/** Every attempt is kept, failed ones included, so the order's payment history is complete. */
export async function recordPaymentAttempt(tx: Tx, cmd: RecordAttemptCommand): Promise<PaymentAttemptView> {
  const row = await tx.paymentAttempt.create({
    data: {
      id: cmd.id, orderId: cmd.orderId, customerId: cmd.customerId,
      outcome: cmd.outcome === "succeed" ? "succeeded" : "failed",
      amountMinor: cmd.amountMinor, currency: cmd.currency, createdAt: cmd.now,
    },
  });
  return { id: row.id, orderId: row.orderId, outcome: row.outcome, amountMinor: row.amountMinor, currency: row.currency, createdAt: row.createdAt };
}

export async function findPaymentAttempt(db: Tx, id: string): Promise<(PaymentAttemptView & { customerId: string }) | null> {
  const row = await db.paymentAttempt.findUnique({ where: { id } });
  return row && { id: row.id, orderId: row.orderId, customerId: row.customerId, outcome: row.outcome, amountMinor: row.amountMinor, currency: row.currency, createdAt: row.createdAt };
}

/** Opens the refund for an order (full refunds only → one per order, enforced by a unique key). */
export async function openRefund(tx: Tx, refund: { orderId: string; amountMinor: number; currency: "GBP" | "EUR"; now: Date }): Promise<void> {
  await tx.refund.create({ data: { orderId: refund.orderId, amountMinor: refund.amountMinor, currency: refund.currency, createdAt: refund.now } });
}

export class RefundProviderError extends Error {}

/** What the payments module needs from a refund.requested event; the rest of the payload is passed on untouched. */
export interface RefundRequest {
  orderId: string;
  lines: { quantity: number }[];
}

/**
 * Sends the refund to the (simulated) provider and marks it completed. Throws on a provider
 * failure so the relay retries. Demo failures (ADR-0003): exactly 3 items → every attempt fails, so the
 * relay gives up (see onGiveUp in the worker); any other odd total quantity → only the 1st attempt fails.
 * Returns false if this refund was already completed (nothing to do).
 */
export async function processRefund(
  tx: Tx,
  request: RefundRequest,
  ctx: { attempt: number; now: Date; simulateFailures: boolean },
): Promise<boolean> {
  const quantity = request.lines.reduce((n, l) => n + l.quantity, 0);
  if (ctx.simulateFailures && quantity === 3) {
    throw new RefundProviderError("Simulated refund provider failure (exactly 3 items: every attempt fails)");
  }
  if (ctx.simulateFailures && quantity % 2 === 1 && ctx.attempt === 1) {
    throw new RefundProviderError("Simulated temporary refund provider failure (odd quantity, 1st attempt)");
  }
  const { count } = await tx.refund.updateMany({
    where: { orderId: request.orderId, status: "pending" },
    data: { status: "completed", completedAt: ctx.now },
  });
  return count === 1;
}

/** The relay gave up on the refund: mark it failed, so a person follows it up. Only a pending refund changes. */
export async function markRefundFailed(tx: Tx, orderId: string, now: Date): Promise<void> {
  await tx.refund.updateMany({ where: { orderId, status: "pending" }, data: { status: "failed", failedAt: now } });
}
