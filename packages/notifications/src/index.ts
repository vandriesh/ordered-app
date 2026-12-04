/**
 * Module: notifications — simulated email delivery (ADR-0003). Only this module reads or writes
 * notifications.* tables (ADR-0001). The Email table is the demo "Mailbox".
 */
import type { PrismaClient, Tx } from "@fena/db";
import { renderOrderConfirmation, type OrderConfirmationSnapshot } from "./render";

export * from "./render";

export interface EmailView {
  id: string;
  kind: "order_confirmation" | "refund_confirmation";
  to: string;
  subject: string;
  body: string;
  status: "pending" | "sent" | "dead";
  attempts: number;
  lastError: string | null;
  sentAt: Date | null;
  createdAt: Date;
}

export class EmailDeliveryError extends Error {}

/**
 * Stand-in for an email provider, with the deterministic demo failures of ADR-0003:
 * an odd total quantity fails the 1st attempt (the retry succeeds); a bounce@… address always fails.
 */
function simulateProvider(order: OrderConfirmationSnapshot, attempt: number): void {
  if (order.customer.email.startsWith("bounce@")) throw new EmailDeliveryError(`Simulated permanent failure: ${order.customer.email} bounces`);
  const quantity = order.lines.reduce((n, l) => n + l.quantity, 0);
  if (quantity % 2 === 1 && attempt === 1) throw new EmailDeliveryError("Simulated temporary failure (odd quantity, 1st attempt)");
}

const confirmationKey = (orderId: string) => `order_confirmation:${orderId}`;

/**
 * Sends the confirmation for one paid order. Idempotent through dedupeKey: one email per order,
 * however often the event is delivered. Throws on a (simulated) delivery failure so the relay retries.
 */
export async function deliverOrderConfirmation(
  tx: Tx,
  order: OrderConfirmationSnapshot,
  delivery: { attempt: number; now: Date; simulateFailures: boolean },
): Promise<void> {
  const dedupeKey = confirmationKey(order.orderId);
  if (await tx.email.findUnique({ where: { dedupeKey } })) return;
  const email = renderOrderConfirmation(order);
  if (delivery.simulateFailures) simulateProvider(order, delivery.attempt);
  await tx.email.create({
    data: {
      dedupeKey, kind: "order_confirmation", orderId: order.orderId, ...email,
      status: "sent", attempts: delivery.attempt, sentAt: delivery.now, createdAt: delivery.now,
    },
  });
}

/**
 * Called when the relay gives up: keep the email as "dead" with the last error, so the Mailbox shows
 * it failed and an operator can replay it. The order is not touched (R-14).
 */
export async function recordUndeliverableConfirmation(
  tx: Tx,
  order: OrderConfirmationSnapshot,
  failure: { attempts: number; error: string; now: Date },
): Promise<void> {
  const dedupeKey = confirmationKey(order.orderId);
  const data = { status: "dead" as const, attempts: failure.attempts, lastError: failure.error.slice(0, 2000) };
  await tx.email.upsert({
    where: { dedupeKey },
    update: data,
    create: { dedupeKey, kind: "order_confirmation", orderId: order.orderId, ...renderOrderConfirmation(order), ...data, createdAt: failure.now },
  });
}

/** The order's emails, oldest first. Callers scope the order to its customer first (ADR-0008). */
export async function listEmailsForOrder(db: PrismaClient | Tx, orderId: string): Promise<EmailView[]> {
  return db.email.findMany({
    where: { orderId },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, to: true, subject: true, body: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true },
  });
}
