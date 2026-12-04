/**
 * ADR-0004: the only place that lists which order/payment transitions are allowed.
 * The API, the worker and the UI ("available actions", R-18) all ask this function.
 * Pure: the database repeats the same guard in its conditional UPDATE, so races can't break it.
 */
export type PaymentStatus = "pending" | "paid" | "expired" | "refund_pending" | "refunded";
export type OrderStatus = "awaiting_payment" | "confirmed" | "cancelled";

export interface OrderState {
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  expiresAt: Date;
}

export type OrderAction = "pay" | "expire";

export type TransitionErrorCode = "ORDER_EXPIRED" | "ORDER_ALREADY_PAID" | "ORDER_NOT_PAYABLE" | "ORDER_NOT_EXPIRABLE";

export type Decision =
  | { ok: true; next: Pick<OrderState, "paymentStatus" | "orderStatus"> }
  | { ok: false; error: { code: TransitionErrorCode; message: string } };

/** Pay and expire are complementary: before expiresAt only pay is possible, from expiresAt on only expire. */
const windowClosed = (order: OrderState, now: Date) => now.getTime() >= order.expiresAt.getTime();

export function decide(order: OrderState, action: OrderAction, now: Date): Decision {
  return action === "pay" ? decidePay(order, now) : decideExpire(order, now);
}

function decideExpire(order: OrderState, now: Date): Decision {
  if (order.paymentStatus !== "pending" || !windowClosed(order, now)) {
    return { ok: false, error: { code: "ORDER_NOT_EXPIRABLE", message: "Only an unpaid order past its payment window can expire" } };
  }
  return { ok: true, next: { paymentStatus: "expired", orderStatus: "cancelled" } };
}

function decidePay(order: OrderState, now: Date): Decision {
  if (order.paymentStatus === "expired") {
    return { ok: false, error: { code: "ORDER_EXPIRED", message: "The payment window for this order has closed" } };
  }
  if (order.paymentStatus !== "pending") {
    return { ok: false, error: { code: "ORDER_ALREADY_PAID", message: "This order has already been paid" } };
  }
  if (windowClosed(order, now)) {
    return { ok: false, error: { code: "ORDER_EXPIRED", message: "The payment window for this order has closed" } };
  }
  return { ok: true, next: { paymentStatus: "paid", orderStatus: "confirmed" } };
}

/** Actions the customer may take; "expire" is the system's, so it's never offered. */
const CUSTOMER_ACTIONS = ["pay"] as const satisfies OrderAction[];
export type CustomerAction = (typeof CUSTOMER_ACTIONS)[number];

export function availableActions(order: OrderState, now: Date): CustomerAction[] {
  return CUSTOMER_ACTIONS.filter((action) => decide(order, action, now).ok);
}
