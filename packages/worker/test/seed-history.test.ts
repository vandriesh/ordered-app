import { describe, expect, it } from "vitest";
import { customers } from "@fena/db/seed-data";
import { availableActions } from "@fena/orders";
import { seedOrderHistory } from "../src/seed-history";
import { shop, useTestDb } from "./helpers";

const db = useTestDb();
const { stockOf } = shop(db);
const DAY = 24 * 3_600_000;
const now = new Date("2026-12-04T12:00:00Z");
const daysAgo = (n: number, from = now) => new Date(from.getTime() - n * DAY);

const ordersOf = (customerId: string) =>
  db.order.findMany({ where: { customerId }, orderBy: { createdAt: "desc" } });

describe("seeded order history (R-18 demo data)", () => {
  it("every customer's history agrees with their counters: paid → completed, refunded → not, expired → abandoned (G-31)", async () => {
    await seedOrderHistory(db, now);

    for (const c of customers) {
      const statuses = (await ordersOf(c.id)).map((o) => o.paymentStatus);
      expect({ customer: c.id, completed: statuses.filter((s) => s === "paid").length, abandoned: statuses.filter((s) => s === "expired").length })
        .toEqual({ customer: c.id, completed: c.completedOrdersCount, abandoned: c.abandonedOrdersCount });
    }
  });

  it("covers both sides of the refund window, relative to when the seed runs", async () => {
    await seedOrderHistory(db, now);

    const alice = await ordersOf("cus_alice");
    expect(alice.map((o) => [o.paymentStatus, o.createdAt])).toEqual([
      ["paid", daysAgo(1)],
      ["paid", daysAgo(20)],
      ["refunded", daysAgo(365)],
    ]);
    expect(availableActions(alice[0]!, now)).toEqual(["refund"]);
    expect(availableActions(alice[1]!, now)).toEqual([]);
  });

  it("keeps the records a real order would leave: payment, refund and emails already sent", async () => {
    await seedOrderHistory(db, now);
    const [, , refunded] = await ordersOf("cus_alice");

    expect(await db.paymentAttempt.findMany({ where: { orderId: refunded!.id } })).toMatchObject([{ outcome: "succeeded", amountMinor: refunded!.totalMinor }]);
    expect(await db.refund.findUnique({ where: { orderId: refunded!.id } })).toMatchObject({ status: "completed" });
    expect((await db.email.findMany({ where: { orderId: refunded!.id }, orderBy: { createdAt: "asc" } })).map((e) => [e.kind, e.status])).toEqual([
      ["order_confirmation", "sent"],
      ["refund_confirmation", "sent"],
    ]);
  });

  it("re-running moves the dates forward and creates nothing new", async () => {
    await seedOrderHistory(db, now);
    const count = async () => [await db.order.count(), await db.orderLine.count(), await db.paymentAttempt.count(), await db.refund.count(), await db.email.count()];
    const before = await count();
    const nextMonth = new Date(now.getTime() + 30 * DAY);

    await seedOrderHistory(db, nextMonth);

    expect(await count()).toEqual(before);
    expect((await ordersOf("cus_alice"))[0]!.createdAt).toEqual(daysAgo(1, nextMonth));
  });

  it("every order has its own short reference (the 8 characters the list and emails show)", async () => {
    await seedOrderHistory(db, now);

    const refs = (await db.order.findMany()).map((o) => o.id.slice(0, 8));
    expect(new Set(refs).size).toBe(refs.length);
  });

  it("is history only: no stock moves and no events are queued", async () => {
    const stock = await stockOf("prd_oak_desk");

    await seedOrderHistory(db, now);

    expect(await stockOf("prd_oak_desk")).toBe(stock);
    expect(await db.outboxEvent.count()).toBe(0);
  });
});
