import {
  DEFAULT_RULES, recordOrderAbandoned, recordOrderCompleted, recordOrderRefunded, releaseOrderReservation, restock,
  type CustomerRules,
} from "@fena/catalog";
import { enqueueEvent } from "@fena/db";
import { deliverEmail, recordUndeliverableEmail, type EmailKind } from "@fena/notifications";
import {
  markOrderRefunded, markRefundFailed as markOrderRefundFailed, ORDER_CANCELLED, ORDER_EXPIRED, PAYMENT_SUCCEEDED, REFUND_COMPLETED, REFUND_REQUESTED,
  type OrderExpiredPayload, type OrderSnapshot, type PaymentSucceededPayload, type RefundCompletedPayload, type RefundRequestedPayload,
} from "@fena/orders";
import { markRefundFailed as markPaymentRefundFailed, processRefund } from "@fena/payments";
import type { EventHandler, HandlerRegistry } from "./relay";

export interface HandlerConfig {
  /** ADR-0003 demo email failures (bounce@…, the Dev button "Pay, email fails 1st try"). SIMULATE_FAILURES=off disables them. */
  simulateFailures: boolean;
  /** ADR-0010 loyalty and risk thresholds (LOYALTY_EVERY, LOYALTY_PERCENT, RISK_RATIO, RISK_MIN_ORDERS). */
  rules?: CustomerRules;
}

/** Which module reacts to which event. The worker only wires them; the rules live in the modules. */
export function buildHandlers(config: HandlerConfig): HandlerRegistry {
  const rules = config.rules ?? DEFAULT_RULES;
  const email = (kind: EmailKind): EventHandler => ({
    name: `notifications.${kind}`,
    handle: (tx, event, ctx) =>
      deliverEmail(tx, kind, event.payload as OrderSnapshot, {
        ...ctx, simulateFailures: config.simulateFailures, demoFailsOnce: (event.payload as PaymentSucceededPayload).demoEmailFailsOnce === true,
      }),
    onGiveUp: (tx, event, failure) => recordUndeliverableEmail(tx, kind, event.payload as OrderSnapshot, failure),
  });

  // An unpaid order that ends, by expiry or by the customer cancelling it (G-24): give back what it held.
  const unpaidOrderEnded: EventHandler[] = [
    {
      name: "catalog.releaseOrderReservation",
      handle: (tx, event) => releaseOrderReservation(tx, event.payload as OrderExpiredPayload),
    },
    {
      name: "catalog.recordOrderAbandoned",
      handle: (tx, event, ctx) => recordOrderAbandoned(tx, event.payload as OrderExpiredPayload, ctx.now, rules),
    },
  ];

  return {
    [ORDER_EXPIRED]: unpaidOrderEnded,
    [ORDER_CANCELLED]: unpaidOrderEnded,
    [PAYMENT_SUCCEEDED]: [
      {
        name: "catalog.recordOrderCompleted",
        handle(tx, event, ctx) {
          const paid = event.payload as OrderSnapshot;
          return recordOrderCompleted(tx, { orderId: paid.orderId, customerId: paid.customer.id }, ctx.now, rules);
        },
      },
      { ...email("order_confirmation"), name: "notifications.sendOrderConfirmation" },
    ],
    [REFUND_REQUESTED]: [
      {
        name: "payments.processRefund",
        async handle(tx, event, ctx) {
          const request = event.payload as RefundRequestedPayload;
          if (await processRefund(tx, request, ctx)) {
            const completed: RefundCompletedPayload = { ...request, refundedAt: ctx.now.toISOString() };
            await enqueueEvent(tx, REFUND_COMPLETED, { ...completed }, ctx.now);
          }
        },
        // A dead refund must not look like "in progress" forever: the refund and the order are marked, and
        // staff see it on the Alerts page. Nothing is undone, since the money may have gone out.
        async onGiveUp(tx, event, failure) {
          const { orderId } = event.payload as RefundRequestedPayload;
          await markPaymentRefundFailed(tx, orderId, failure.now);
          await markOrderRefundFailed(tx, orderId, failure.now);
        },
      },
    ],
    [REFUND_COMPLETED]: [
      { name: "orders.markRefunded", handle: (tx, event, ctx) => markOrderRefunded(tx, (event.payload as RefundCompletedPayload).orderId, ctx.now) },
      { name: "catalog.restock", handle: (tx, event) => restock(tx, (event.payload as RefundCompletedPayload).lines) },
      {
        name: "catalog.recordOrderRefunded",
        handle: (tx, event, ctx) => recordOrderRefunded(tx, { customerId: (event.payload as RefundCompletedPayload).customer.id }, ctx.now, rules),
      },
      email("refund_confirmation"),
    ],
  };
}
