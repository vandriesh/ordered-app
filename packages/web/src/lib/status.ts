import type { OrderStatus, PaymentStatus } from "@fena/contracts"

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  expired: "Expired",
  refund_pending: "Refund in progress",
  refunded: "Refunded",
}

export const ORDER_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
}

/** Shown on the order page so the customer can tell the two statuses apart (one is about money, one about delivery). */
export const PAYMENT_HINT: Record<PaymentStatus, string> = {
  pending: "We're waiting for your payment. You have 10 minutes from when the order was placed.",
  paid: "We've received your payment.",
  expired: "No payment arrived within 10 minutes, so nothing was charged.",
  refund_pending: "Your refund has been requested and is being processed.",
  refunded: "The full amount has been returned to you.",
}

export function orderHint(order: { orderStatus: OrderStatus; paymentStatus: PaymentStatus }): string {
  switch (order.orderStatus) {
    case "awaiting_payment":
      return "Your items are reserved and will be confirmed once you pay."
    case "confirmed":
      return order.paymentStatus === "refund_pending"
        ? "Still confirmed until the refund completes; then it will be cancelled."
        : "Your order is confirmed and will be delivered."
    case "cancelled":
      return "This order won't be delivered, and its items are back in stock."
  }
}

export const paymentBadgeVariant = (s: PaymentStatus) =>
  s === "paid" ? "default" : s === "expired" || s === "refunded" ? "destructive" : "secondary"

/** Statuses that change by themselves (expiry sweep, background refund), so the UI polls while it sees one (ADR-0009). */
export const isSettling = (s: PaymentStatus) => s === "pending" || s === "refund_pending"
