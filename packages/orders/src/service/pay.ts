import { enqueueEvent, type PrismaClient } from "@fena/db";
import type { CatalogCustomer } from "@fena/catalog";
import { findPaymentAttempt, recordPaymentAttempt, type PaymentAttemptView, type SimulatedOutcome } from "@fena/payments";
import { decide, type TransitionErrorCode } from "../domain";
import { getOrder, type OrderView } from "./orders";

/** Published in the payment's transaction. Carries a snapshot so consumers never read orders.* (ADR-0001). */
export const PAYMENT_SUCCEEDED = "payment.succeeded";
export interface PaymentSucceededPayload {
  orderId: string;
  customer: { id: string; name: string; email: string };
  currency: "GBP" | "EUR";
  couponCode: string | null;
  lines: { productId: string; productName: string; quantity: number; netMinor: number }[];
  subtotalMinor: number;
  discountTotalMinor: number;
  vatTotalMinor: number;
  totalMinor: number;
  paidAt: string;
}

export interface PayCommand {
  id: string;
  outcome: SimulatedOutcome;
}

export type PayResult =
  | { ok: true; attempt: PaymentAttemptView; order: OrderView; replayed: boolean }
  | { ok: false; error: { code: TransitionErrorCode | "ORDER_NOT_FOUND" | "IDEMPOTENCY_CONFLICT"; message: string } };

const notFound = { ok: false, error: { code: "ORDER_NOT_FOUND", message: "Order not found" } } as const;

/**
 * ADR-0006: the client generates the attempt id. The same id for the same order and outcome is a
 * retry → return the original attempt; anything else reusing it → 409 (another customer's → 404).
 */
async function replayIfExists(db: PrismaClient, customer: CatalogCustomer, orderId: string, cmd: PayCommand): Promise<PayResult | null> {
  const existing = await findPaymentAttempt(db, cmd.id);
  if (!existing) return null;
  if (existing.customerId !== customer.id) return notFound;
  const outcome = cmd.outcome === "succeed" ? "succeeded" : "failed";
  if (existing.orderId !== orderId || existing.outcome !== outcome) {
    return { ok: false, error: { code: "IDEMPOTENCY_CONFLICT", message: "This attempt id was already used for a different payment" } };
  }
  const { customerId: _, ...attempt } = existing;
  return { ok: true, attempt, order: (await getOrder(db, customer, orderId))!, replayed: true };
}

/** ADR-0004: simulated payment. A failed attempt changes nothing; a successful one confirms the order. */
export async function payOrder(
  db: PrismaClient,
  customer: CatalogCustomer,
  orderId: string,
  cmd: PayCommand,
  now: Date = new Date(),
): Promise<PayResult> {
  const order = await getOrder(db, customer, orderId);
  if (!order) return notFound;
  const replay = await replayIfExists(db, customer, orderId, cmd);
  if (replay) return replay;

  const decision = decide(order, "pay", now);
  if (!decision.ok) return decision;

  let attempt: PaymentAttemptView;
  try {
    attempt = await db.$transaction(async (tx) => {
      const attempt = await recordPaymentAttempt(tx, {
        id: cmd.id, orderId, customerId: customer.id, outcome: cmd.outcome,
        amountMinor: order.totalMinor, currency: order.currency, now,
      });
      if (cmd.outcome === "succeed") {
        // Same guard as decide(), in SQL: if a concurrent payment or the expiry sweep changed the
        // order since we read it, 0 rows match and the whole transaction (attempt included) rolls back.
        const { count } = await tx.order.updateMany({
          where: { id: orderId, paymentStatus: "pending", expiresAt: { gt: now } },
          data: { ...decision.next, paidAt: now },
        });
        if (count === 0) throw new LostRace();
        const payload: PaymentSucceededPayload = {
          orderId,
          customer: { id: customer.id, name: customer.name, email: customer.email },
          currency: order.currency,
          couponCode: order.couponCode,
          lines: order.lines.map(({ productId, productName, quantity, netMinor }) => ({ productId, productName, quantity, netMinor })),
          subtotalMinor: order.subtotalMinor,
          discountTotalMinor: order.discountTotalMinor,
          vatTotalMinor: order.vatTotalMinor,
          totalMinor: order.totalMinor,
          paidAt: now.toISOString(),
        };
        await enqueueEvent(tx, PAYMENT_SUCCEEDED, { ...payload }, now);
      }
      return attempt;
    });
  } catch (err) {
    // A concurrent copy of this same request may have inserted the attempt first: return its result.
    const raced = await replayIfExists(db, customer, orderId, cmd);
    if (raced) return raced;
    if (err instanceof LostRace) {
      const fresh = (await getOrder(db, customer, orderId))!;
      const again = decide(fresh, "pay", now);
      if (!again.ok) return again;
    }
    throw err;
  }
  return { ok: true, attempt, order: (await getOrder(db, customer, orderId))!, replayed: false };
}

class LostRace extends Error {}
