import type { OrderDto, OrderStatus, PaymentStatus } from "@fena/contracts"

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  expired: "Expired",
  cancelled: "Cancelled",
  refund_pending: "Refund in progress",
  refunded: "Refunded",
}

export const ORDER_LABEL: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
}

export const paymentBadgeVariant = (s: PaymentStatus) =>
  s === "paid" ? "default" : s === "expired" || s === "cancelled" || s === "refunded" ? "destructive" : "secondary"

/** The badge text: a refund the worker gave up on reads "Refund delayed", not "in progress". */
export const paymentLabel = (o: Pick<OrderDto, "paymentStatus" | "refundFailedAt">) =>
  o.paymentStatus === "refund_pending" && o.refundFailedAt ? "Refund delayed" : PAYMENT_LABEL[o.paymentStatus]

/**
 * Orders whose status changes by itself (expiry sweep, background refund), so the UI polls while it sees
 * one (ADR-0009). A refund that gave up only changes when a person acts, so polling stops.
 */
export const isSettling = (o: Pick<OrderDto, "paymentStatus" | "refundFailedAt">) =>
  o.paymentStatus === "pending" || (o.paymentStatus === "refund_pending" && !o.refundFailedAt)

/** Was the order ever paid? Only then were emails sent (confirmation, refund). */
export const wasPaid = (o: Pick<OrderDto, "paymentStatus">) =>
  o.paymentStatus !== "pending" && o.paymentStatus !== "expired" && o.paymentStatus !== "cancelled"
