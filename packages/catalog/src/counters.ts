/**
 * ADR-0010: customer counters and the two rules that read them. Called only from relay handlers,
 * once per event (infra.ProcessedEvent), inside the relay's transaction.
 *
 * Each function changes the counter with an atomic UPDATE … RETURNING. That row lock is held until
 * the transaction commits, so events for one customer processed at the same time are applied one
 * after another, and each sees the count its own change produced.
 */
import { enqueueEvent, type PrismaClient, type Tx } from "@fena/db";
import { DEFAULT_RULES, isRisky, loyaltyThresholdsReached, type CustomerRules } from "./rules/customer-rules";

export const LOYALTY_COUPON_ISSUED = "loyalty.coupon_issued";
export const CUSTOMER_RISK_FLAGGED = "customer.risk_flagged";

type Counts = { id: string; completedOrdersCount: number; abandonedOrdersCount: number; riskFlagged: boolean };
const COUNTS = { id: true, completedOrdersCount: true, abandonedOrdersCount: true, riskFlagged: true } as const;

const loyaltyKey = (customerId: string, threshold: number) => `loyalty:${customerId}:${threshold}`;

/** payment.succeeded: one more completed order; its coupon (if any) is now used up (G-12). */
export async function recordOrderCompleted(
  tx: Tx,
  order: { orderId: string; customerId: string },
  now: Date,
  rules: CustomerRules = DEFAULT_RULES,
): Promise<void> {
  await tx.discountCoupon.updateMany({
    where: { reservedByOrderId: order.orderId, usedByOrderId: null },
    data: { usedByOrderId: order.orderId },
  });
  const counts = await tx.customer.update({
    where: { id: order.customerId }, data: { completedOrdersCount: { increment: 1 } }, select: COUNTS,
  });
  for (const threshold of loyaltyThresholdsReached(counts.completedOrdersCount, rules)) {
    await grantLoyaltyCoupon(tx, counts.id, threshold, now, rules);
  }
  await checkRisk(tx, counts, now, rules);
}

/** order.expired or order.cancelled: one more abandoned order. */
export async function recordOrderAbandoned(
  tx: Tx,
  order: { customerId: string },
  now: Date,
  rules: CustomerRules = DEFAULT_RULES,
): Promise<void> {
  const counts = await tx.customer.update({
    where: { id: order.customerId }, data: { abandonedOrdersCount: { increment: 1 } }, select: COUNTS,
  });
  await checkRisk(tx, counts, now, rules);
}

/**
 * refund.completed: the order no longer counts as completed. Loyalty coupons for thresholds now
 * above the count are revoked unless a paid order already used them. A coupon reserved by an
 * unpaid order is revoked too; that order keeps the discount it was quoted (decision b, step 6).
 */
export async function recordOrderRefunded(
  tx: Tx,
  order: { customerId: string },
  now: Date,
  rules: CustomerRules = DEFAULT_RULES,
): Promise<void> {
  const counts = await tx.customer.update({
    where: { id: order.customerId }, data: { completedOrdersCount: { decrement: 1 } }, select: COUNTS,
  });
  const kept = new Set(loyaltyThresholdsReached(counts.completedOrdersCount, rules).map((t) => loyaltyKey(counts.id, t)));
  await tx.discountCoupon.updateMany({
    where: { customerId: counts.id, source: "loyalty", usedByOrderId: null, expired: false, loyaltyKey: { notIn: [...kept] } },
    data: { expired: true },
  });
  await checkRisk(tx, counts, now, rules);
}

/**
 * Issues the coupon for a threshold once (unique loyaltyKey). If it was revoked by a refund and is
 * still unused, reaching the threshold again gives it back.
 */
async function grantLoyaltyCoupon(tx: Tx, customerId: string, threshold: number, now: Date, rules: CustomerRules) {
  const key = loyaltyKey(customerId, threshold);
  const existing = await tx.discountCoupon.findUnique({ where: { loyaltyKey: key } });
  if (existing) {
    if (existing.expired && !existing.usedByOrderId) {
      await tx.discountCoupon.update({ where: { id: existing.id }, data: { expired: false } });
    }
    return;
  }
  const code = `LOYALTY${threshold}`;
  await tx.discountCoupon.create({
    data: { customerId, code, discountPercentage: rules.loyaltyPercent, category: null, source: "loyalty", loyaltyKey: key },
  });
  await enqueueEvent(tx, LOYALTY_COUPON_ISSUED, { customerId, code, discountPercentage: rules.loyaltyPercent, threshold }, now);
}

/** Flag only, never block, never clear automatically: a person reviews it (decision c, step 6). */
async function checkRisk(tx: Tx, counts: Counts, now: Date, rules: CustomerRules) {
  if (counts.riskFlagged) return;
  if (!isRisky({ completed: counts.completedOrdersCount, abandoned: counts.abandonedOrdersCount }, rules)) return;
  const { count } = await tx.customer.updateMany({ where: { id: counts.id, riskFlagged: false }, data: { riskFlagged: true } });
  if (count === 1) {
    await enqueueEvent(tx, CUSTOMER_RISK_FLAGGED, {
      customerId: counts.id, completed: counts.completedOrdersCount, abandoned: counts.abandonedOrdersCount,
    }, now);
  }
}

export interface RiskAlert {
  name: string;
  email: string;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
}

/** Demo "Alerts" view: customers flagged for review. Not customer-scoped (no auth, G-17). */
export async function listRiskAlerts(db: PrismaClient): Promise<RiskAlert[]> {
  return db.customer.findMany({
    where: { riskFlagged: true },
    orderBy: { name: "asc" },
    select: { name: true, email: true, completedOrdersCount: true, abandonedOrdersCount: true },
  });
}
