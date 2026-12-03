import type { PrismaClient } from "@fena/db";
import {
  CouponUnavailableError,
  findProducts,
  reserveCoupon,
  reserveStock,
  StockUnavailableError,
  type CatalogCustomer,
} from "@fena/catalog";
import { quoteOrder, validateCartShape, type QuoteError, type QuoteItem } from "../domain";

/** ADR-0004: unpaid orders expire 10 minutes after creation. */
export const PAYMENT_WINDOW_MS = 10 * 60 * 1000;

export interface CreateOrderCommand {
  id: string;
  items: QuoteItem[];
  couponCode?: string | null | undefined;
}

export type OrderView = NonNullable<Awaited<ReturnType<typeof findOrderRow>>>;

export interface OrderError {
  code: "ORDER_NOT_FOUND" | "IDEMPOTENCY_CONFLICT";
  message: string;
}

export type CreateOrderResult =
  | { ok: true; order: OrderView; replayed: boolean }
  | { ok: false; error: QuoteError | OrderError };

function findOrderRow(db: PrismaClient, customerId: string, id: string) {
  return db.order.findFirst({
    where: { id, customerId },
    include: { lines: { orderBy: { productId: "asc" } } },
  });
}

/** Order detail, scoped to its owner: another customer's order is indistinguishable from a missing one (ADR-0008). */
export async function getOrder(db: PrismaClient, customer: CatalogCustomer, id: string): Promise<OrderView | null> {
  return findOrderRow(db, customer.id, id);
}

function sameRequest(order: OrderView, cmd: CreateOrderCommand): boolean {
  const key = (items: { productId: string; quantity: number }[]) =>
    [...items].sort((a, b) => a.productId.localeCompare(b.productId)).map((i) => `${i.productId}×${i.quantity}`).join(",");
  return key(order.lines) === key(cmd.items) && order.couponCode === (cmd.couponCode ?? null);
}

/**
 * ADR-0006: the client generates the order id, so a retry carries the same id.
 * If an order with this id already exists: the same customer + same body is a retry → return it;
 * a different body → 409; another customer's id → 404, exactly like a missing order (ADR-0008).
 */
async function replayIfExists(db: PrismaClient, customer: CatalogCustomer, cmd: CreateOrderCommand): Promise<CreateOrderResult | null> {
  const existing = await db.order.findUnique({ where: { id: cmd.id }, include: { lines: { orderBy: { productId: "asc" } } } });
  if (!existing) return null;
  if (existing.customerId !== customer.id) return { ok: false, error: { code: "ORDER_NOT_FOUND", message: "Order not found" } };
  if (!sameRequest(existing, cmd)) {
    return { ok: false, error: { code: "IDEMPOTENCY_CONFLICT", message: "This order id was already used for a different order" } };
  }
  return { ok: true, order: existing, replayed: true };
}

export async function createOrder(
  db: PrismaClient,
  customer: CatalogCustomer,
  cmd: CreateOrderCommand,
  now: Date = new Date(),
): Promise<CreateOrderResult> {
  const replay = await replayIfExists(db, customer, cmd);
  if (replay) return replay;

  const invalid = validateCartShape(cmd.items);
  if (invalid && !invalid.ok) return invalid;
  const products = await findProducts(db, cmd.items.map((i) => i.productId));
  const priced = quoteOrder({ customer, products, items: cmd.items, couponCode: cmd.couponCode ?? null });
  if (!priced.ok) return priced;
  const { quote } = priced;

  try {
    await db.$transaction(async (tx) => {
      await reserveStock(tx, cmd.items);
      if (quote.couponCode) await reserveCoupon(tx, customer.id, quote.couponCode, cmd.id);
      await tx.order.create({
    data: {
      id: cmd.id,
      customerId: customer.id,
      currency: quote.currency,
      deliveryCountry: customer.deliveryCountry,
      couponCode: quote.couponCode,
      subtotalMinor: quote.subtotalMinor,
      discountTotalMinor: quote.discountTotalMinor,
      vatTotalMinor: quote.vatTotalMinor,
      totalMinor: quote.totalMinor,
      createdAt: now,
      expiresAt: new Date(now.getTime() + PAYMENT_WINDOW_MS),
      lines: { create: quote.lines },
        },
      });
    });
  } catch (err) {
    // A concurrent duplicate of this request may have won: it holds the stock/coupon, or its insert
    // took the id first. In that case the "conflict" is our own order, so return it.
    const raced = await replayIfExists(db, customer, cmd);
    if (raced) return raced;
    if (err instanceof CouponUnavailableError) {
      return { ok: false, error: { code: "COUPON_IN_USE", message: `Coupon ${err.code} is already used by another order` } };
    }
    if (err instanceof StockUnavailableError) {
      return { ok: false, error: { code: "OUT_OF_STOCK", message: "This item has just sold out", productId: err.productId } };
    }
    throw err;
  }
  return { ok: true, order: (await findOrderRow(db, customer.id, cmd.id))!, replayed: false };
}
