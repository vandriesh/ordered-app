import { releaseOrderReservation } from "@fena/catalog";
import { deliverOrderConfirmation, recordUndeliverableConfirmation } from "@fena/notifications";
import { ORDER_EXPIRED, PAYMENT_SUCCEEDED, type OrderExpiredPayload, type PaymentSucceededPayload } from "@fena/orders";
import type { HandlerRegistry } from "./relay";

export interface HandlerConfig {
  /** ADR-0003 demo failures (odd quantity, bounce@…). SIMULATE_FAILURES=off disables them. */
  simulateFailures: boolean;
}

/** Which module reacts to which event. The worker only wires them; the rules live in the modules. */
export function buildHandlers(config: HandlerConfig): HandlerRegistry {
  return {
    [ORDER_EXPIRED]: [
      {
        name: "catalog.releaseOrderReservation",
        handle: (tx, event) => releaseOrderReservation(tx, event.payload as OrderExpiredPayload),
      },
    ],
    [PAYMENT_SUCCEEDED]: [
      {
        name: "notifications.sendOrderConfirmation",
        handle: (tx, event, ctx) => deliverOrderConfirmation(tx, event.payload as PaymentSucceededPayload, { ...ctx, simulateFailures: config.simulateFailures }),
        onGiveUp: (tx, event, failure) => recordUndeliverableConfirmation(tx, event.payload as PaymentSucceededPayload, failure),
      },
    ],
  };
}
