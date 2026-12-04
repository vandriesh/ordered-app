import type { CatalogCustomer } from "@fena/catalog";
import type { OrderView } from "./orders";

/**
 * What other modules need to know about an order, carried inside its events so they never read
 * orders.* tables (ADR-0001): payment.succeeded, refund.requested, refund.completed.
 */
export interface OrderSnapshot {
  orderId: string;
  customer: { id: string; name: string; email: string };
  currency: "GBP" | "EUR";
  couponCode: string | null;
  lines: { productId: string; productName: string; quantity: number; netMinor: number }[];
  subtotalMinor: number;
  discountTotalMinor: number;
  vatTotalMinor: number;
  totalMinor: number;
}

export function orderSnapshot(order: OrderView, customer: Pick<CatalogCustomer, "id" | "name" | "email">): OrderSnapshot {
  return {
    orderId: order.id,
    customer: { id: customer.id, name: customer.name, email: customer.email },
    currency: order.currency,
    couponCode: order.couponCode,
    lines: order.lines.map(({ productId, productName, quantity, netMinor }) => ({ productId, productName, quantity, netMinor })),
    subtotalMinor: order.subtotalMinor,
    discountTotalMinor: order.discountTotalMinor,
    vatTotalMinor: order.vatTotalMinor,
    totalMinor: order.totalMinor,
  };
}
