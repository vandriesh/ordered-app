/**
 * ADR-0004: the only place that lists which order/payment transitions are allowed.
 * The API, the worker and the UI ("available actions", R-18) all ask this function.
 * Pure: the database repeats the same guard in its conditional UPDATE, so races can't break it.
 */
export type PaymentStatus = "pending" | "paid" | "expired" | "cancelled" | "refund_pending" | "refunded";
export type OrderStatus = "awaiting_payment" | "confirmed" | "cancelled";

export interface OrderState {
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  expiresAt: Date;
  /** Starts the refund window. */
  paidAt: Date | null;
}

export type OrderAction = "pay" | "cancel" | "expire" | "refund" | "complete_refund";

export type TransitionErrorCode =
  | "ORDER_EXPIRED" | "ORDER_ALREADY_PAID" | "ORDER_CANCELLED" | "ORDER_NOT_PAYABLE" | "ORDER_NOT_EXPIRABLE" | "ORDER_NOT_CANCELLABLE"
  | "ORDER_NOT_REFUNDABLE" | "REFUND_WINDOW_CLOSED" | "NO_REFUND_IN_PROGRESS";

export interface Policy {
  /** How long after payment a refund may be requested (G-29). */
  refundWindowMs: number;
}

export const DEFAULT_POLICY: Policy = { refundWindowMs: 14 * 24 * 60 * 60 * 1000 };

export type Decision =
  | { ok: true; next: Pick<OrderState, "paymentStatus" | "orderStatus"> }
  | { ok: false; error: { code: TransitionErrorCode; message: string } };

/** Pay and expire are complementary: before expiresAt only pay is possible, from expiresAt on only expire. */
const windowClosed = (order: OrderState, now: Date) => now.getTime() >= order.expiresAt.getTime();

export function decide(order: OrderState, action: OrderAction, now: Date, policy: Policy = DEFAULT_POLICY): Decision {
  switch (action) {
    case "pay": return decidePay(order, now);
    case "cancel": return decideCancel(order, now);
    case "expire": return decideExpire(order, now);
    case "refund": return decideRefund(order, now, policy);
    case "complete_refund": return decideCompleteRefund(order);
  }
}

/** Run by the worker when the (simulated) provider confirms the refund. */
function decideCompleteRefund(order: OrderState): Decision {
  if (order.paymentStatus !== "refund_pending") {
    return { ok: false, error: { code: "NO_REFUND_IN_PROGRESS", message: "This order has no refund in progress" } };
  }
  return { ok: true, next: { paymentStatus: "refunded", orderStatus: "cancelled" } };
}

function decideRefund(order: OrderState, now: Date, policy: Policy): Decision {
  if (order.paymentStatus !== "paid" || !order.paidAt) {
    return { ok: false, error: { code: "ORDER_NOT_REFUNDABLE", message: "Only a paid order can be refunded" } };
  }
  if (now.getTime() >= refundableUntil(order, policy)!.getTime()) {
    return { ok: false, error: { code: "REFUND_WINDOW_CLOSED", message: "The refund window for this order has closed" } };
  }
  return { ok: true, next: { paymentStatus: "refund_pending", orderStatus: "confirmed" } };
}

function decideExpire(order: OrderState, now: Date): Decision {
  if (order.paymentStatus !== "pending" || !windowClosed(order, now)) {
    return { ok: false, error: { code: "ORDER_NOT_EXPIRABLE", message: "Only an unpaid order past its payment window can expire" } };
  }
  return { ok: true, next: { paymentStatus: "expired", orderStatus: "cancelled" } };
}

/**
 * G-24: the customer gives up an unpaid order before its window closes. Same guard as pay, so pay
 * and cancel can't both win; from expiresAt on the sweep expires it instead. Releases what the
 * order held (stock, coupon) like an expiry does.
 */
function decideCancel(order: OrderState, now: Date): Decision {
  if (order.paymentStatus !== "pending" || windowClosed(order, now)) {
    return { ok: false, error: { code: "ORDER_NOT_CANCELLABLE", message: "Only an unpaid order within its payment window can be cancelled" } };
  }
  return { ok: true, next: { paymentStatus: "cancelled", orderStatus: "cancelled" } };
}

function decidePay(order: OrderState, now: Date): Decision {
  if (order.paymentStatus === "expired") {
    return { ok: false, error: { code: "ORDER_EXPIRED", message: "The payment window for this order has closed" } };
  }
  if (order.paymentStatus === "cancelled") {
    return { ok: false, error: { code: "ORDER_CANCELLED", message: "This order was cancelled" } };
  }
  if (order.paymentStatus !== "pending") {
    return { ok: false, error: { code: "ORDER_ALREADY_PAID", message: "This order has already been paid" } };
  }
  if (windowClosed(order, now)) {
    return { ok: false, error: { code: "ORDER_EXPIRED", message: "The payment window for this order has closed" } };
  }
  return { ok: true, next: { paymentStatus: "paid", orderStatus: "confirmed" } };
}

/** First moment a refund is refused (exclusive end of the window); null if the order was never paid. */
export function refundableUntil(order: Pick<OrderState, "paidAt">, policy: Policy = DEFAULT_POLICY): Date | null {
  return order.paidAt ? new Date(order.paidAt.getTime() + policy.refundWindowMs) : null;
}

/** Actions the customer may take; "expire" and "complete_refund" are the system's, so they're never offered. */
const CUSTOMER_ACTIONS = ["pay", "cancel", "refund"] as const satisfies OrderAction[];
export type CustomerAction = (typeof CUSTOMER_ACTIONS)[number];

export function availableActions(order: OrderState, now: Date, policy: Policy = DEFAULT_POLICY): CustomerAction[] {
  return CUSTOMER_ACTIONS.filter((action) => decide(order, action, now, policy).ok);
}
