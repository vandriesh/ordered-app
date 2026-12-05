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

export const paymentBadgeVariant = (s: PaymentStatus) =>
  s === "paid" ? "default" : s === "expired" || s === "refunded" ? "destructive" : "secondary"

/** Statuses that change by themselves (expiry sweep, background refund), so the UI polls while it sees one (ADR-0009). */
export const isSettling = (s: PaymentStatus) => s === "pending" || s === "refund_pending"
