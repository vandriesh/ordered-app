/**
 * API shapes shared by web and orders-api (ADR-0009). zod checks *shape*; business limits
 * (quantity 1–99, ≤ 50 lines, …) live in the orders module's domain/ folder so there is one source of truth.
 */
import { z } from "zod";

export const QuoteRequest = z.object({
  items: z.array(z.object({ productId: z.string().min(1), quantity: z.number() })),
  couponCode: z.string().trim().min(1).nullish(),
});
export type QuoteRequest = z.infer<typeof QuoteRequest>;

/**
 * The client generates the order id so a retried request can't create a second order (ADR-0006).
 * `expected` is the preview total the customer saw; the response says whether the real total differs (ADR-0011).
 */
export const CreateOrderRequest = QuoteRequest.extend({
  id: z.uuid(),
  expected: z.object({ totalMinor: z.number().int().nonnegative(), currency: z.enum(["GBP", "EUR"]) }).optional(),
});
export type CreateOrderRequest = z.infer<typeof CreateOrderRequest>;

export const OrderIdParams = z.object({ id: z.uuid() });

/** GET /orders: newest first, keyset-paged (R-18). */
export const ListOrdersQuery = z.object({
  createdFrom: z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListOrdersQuery = z.infer<typeof ListOrdersQuery>;

// ---- Response shapes (JSON as sent by orders-api; dates are ISO strings) ----

export type Currency = "GBP" | "EUR";
export type Country = "GB" | "IE";
export type Category = "furniture" | "electronics";

export interface ApiErrorBody {
  error: { code: string; message: string; productId?: string };
}

export interface CustomerDto {
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  /** ADR-0010 counters, shown for the demo. The risk flag is never sent to the customer. */
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  /** Loyalty coupons the customer can still use (seed coupons stay entered by code, G-13). */
  loyaltyCoupons: { code: string; discountPercentage: number }[];
}

/** Demo staff view: a refund the worker gave up on, waiting for a person (GET /alerts). */
export interface FailedRefundDto {
  orderId: string;
  customerName: string;
  customerEmail: string;
  totalMinor: number;
  currency: Currency;
  refundRequestedAt: string;
  refundFailedAt: string;
}

export interface RiskAlertDto {
  name: string;
  email: string;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
}

export interface ProductDto {
  id: string;
  name: string;
  shortDescription: string;
  category: Category | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceList: { gbpMinor: number | null; eurMinor: number | null };
}

export interface LineDto {
  productId: string;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  netMinor: number;
  discountPct: number;
  discountMinor: number;
  vatRateBp: number;
  vatMinor: number;
  grossMinor: number;
}

interface Totals {
  currency: Currency;
  couponCode: string | null;
  lines: LineDto[];
  subtotalMinor: number;
  discountTotalMinor: number;
  vatTotalMinor: number;
  totalMinor: number;
}

export interface QuoteDto extends Totals {
  currencyNotice: string | null;
}

export type OrderStatus = "awaiting_payment" | "confirmed" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "expired" | "cancelled" | "refund_pending" | "refunded";

export interface OrderDto extends Totals {
  id: string;
  deliveryCountry: Country;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  expiresAt: string;
  paidAt: string | null;
  refundRequestedAt: string | null;
  refundedAt: string | null;
  /** Set when the refund gave up: still refund_pending, waiting for a person. */
  refundFailedAt: string | null;
  /** Set when the customer cancelled the unpaid order (G-24). */
  cancelledAt: string | null;
  createdAt: string;
  /** What the customer can do now; the UI shows only these buttons (ADR-0004, R-18). */
  availableActions: ("pay" | "cancel" | "refund")[];
  /** When the refund window closes (exclusive); null if never paid (R-16). */
  refundableUntil: string | null;
}

export interface OrderListDto {
  orders: OrderDto[];
  /** Pass back as ?cursor= for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface PaymentAttemptDto {
  id: string;
  orderId: string;
  outcome: "succeeded" | "failed";
  amountMinor: number;
  currency: Currency;
  createdAt: string;
}

/** A simulated payment (ADR-0004). The client generates the attempt id so a retried request isn't a second attempt (ADR-0006). */
export const PayRequest = z.object({
  id: z.uuid(),
  outcome: z.enum(["succeed", "fail"]),
  /** Demo only (DEMO_STAFF_VIEWS): the fake email provider fails the confirmation email's 1st try (ADR-0003). */
  simulate: z.enum(["email_fails_once"]).optional(),
});
export type PayRequest = z.infer<typeof PayRequest>;

/** One email in the demo Mailbox (GET /orders/:id/emails). */
/** One email send try, from the demo delivery log (DEMO_STAFF_VIEWS only: `error` is the raw provider error). */
export interface DeliveryTryDto {
  kind: "order_confirmation" | "refund_confirmation";
  eventType: string;
  attempt: number;
  outcome: "ok" | "failed";
  error: string | null;
  retryAt: string | null;
  gaveUp: boolean;
  at: string;
}

export interface EmailDto {
  id: string;
  kind: "order_confirmation" | "refund_confirmation";
  to: string;
  subject: string;
  body: string;
  status: "pending" | "sent" | "dead";
  attempts: number;
  /** Customer-safe; the raw error stays in the operator-only outbox. */
  failureReason: string | null;
  sentAt: string | null;
  createdAt: string;
}
