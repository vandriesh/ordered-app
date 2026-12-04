import { releaseOrderReservation } from "@fena/catalog";
import { ORDER_EXPIRED, type OrderExpiredPayload } from "@fena/orders";
import type { HandlerRegistry } from "./relay";

/** Which module reacts to which event. The worker only wires them; the rules live in the modules. */
export const handlers: HandlerRegistry = {
  [ORDER_EXPIRED]: [
    {
      name: "catalog.releaseOrderReservation",
      handle: (tx, event) => releaseOrderReservation(tx, event.payload as OrderExpiredPayload),
    },
  ],
};
