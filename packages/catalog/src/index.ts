/**
 * Module: catalog — the "existing" customers and products (§6). Only this module reads or
 * writes catalog.* tables (ADR-0001). Other modules call these functions instead.
 */
import type { PrismaClient, Tx } from "@fena/db";

type Category = "furniture" | "electronics";

export interface CatalogProduct {
  id: string;
  name: string;
  shortDescription: string;
  category: Category | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceList: { gbpMinor: number | null; eurMinor: number | null };
}

type ProductRow = Awaited<ReturnType<PrismaClient["product"]["findFirstOrThrow"]>>;

function toCatalogProduct(p: ProductRow): CatalogProduct {
  return {
    id: p.id, name: p.name, shortDescription: p.shortDescription, category: p.category,
    inStock: p.inStock, allowSellingWhenOutOfStock: p.allowSellingWhenOutOfStock,
    priceList: { gbpMinor: p.priceGbpMinor, eurMinor: p.priceEurMinor },
  };
}

export async function listProducts(db: PrismaClient): Promise<CatalogProduct[]> {
  return (await db.product.findMany({ orderBy: { name: "asc" } })).map(toCatalogProduct);
}

export interface CatalogCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Category | null;
  /** Reserved by a pending order or already used (G-12). */
  inUse: boolean;
  /** "loyalty" when issued by the loyalty rule (ADR-0010). */
  source: "seed" | "loyalty";
}

export interface CatalogCustomer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: "GB" | "IE";
  orderCurrency: "GBP" | "EUR";
  coupons: CatalogCoupon[];
  /** ADR-0010 counters, kept exact by the worker's event handlers. */
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  riskFlagged: boolean;
}

export async function findCustomerByEmail(db: PrismaClient, email: string): Promise<CatalogCustomer | null> {
  const c = await db.customer.findUnique({
    where: { email: email.trim().toLowerCase() },
    include: { discountCoupons: true },
  });
  if (!c) return null;
  return {
    id: c.id, name: c.name, email: c.email, deliveryCountry: c.deliveryCountry, orderCurrency: c.orderCurrency,
    completedOrdersCount: c.completedOrdersCount, abandonedOrdersCount: c.abandonedOrdersCount, riskFlagged: c.riskFlagged,
    coupons: c.discountCoupons.map((k) => ({
      code: k.code, expired: k.expired, discountPercentage: k.discountPercentage, category: k.category,
      inUse: k.reservedByOrderId !== null || k.usedByOrderId !== null, source: k.source,
    })),
  };
}

/** Name and email for each id, for staff views that list other modules' records by customer id. */
export async function findCustomerContacts(db: PrismaClient, ids: string[]): Promise<Map<string, { name: string; email: string }>> {
  const rows = await db.customer.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true } });
  return new Map(rows.map((c) => [c.id, { name: c.name, email: c.email }]));
}

export async function findProducts(db: PrismaClient, ids: string[]): Promise<CatalogProduct[]> {
  return (await db.product.findMany({ where: { id: { in: ids } } })).map(toCatalogProduct);
}

export class StockUnavailableError extends Error {
  constructor(readonly productId: string) {
    super(`Not enough stock for ${productId}`);
  }
}

/**
 * Atomically takes stock for every line (G-14, G-15). Each UPDATE only matches if there is enough
 * stock or the product allows backorders; Postgres row locks make concurrent orders queue, and the
 * loser re-reads the new stock and matches 0 rows. Lines are processed in id order to avoid deadlocks.
 * Throws StockUnavailableError so the caller's transaction rolls back.
 */
export async function reserveStock(tx: Tx, items: { productId: string; quantity: number }[]): Promise<void> {
  for (const { productId, quantity } of [...items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    const { count } = await tx.product.updateMany({
      where: { id: productId, OR: [{ inStock: { gte: quantity } }, { allowSellingWhenOutOfStock: true }] },
      data: { inStock: { decrement: quantity } },
    });
    if (count === 0) throw new StockUnavailableError(productId);
  }
}

export class CouponUnavailableError extends Error {
  constructor(readonly code: string) {
    super(`Coupon ${code} is no longer available`);
  }
}

/**
 * Reserves a coupon for an order (G-12): only matches if it's not expired, not reserved and not used.
 * Conditional UPDATE, so two orders racing for one coupon can't both get it.
 */
export async function reserveCoupon(tx: Tx, customerId: string, code: string, orderId: string): Promise<void> {
  const { count } = await tx.discountCoupon.updateMany({
    where: { customerId, code, expired: false, reservedByOrderId: null, usedByOrderId: null },
    data: { reservedByOrderId: orderId },
  });
  if (count === 0) throw new CouponUnavailableError(code);
}

/**
 * Gives back what an order held when it won't be paid (G-12, G-14): its stock, and its coupon
 * reservation. Must run at most once per order; the relay's ProcessedEvent row ensures that.
 */
export async function releaseOrderReservation(
  tx: Tx,
  order: { orderId: string; items: { productId: string; quantity: number }[] },
): Promise<void> {
  await restock(tx, order.items);
  // Only a reservation is released: a coupon already used by a paid order is never touched.
  await tx.discountCoupon.updateMany({
    where: { reservedByOrderId: order.orderId, usedByOrderId: null },
    data: { reservedByOrderId: null },
  });
}

/**
 * Puts items back into stock (expiry, refund: G-14). Must run at most once per business fact; the
 * relay's ProcessedEvent row ensures that. A refund does NOT give the coupon back (G-12).
 */
export async function restock(tx: Tx, items: { productId: string; quantity: number }[]): Promise<void> {
  for (const { productId, quantity } of [...items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    await tx.product.update({ where: { id: productId }, data: { inStock: { increment: quantity } } });
  }
}

export * from "./counters";
export * from "./rules/customer-rules";
