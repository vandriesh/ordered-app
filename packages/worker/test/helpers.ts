import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, inject } from "vitest";
import { createPrismaClient, type PrismaClient } from "@fena/db";
import { resetDatabase } from "@fena/db/testing";
import type {} from "@fena/db/test-global-setup"; // types inject("databaseUrl")
import { findCustomerByEmail, listProducts } from "@fena/catalog";
import { cancelOrder, createOrder, getOrder, payOrder, quoteForCustomer, refundOrder } from "@fena/orders";

/** Call at the top of a test file: a freshly seeded database for every test. */
export function useTestDb(): PrismaClient {
  const db = createPrismaClient(inject("databaseUrl"));
  beforeEach(async () => {
    await resetDatabase(db);
  });
  afterAll(async () => {
    await db.$disconnect();
  });
  return db;
}

export const minutes = (n: number) => n * 60 * 1000;
export const later = (from: Date, ms: number) => new Date(from.getTime() + ms);

/**
 * The customer-facing operations, through the modules' public functions (the same ones the API calls).
 * The worker is a separate deployable, so its tests don't go through the HTTP app.
 */
export function shop(db: PrismaClient) {
  const customer = async (email: string) => (await findCustomerByEmail(db, email))!;
  return {
    customer,
    async placeOrder(email: string, items: { productId: string; quantity: number }[], at: Date, couponCode?: string) {
      const id = randomUUID();
      const res = await createOrder(db, await customer(email), { id, items, couponCode }, at);
      expect(res).toMatchObject({ ok: true });
      return id;
    },
    async pay(email: string, orderId: string, at: Date, simulate?: "email_fails_once") {
      return payOrder(db, await customer(email), orderId, { id: randomUUID(), outcome: "succeed", simulate }, at);
    },
    async cancel(email: string, orderId: string, at: Date) {
      return cancelOrder(db, await customer(email), orderId, at);
    },
    async refund(email: string, orderId: string, at: Date) {
      return refundOrder(db, await customer(email), orderId, at);
    },
    async order(email: string, orderId: string) {
      return getOrder(db, await customer(email), orderId);
    },
    async stockOf(productId: string) {
      return (await listProducts(db)).find((p) => p.id === productId)!.inStock;
    },
    async quote(email: string, items: { productId: string; quantity: number }[], couponCode: string) {
      return quoteForCustomer(db, await customer(email), { items, couponCode });
    },
  };
}
