import { enqueueEvent, type PrismaClient, type Tx } from "@fena/db";
import type { CatalogCustomer } from "@fena/catalog";
import { openRefund } from "@fena/payments";
import { decide, DEFAULT_POLICY, type Policy, type TransitionErrorCode } from "../domain";
import { getOrder, type OrderView } from "./orders";
import { orderSnapshot, type OrderSnapshot } from "./snapshot";

/** Published when a customer asks for a refund; the payments module processes it (ADR-0004). */
export const REFUND_REQUESTED = "refund.requested";
export type RefundRequestedPayload = OrderSnapshot;

export type RefundResult =
  | { ok: true; order: OrderView; replayed: boolean }
  | { ok: false; error: { code: TransitionErrorCode | "ORDER_NOT_FOUND"; message: string } };

const alreadyRequested = (order: OrderView) => order.paymentStatus === "refund_pending" || order.paymentStatus === "refunded";

/**
 * R-16: the customer asks for a full refund. Only records the request (refund_pending), the refund
 * row and a refund.requested event, in one transaction; the worker does the rest (ADR-0004).
 * Idempotent by target state (ADR-0006): asking again returns the current state.
 */
export async function refundOrder(
  db: PrismaClient,
  customer: CatalogCustomer,
  orderId: string,
  now: Date = new Date(),
  policy: Policy = DEFAULT_POLICY,
): Promise<RefundResult> {
  const order = await getOrder(db, customer, orderId);
  if (!order) return { ok: false, error: { code: "ORDER_NOT_FOUND", message: "Order not found" } };
  if (alreadyRequested(order)) return { ok: true, order, replayed: true };

  const decision = decide(order, "refund", now, policy);
  if (!decision.ok) return decision;

  const won = await db.$transaction(async (tx) => {
    // The SQL form of decide(order, "refund"): a concurrent request that got here first makes this match 0 rows.
    const { count } = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: "paid", paidAt: { gt: new Date(now.getTime() - policy.refundWindowMs) } },
      data: { ...decision.next, refundRequestedAt: now },
    });
    if (count === 0) return false;
    await openRefund(tx, { orderId, amountMinor: order.totalMinor, currency: order.currency, now });
    const payload: RefundRequestedPayload = orderSnapshot(order, customer);
    await enqueueEvent(tx, REFUND_REQUESTED, { ...payload }, now);
    return true;
  });

  const fresh = (await getOrder(db, customer, orderId))!;
  if (won) return { ok: true, order: fresh, replayed: false };
  if (alreadyRequested(fresh)) return { ok: true, order: fresh, replayed: true };
  const again = decide(fresh, "refund", now, policy);
  return again.ok ? { ok: false, error: { code: "ORDER_NOT_REFUNDABLE", message: "The order changed; please try again" } } : again;
}

/** Published once the provider has refunded the money. Orders, catalog and notifications react to it. */
export const REFUND_COMPLETED = "refund.completed";
export interface RefundCompletedPayload extends OrderSnapshot {
  refundedAt: string;
}

/** The orders module's reaction to refund.completed: refund_pending → refunded (ADR-0004). Idempotent. */
export async function markOrderRefunded(tx: Tx, orderId: string, now: Date): Promise<void> {
  const next = decide({ paymentStatus: "refund_pending", orderStatus: "confirmed", expiresAt: now, paidAt: now }, "complete_refund", now);
  if (!next.ok) throw new Error("unreachable: a refund in progress can be completed");
  await tx.order.updateMany({ where: { id: orderId, paymentStatus: "refund_pending" }, data: { ...next.next, refundedAt: now } });
}

/**
 * The orders module's reaction to a refund the relay gave up on. The order stays refund_pending: the
 * provider may or may not have sent the money, so a person checks (Alerts) instead of the app guessing.
 * Only marks it, so the customer is told it's delayed. Idempotent.
 */
export async function markRefundFailed(tx: Tx, orderId: string, now: Date): Promise<void> {
  await tx.order.updateMany({ where: { id: orderId, paymentStatus: "refund_pending", refundFailedAt: null }, data: { refundFailedAt: now } });
}

export interface FailedRefund {
  orderId: string;
  customerId: string;
  totalMinor: number;
  currency: "GBP" | "EUR";
  refundRequestedAt: Date;
  refundFailedAt: Date;
}

/** Demo staff view: refunds that gave up and still wait for a person, oldest first. Not customer-scoped. */
export async function listFailedRefunds(db: PrismaClient): Promise<FailedRefund[]> {
  const rows = await db.order.findMany({
    where: { paymentStatus: "refund_pending", refundFailedAt: { not: null } },
    orderBy: { refundFailedAt: "asc" },
    select: { id: true, customerId: true, totalMinor: true, currency: true, refundRequestedAt: true, refundFailedAt: true },
  });
  return rows.map((r) => ({
    orderId: r.id, customerId: r.customerId, totalMinor: r.totalMinor, currency: r.currency,
    refundRequestedAt: r.refundRequestedAt!, refundFailedAt: r.refundFailedAt!,
  }));
}
