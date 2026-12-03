/**
 * Module: catalog — the "existing" customers and products (§6). Only this module reads or
 * writes catalog.* tables (ADR-0001). Other modules call these functions instead.
 */
import type { PrismaClient } from "@fena/db";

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
}

export interface CatalogCustomer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: "GB" | "IE";
  orderCurrency: "GBP" | "EUR";
  coupons: CatalogCoupon[];
}

export async function findCustomerByEmail(db: PrismaClient, email: string): Promise<CatalogCustomer | null> {
  const c = await db.customer.findUnique({
    where: { email: email.trim().toLowerCase() },
    include: { discountCoupons: true },
  });
  if (!c) return null;
  return {
    id: c.id, name: c.name, email: c.email, deliveryCountry: c.deliveryCountry, orderCurrency: c.orderCurrency,
    coupons: c.discountCoupons.map((k) => ({
      code: k.code, expired: k.expired, discountPercentage: k.discountPercentage, category: k.category,
      inUse: k.reservedByOrderId !== null || k.usedByOrderId !== null,
    })),
  };
}

export async function findProducts(db: PrismaClient, ids: string[]): Promise<CatalogProduct[]> {
  return (await db.product.findMany({ where: { id: { in: ids } } })).map(toCatalogProduct);
}
