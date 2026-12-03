/**
 * Our own seed data (G-01: no data came with the assessment).
 * Every entry exists to demonstrate a rule; the comment says which.
 * Exported so integration tests can refer to the same fixtures.
 */
import type { Country, CouponSource, Currency, ProductCategory } from "./generated/prisma/enums";

export interface SeedCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: ProductCategory | null;
  source?: CouponSource;
}

export interface SeedCustomer {
  id: string;
  name: string;
  email: string;
  deliveryCountry: Country;
  orderCurrency: Currency;
  completedOrdersCount: number;
  abandonedOrdersCount: number;
  discountCoupons: SeedCoupon[];
}

export interface SeedProduct {
  id: string;
  name: string;
  shortDescription: string;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  category: ProductCategory | null;
  priceList: { gbpMinor?: number; eurMinor?: number };
}

export const customers: SeedCustomer[] = [
  {
    // Happy path GB/GBP. Has every kind of coupon: whole-order, category, expired.
    id: "cus_alice", name: "Alice Turner", email: "alice@example.com",
    deliveryCountry: "GB", orderCurrency: "GBP", completedOrdersCount: 2, abandonedOrdersCount: 0,
    discountCoupons: [
      { code: "WELCOME10", expired: false, discountPercentage: 10, category: null },
      { code: "FURNITURE20", expired: false, discountPercentage: 20, category: "furniture" },
      { code: "SPRING15", expired: true, discountPercentage: 15, category: null }, // expired → not eligible
    ],
  },
  {
    // IE/EUR → 23% VAT. Electronics-only coupon: rejected for a furniture-only cart (G-11).
    id: "cus_brendan", name: "Brendan Murphy", email: "brendan@example.com",
    deliveryCountry: "IE", orderCurrency: "EUR", completedOrdersCount: 0, abandonedOrdersCount: 0,
    discountCoupons: [{ code: "TECH15", expired: false, discountPercentage: 15, category: "electronics" }],
  },
  {
    // Country/currency mismatch (G-03): ships to GB (20% VAT) but prefers EUR (ADR-0005).
    id: "cus_charlotte", name: "Charlotte Webb", email: "charlotte@example.com",
    deliveryCountry: "GB", orderCurrency: "EUR", completedOrdersCount: 0, abandonedOrdersCount: 0,
    discountCoupons: [],
  },
  {
    // Loyalty demo (ADR-0010): 4 completed → the next paid order is the 5th and issues a 10% coupon.
    id: "cus_dana", name: "Dana Kelly", email: "dana@example.com",
    deliveryCountry: "IE", orderCurrency: "EUR", completedOrdersCount: 4, abandonedOrdersCount: 0,
    discountCoupons: [],
  },
  {
    // Risk demo (ADR-0010): 1 completed + 2 abandoned. One more expired order → 3/4 = 75% ≥ 50% over ≥ 4 → flagged.
    id: "cus_eoin", name: "Eoin Byrne", email: "eoin@example.com",
    deliveryCountry: "GB", orderCurrency: "GBP", completedOrdersCount: 1, abandonedOrdersCount: 2,
    discountCoupons: [],
  },
  {
    // Dead-letter demo (ADR-0003): every confirmation email to this address fails.
    id: "cus_bounce", name: "Bounce Tester", email: "bounce@example.com",
    deliveryCountry: "GB", orderCurrency: "GBP", completedOrdersCount: 0, abandonedOrdersCount: 0,
    discountCoupons: [],
  },
];

export const products: SeedProduct[] = [
  {
    id: "prd_oak_desk", name: "Oak Desk", shortDescription: "Solid oak writing desk, 120 × 60 cm.",
    inStock: 10, allowSellingWhenOutOfStock: false, category: "furniture",
    priceList: { gbpMinor: 24999, eurMinor: 28999 },
  },
  {
    // Last item → concurrent-order race demo (G-15).
    id: "prd_ergo_chair", name: "Ergonomic Chair", shortDescription: "Mesh office chair with lumbar support.",
    inStock: 1, allowSellingWhenOutOfStock: false, category: "furniture",
    priceList: { gbpMinor: 18950, eurMinor: 21950 },
  },
  {
    // Out of stock but backorders allowed → stock goes negative (G-16).
    id: "prd_bookshelf", name: "Bookshelf", shortDescription: "Five-shelf bookcase, made to order.",
    inStock: 0, allowSellingWhenOutOfStock: true, category: "furniture",
    priceList: { gbpMinor: 8999, eurMinor: 10499 },
  },
  {
    id: "prd_monitor", name: "27\" 4K Monitor", shortDescription: "IPS panel, USB-C power delivery.",
    inStock: 25, allowSellingWhenOutOfStock: false, category: "electronics",
    priceList: { gbpMinor: 32999, eurMinor: 37999 },
  },
  {
    // Sold out, no backorders → cannot be ordered.
    id: "prd_keyboard", name: "Wireless Keyboard", shortDescription: "Low-profile mechanical keyboard.",
    inStock: 0, allowSellingWhenOutOfStock: false, category: "electronics",
    priceList: { gbpMinor: 7999, eurMinor: 9299 },
  },
  {
    id: "prd_headphones", name: "Noise-cancelling Headphones", shortDescription: "Over-ear, 30 h battery.",
    inStock: 5, allowSellingWhenOutOfStock: false, category: "electronics",
    priceList: { gbpMinor: 19999, eurMinor: 22999 },
  },
  {
    // No category → only whole-order (null-category) coupons apply. Odd price exercises rounding.
    id: "prd_usb_cable", name: "USB-C Cable", shortDescription: "1 m braided cable.",
    inStock: 100, allowSellingWhenOutOfStock: false, category: null,
    priceList: { gbpMinor: 999, eurMinor: 1149 },
  },
  {
    // GBP only (ADR-0005): an EUR customer pays this in GBP, or can't mix it with EUR-only items.
    id: "prd_desk_lamp", name: "Desk Lamp", shortDescription: "LED lamp, UK plug only.",
    inStock: 30, allowSellingWhenOutOfStock: false, category: null,
    priceList: { gbpMinor: 3495 },
  },
  {
    // EUR only (ADR-0005): together with the Desk Lamp → "these items can't be bought together".
    id: "prd_linen_throw", name: "Irish Linen Throw", shortDescription: "Woven in Co. Down. EU shipping stock.",
    inStock: 12, allowSellingWhenOutOfStock: false, category: null,
    priceList: { eurMinor: 6450 },
  },
];
