import { enqueueEvent, type PrismaClient } from "@fena/db";
import type { CatalogCustomer } from "@fena/catalog";
import { decide, type TransitionErrorCode } from "../domain";
import type { OrderExpiredPayload } from "./expire";
import { getOrder, type OrderView } from "./orders";

/**
 * Published when the customer cancels an unpaid order (G-24). Same payload and same consumers as
 * order.expired: the catalog releases the stock and the coupon, and counts the order as abandoned.
 */
export const ORDER_CANCELLED = "order.cancelled";
export type OrderCancelledPayload = OrderExpiredPayload;

export type CancelResult =
  | { ok: true; order: OrderView; replayed: boolean }
  | { ok: false; error: { code: TransitionErrorCode | "ORDER_NOT_FOUND"; message: string } };

/**
 * G-24: the customer cancels an unpaid order. The status change and the order.cancelled event commit
 * together; the worker releases what the order held. Idempotent by target state (ADR-0006): cancelling
 * again returns the cancelled order.
 */
export async function cancelOrder(db: PrismaClient, customer: CatalogCustomer, orderId: string, now: Date = new Date()): Promise<CancelResult> {
  const order = await getOrder(db, customer, orderId);
  if (!order) return { ok: false, error: { code: "ORDER_NOT_FOUND", message: "Order not found" } };
  if (order.paymentStatus === "cancelled") return { ok: true, order, replayed: true };

  const decision = decide(order, "cancel", now);
  if (!decision.ok) return decision;

  const won = await db.$transaction(async (tx) => {
    // The SQL form of decide(order, "cancel"): if a payment or the sweep got here first, 0 rows match.
    const { count } = await tx.order.updateMany({
      where: { id: orderId, paymentStatus: "pending", expiresAt: { gt: now } },
      data: { ...decision.next, cancelledAt: now },
    });
    if (count === 0) return false;
    const payload: OrderCancelledPayload = {
      orderId, customerId: customer.id, couponCode: order.couponCode,
      items: order.lines.map(({ productId, quantity }) => ({ productId, quantity })),
    };
    await enqueueEvent(tx, ORDER_CANCELLED, { ...payload }, now);
    return true;
  });

  const fresh = (await getOrder(db, customer, orderId))!;
  if (won) return { ok: true, order: fresh, replayed: false };
  if (fresh.paymentStatus === "cancelled") return { ok: true, order: fresh, replayed: true };
  const again = decide(fresh, "cancel", now);
  return again.ok ? { ok: false, error: { code: "ORDER_NOT_CANCELLABLE", message: "The order changed; please try again" } } : again;
}
