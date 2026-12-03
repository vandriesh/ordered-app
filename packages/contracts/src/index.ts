/**
 * API shapes shared by web and orders-api (ADR-0009). zod checks *shape*; business limits
 * (quantity 1–99, ≤ 50 lines, …) live in @fena/orders/domain so there is one source of truth.
 */
import { z } from "zod";

export const QuoteRequest = z.object({
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number() })),
  couponCode: z.string().trim().min(1).nullish(),
});
export type QuoteRequest = z.infer<typeof QuoteRequest>;

/** The client generates the order id so a retried request can't create a second order (ADR-0006). */
export const CreateOrderRequest = QuoteRequest.extend({ id: z.uuid() });
export type CreateOrderRequest = z.infer<typeof CreateOrderRequest>;

export const OrderIdParams = z.object({ id: z.uuid() });
