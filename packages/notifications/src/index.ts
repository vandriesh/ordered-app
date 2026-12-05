/**
 * Module: notifications — simulated email delivery (ADR-0003). Only this module reads or writes
 * notifications.* tables (ADR-0001). The Email table is the demo "Mailbox".
 */
import type { PrismaClient, Tx } from "@fena/db";
import { renderOrderConfirmation, renderRefundConfirmation, type EmailLinks, type OrderConfirmationSnapshot, type RenderedEmail } from "./render";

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

export type EmailKind = "order_confirmation" | "refund_confirmation";

const RENDERERS: Record<EmailKind, (o: OrderConfirmationSnapshot, links: EmailLinks) => RenderedEmail> = {
  order_confirmation: renderOrderConfirmation,
  refund_confirmation: renderRefundConfirmation,
};

/** The web app's address, for links in emails. Deployment config; the local default is the Vite dev server. */
const WEB_BASE_URL = (process.env.WEB_BASE_URL ?? "http://localhost:5173").replace(/\/$/, "");
const RENDER: Record<EmailKind, (o: OrderConfirmationSnapshot) => RenderedEmail> = {
  order_confirmation: (o) => RENDERERS.order_confirmation(o, { orderUrl: `${WEB_BASE_URL}/orders/${o.orderId}` }),
  refund_confirmation: (o) => RENDERERS.refund_confirmation(o, { orderUrl: `${WEB_BASE_URL}/orders/${o.orderId}` }),
};

/** One email of each kind per order, however often the event is delivered. */
const dedupeKey = (kind: EmailKind, orderId: string) => `${kind}:${orderId}`;

/**
 * Sends one email about an order. Idempotent through dedupeKey. Throws on a (simulated) delivery
 * failure so the relay retries.
 */
export async function deliverEmail(
  tx: Tx,
  kind: EmailKind,
  order: OrderConfirmationSnapshot,
  delivery: { attempt: number; now: Date; simulateFailures: boolean },
): Promise<void> {
  const key = dedupeKey(kind, order.orderId);
  if (await tx.email.findUnique({ where: { dedupeKey: key } })) return;
  const email = RENDER[kind](order);
  if (delivery.simulateFailures) simulateProvider(order, delivery.attempt);
  await tx.email.create({
    data: {
      dedupeKey: key, kind, orderId: order.orderId, ...email,
      status: "sent", attempts: delivery.attempt, sentAt: delivery.now, createdAt: delivery.now,
    },
  });
}

/**
 * Called when the relay gives up: keep the email as "dead" with the last error, so the Mailbox shows
 * it failed and an operator can replay it. The order is not touched (R-14).
 */
export async function recordUndeliverableEmail(
  tx: Tx,
  kind: EmailKind,
  order: OrderConfirmationSnapshot,
  failure: { attempts: number; error: string; now: Date },
): Promise<void> {
  const key = dedupeKey(kind, order.orderId);
  const data = { status: "dead" as const, attempts: failure.attempts, lastError: failure.error.slice(0, 2000) };
  await tx.email.upsert({
    where: { dedupeKey: key },
    update: data,
    create: { dedupeKey: key, kind, orderId: order.orderId, ...RENDER[kind](order), ...data, createdAt: failure.now },
  });
}

export const deliverOrderConfirmation = (tx: Tx, order: OrderConfirmationSnapshot, delivery: Parameters<typeof deliverEmail>[3]) =>
  deliverEmail(tx, "order_confirmation", order, delivery);
export const recordUndeliverableConfirmation = (tx: Tx, order: OrderConfirmationSnapshot, failure: Parameters<typeof recordUndeliverableEmail>[3]) =>
  recordUndeliverableEmail(tx, "order_confirmation", order, failure);

/** The order's emails, oldest first. Callers scope the order to its customer first (ADR-0008). */
export async function listEmailsForOrder(db: PrismaClient | Tx, orderId: string): Promise<EmailView[]> {
  return db.email.findMany({
    where: { orderId },
    orderBy: { createdAt: "asc" },
    select: { id: true, kind: true, to: true, subject: true, body: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true },
  });
}
