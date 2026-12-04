/**
 * Demo order history (R-18): past orders for the seeded customers, so "My orders" isn't empty and both
 * sides of the refund window can be shown. Lives here, not in @fena/db, because it prices orders and
 * renders emails with the modules' own functions (no copied rules). Dev/test fixture only.
 *
 * - Agrees with the seeded counters (G-31): paid → completed, refunded → no longer completed, expired → abandoned.
 * - Dates are relative to the run and move on every run; ids are fixed, so re-running creates nothing new.
 * - History only: no stock changes, no outbox events (the effects happened "back then").
 */
import { findCustomerByEmail } from "@fena/catalog";
import type { PrismaClient } from "@fena/db";
import { deliverEmail } from "@fena/notifications";
import { orderSnapshot, PAYMENT_WINDOW_MS, quoteForCustomer } from "@fena/orders";
import { openRefund, processRefund, recordPaymentAttempt } from "@fena/payments";

type Outcome = "paid" | "refunded" | "expired";
interface PastOrder {
  n: number;
  email: string;
  ageDays: number;
  outcome: Outcome;
  items: { productId: string; quantity: number }[];
}

const DAY = 24 * 3_600_000;
const MINUTE = 60_000;

// n → fixed ids 5eed00nn-0000-4000-8000-000000000000 (order) and …-8001-… (payment attempt). The number
// is in the first 8 characters, so each order has its own short reference in the list and emails.
export const ORDER_HISTORY: PastOrder[] = [
  // Alice (2 completed): one refundable, one just past the 14-day window, one refunded last year.
  { n: 1, email: "alice@example.com", ageDays: 1, outcome: "paid", items: [{ productId: "prd_oak_desk", quantity: 1 }] },
  { n: 2, email: "alice@example.com", ageDays: 20, outcome: "paid", items: [{ productId: "prd_usb_cable", quantity: 2 }, { productId: "prd_desk_lamp", quantity: 1 }] },
  { n: 3, email: "alice@example.com", ageDays: 365, outcome: "refunded", items: [{ productId: "prd_monitor", quantity: 1 }] },
  // Dana (4 completed, the next paid order is the 5th → loyalty, ADR-0010): either side of the 14-day edge.
  { n: 4, email: "dana@example.com", ageDays: 1, outcome: "paid", items: [{ productId: "prd_headphones", quantity: 1 }] },
  { n: 5, email: "dana@example.com", ageDays: 13, outcome: "paid", items: [{ productId: "prd_linen_throw", quantity: 2 }] },
  { n: 6, email: "dana@example.com", ageDays: 15, outcome: "paid", items: [{ productId: "prd_usb_cable", quantity: 3 }] },
  { n: 7, email: "dana@example.com", ageDays: 335, outcome: "paid", items: [{ productId: "prd_oak_desk", quantity: 1 }, { productId: "prd_monitor", quantity: 2 }] },
  // Eoin (1 completed, 2 abandoned → one more expiry flags him, ADR-0010).
  { n: 8, email: "eoin@example.com", ageDays: 182, outcome: "paid", items: [{ productId: "prd_desk_lamp", quantity: 2 }] },
  { n: 9, email: "eoin@example.com", ageDays: 30, outcome: "expired", items: [{ productId: "prd_monitor", quantity: 1 }] },
  { n: 10, email: "eoin@example.com", ageDays: 7, outcome: "expired", items: [{ productId: "prd_headphones", quantity: 1 }] },
];

const fixedId = (group: string, n: number) => `5eed${String(n).padStart(4, "0")}-0000-4000-${group}-000000000000`;

const STATUS = {
  paid: { paymentStatus: "paid", orderStatus: "confirmed" },
  refunded: { paymentStatus: "refunded", orderStatus: "cancelled" },
  expired: { paymentStatus: "expired", orderStatus: "cancelled" },
} as const;

export async function seedOrderHistory(db: PrismaClient, now: Date = new Date()): Promise<number> {
  for (const past of ORDER_HISTORY) {
    const id = fixedId("8000", past.n);
    const customer = await findCustomerByEmail(db, past.email);
    if (!customer) throw new Error(`Seed history: unknown customer ${past.email}`);
    const priced = await quoteForCustomer(db, customer, { items: past.items });
    if (!priced.ok) throw new Error(`Seed history order ${past.n}: ${priced.error.code}`);
    const q = priced.quote;

    const createdAt = new Date(now.getTime() - past.ageDays * DAY);
    const paidAt = past.outcome === "expired" ? null : new Date(createdAt.getTime() + 2 * MINUTE);
    const refundRequestedAt = past.outcome === "refunded" ? new Date(paidAt!.getTime() + DAY) : null;
    const refundedAt = refundRequestedAt && new Date(refundRequestedAt.getTime() + 5 * MINUTE);

    await db.$transaction(async (tx) => {
      // Fixed ids: clear this order's records, then write them again with fresh dates.
      await tx.email.deleteMany({ where: { orderId: id } });
      await tx.refund.deleteMany({ where: { orderId: id } });
      await tx.paymentAttempt.deleteMany({ where: { orderId: id } });
      await tx.orderLine.deleteMany({ where: { orderId: id } });
      const data = {
        customerId: customer.id, currency: q.currency, deliveryCountry: customer.deliveryCountry, couponCode: null,
        subtotalMinor: q.subtotalMinor, discountTotalMinor: q.discountTotalMinor, vatTotalMinor: q.vatTotalMinor, totalMinor: q.totalMinor,
        ...STATUS[past.outcome],
        createdAt, expiresAt: new Date(createdAt.getTime() + PAYMENT_WINDOW_MS), paidAt, refundRequestedAt, refundedAt,
        lines: { create: q.lines },
      };
      const order = await tx.order.upsert({ where: { id }, create: { id, ...data }, update: data, include: { lines: { orderBy: { productId: "asc" } } } });
      if (!paidAt) return;

      await recordPaymentAttempt(tx, {
        id: fixedId("8001", past.n), orderId: id, customerId: customer.id, outcome: "succeed",
        amountMinor: q.totalMinor, currency: q.currency, now: paidAt,
      });
      const snapshot = orderSnapshot(order, customer);
      await deliverEmail(tx, "order_confirmation", snapshot, { attempt: 1, now: paidAt, simulateFailures: false });
      if (refundRequestedAt && refundedAt) {
        await openRefund(tx, { orderId: id, amountMinor: q.totalMinor, currency: q.currency, now: refundRequestedAt });
        await processRefund(tx, snapshot, { attempt: 1, now: refundedAt, simulateFailures: false });
        await deliverEmail(tx, "refund_confirmation", snapshot, { attempt: 1, now: refundedAt, simulateFailures: false });
      }
    });
  }
  return ORDER_HISTORY.length;
}
