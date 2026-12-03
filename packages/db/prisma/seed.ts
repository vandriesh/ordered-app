/** Idempotent seed: safe to run repeatedly (upserts by natural keys). Run with `pnpm db:seed`. */
import { createPrismaClient } from "../src/client";
import { customers, products } from "../src/seed-data";

const db = createPrismaClient();

for (const p of products) {
  const data = {
    name: p.name,
    shortDescription: p.shortDescription,
    inStock: p.inStock,
    allowSellingWhenOutOfStock: p.allowSellingWhenOutOfStock,
    category: p.category,
    priceGbpMinor: p.priceList.gbpMinor ?? null,
    priceEurMinor: p.priceList.eurMinor ?? null,
  };
  await db.product.upsert({ where: { id: p.id }, create: { id: p.id, ...data }, update: data });
}

for (const { discountCoupons, ...c } of customers) {
  await db.customer.upsert({ where: { id: c.id }, create: c, update: c });
  for (const coupon of discountCoupons) {
    await db.discountCoupon.upsert({
      where: { customerId_code: { customerId: c.id, code: coupon.code } },
      create: { customerId: c.id, ...coupon },
      update: coupon,
    });
  }
}

console.log(`Seeded ${customers.length} customers, ${products.length} products.`);
await db.$disconnect();
