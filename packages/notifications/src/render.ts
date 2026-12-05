/**
 * Confirmation email content (R-12). Pure: built only from the snapshot carried by the
 * payment.succeeded event, so this module never reads another module's tables (ADR-0001).
 */
export interface OrderConfirmationSnapshot {
  orderId: string;
  customer: { name: string; email: string };
  currency: "GBP" | "EUR";
  couponCode: string | null;
  lines: { productName: string; quantity: number; netMinor: number }[];
  subtotalMinor: number;
  discountTotalMinor: number;
  vatTotalMinor: number;
  totalMinor: number;
}

/** Where the email can point the customer; the base URL is deployment config (WEB_BASE_URL). */
export interface EmailLinks {
  orderUrl?: string;
}

export interface RenderedEmail {
  to: string;
  subject: string;
  body: string;
}

const SYMBOL = { GBP: "£", EUR: "€" } as const;

function money(minor: number, currency: "GBP" | "EUR"): string {
  const sign = minor < 0 ? "−" : "";
  const abs = Math.abs(minor);
  return `${sign}${SYMBOL[currency]}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function renderOrderConfirmation(o: OrderConfirmationSnapshot, links: EmailLinks = {}): RenderedEmail {
  const ref = o.orderId.slice(0, 8);
  const m = (minor: number) => money(minor, o.currency);
  const body = [
    `Hi ${o.customer.name},`,
    "",
    `Thank you for your payment. Your order ${ref} is confirmed.`,
    "",
    ...o.lines.map((l) => `${l.productName} × ${l.quantity}: ${m(l.netMinor)}`),
    "",
    `Subtotal: ${m(o.subtotalMinor)}`,
    ...(o.discountTotalMinor > 0 ? [`Discount (${o.couponCode}): ${m(-o.discountTotalMinor)}`] : []),
    `VAT: ${m(o.vatTotalMinor)}`,
    `Total paid: ${m(o.totalMinor)}`,
    "",
    `Order reference: ${o.orderId}`,
    ...(links.orderUrl ? [`View your order: ${links.orderUrl}`] : []),
  ];
  return { to: o.customer.email, subject: `Your order ${ref} is confirmed`, body: body.join("\n") };
}

/** Refund confirmation (G-27, a cheap extra): sent once the refund has completed. */
export function renderRefundConfirmation(o: OrderConfirmationSnapshot, links: EmailLinks = {}): RenderedEmail {
  const ref = o.orderId.slice(0, 8);
  const m = (minor: number) => money(minor, o.currency);
  const body = [
    `Hi ${o.customer.name},`,
    "",
    `We've refunded your order ${ref} in full.`,
    "",
    ...o.lines.map((l) => `${l.productName} × ${l.quantity}`),
    "",
    `Amount refunded: ${m(o.totalMinor)}`,
    "It can take a few days to show on your statement.",
    "",
    `Order reference: ${o.orderId}`,
    ...(links.orderUrl ? [`View your order: ${links.orderUrl}`] : []),
  ];
  return { to: o.customer.email, subject: `Your refund for order ${ref}`, body: body.join("\n") };
}
