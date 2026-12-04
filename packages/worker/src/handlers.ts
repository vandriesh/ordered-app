import { releaseOrderReservation, restock } from "@fena/catalog";
import { enqueueEvent } from "@fena/db";
import { deliverEmail, recordUndeliverableEmail, type EmailKind } from "@fena/notifications";
import {
  markOrderRefunded, ORDER_EXPIRED, PAYMENT_SUCCEEDED, REFUND_COMPLETED, REFUND_REQUESTED,
  type OrderExpiredPayload, type OrderSnapshot, type RefundCompletedPayload, type RefundRequestedPayload,
} from "@fena/orders";
import { processRefund } from "@fena/payments";
import type { EventHandler, HandlerRegistry } from "./relay";

export interface HandlerConfig {
  /** ADR-0003 demo failures (odd quantity, bounce@…). SIMULATE_FAILURES=off disables them. */
  simulateFailures: boolean;
}

/** Which module reacts to which event. The worker only wires them; the rules live in the modules. */
export function buildHandlers(config: HandlerConfig): HandlerRegistry {
  const email = (kind: EmailKind): EventHandler => ({
    name: `notifications.${kind}`,
    handle: (tx, event, ctx) => deliverEmail(tx, kind, event.payload as OrderSnapshot, { ...ctx, simulateFailures: config.simulateFailures }),
    onGiveUp: (tx, event, failure) => recordUndeliverableEmail(tx, kind, event.payload as OrderSnapshot, failure),
  });

  return {
    [ORDER_EXPIRED]: [
      {
        name: "catalog.releaseOrderReservation",
        handle: (tx, event) => releaseOrderReservation(tx, event.payload as OrderExpiredPayload),
      },
    ],
    [PAYMENT_SUCCEEDED]: [{ ...email("order_confirmation"), name: "notifications.sendOrderConfirmation" }],
    [REFUND_REQUESTED]: [
      {
        name: "payments.processRefund",
        async handle(tx, event, ctx) {
          const request = event.payload as RefundRequestedPayload;
          if (await processRefund(tx, request, { ...ctx, simulateFailures: config.simulateFailures })) {
            const completed: RefundCompletedPayload = { ...request, refundedAt: ctx.now.toISOString() };
            await enqueueEvent(tx, REFUND_COMPLETED, { ...completed }, ctx.now);
          }
        },
      },
    ],
    [REFUND_COMPLETED]: [
      { name: "orders.markRefunded", handle: (tx, event, ctx) => markOrderRefunded(tx, (event.payload as RefundCompletedPayload).orderId, ctx.now) },
      { name: "catalog.restock", handle: (tx, event) => restock(tx, (event.payload as RefundCompletedPayload).lines) },
      email("refund_confirmation"),
    ],
  };
}
