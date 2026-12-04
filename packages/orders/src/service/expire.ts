import { enqueueEvent, type PrismaClient } from "@fena/db";
import { decide } from "../domain";

/** Published when an unpaid order expires. Consumers release what the order held (stock, coupon). */
export const ORDER_EXPIRED = "order.expired";
export interface OrderExpiredPayload {
  orderId: string;
  customerId: string;
  couponCode: string | null;
  items: { productId: string; quantity: number }[];
}

/**
 * ADR-0003 sweep: expires every unpaid order whose payment window has closed, and writes one
 * order.expired event per order in the same transaction. The UPDATE is the SQL form of
 * decide(order, "expire"): a second worker running it at once matches no rows, so nothing is
 * expired (or released) twice. Returns how many orders it expired.
 */
export async function expireOverdueOrders(db: PrismaClient, now: Date): Promise<number> {
  const expired = decide({ paymentStatus: "pending", orderStatus: "awaiting_payment", expiresAt: now, paidAt: null }, "expire", now);
  if (!expired.ok) throw new Error("unreachable: a pending order at its expiresAt is expirable");
  return db.$transaction(async (tx) => {
    const orders = await tx.order.updateManyAndReturn({
      where: { paymentStatus: "pending", expiresAt: { lte: now } },
      data: expired.next,
      select: { id: true, customerId: true, couponCode: true },
    });
    const lines = await tx.orderLine.findMany({
      where: { orderId: { in: orders.map((o) => o.id) } },
      select: { orderId: true, productId: true, quantity: true },
      orderBy: { productId: "asc" },
    });
    for (const o of orders) {
      const items = lines.filter((l) => l.orderId === o.id).map(({ productId, quantity }) => ({ productId, quantity }));
      const payload: OrderExpiredPayload = { orderId: o.id, customerId: o.customerId, couponCode: o.couponCode, items };
      await enqueueEvent(tx, ORDER_EXPIRED, { ...payload }, now);
    }
    return orders.length;
  });
}
