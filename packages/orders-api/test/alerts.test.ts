import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createPrismaClient } from "@fena/db";
import { inject } from "vitest";
import { buildApp } from "../src/app";
import { useTestApp } from "./helpers";

const { app, db } = useTestApp({ demoStaffViews: true });

describe("GET /alerts (demo back-office view, ADR-0010)", () => {
  it("lists flagged customers with their counters", async () => {
    await db.customer.update({ where: { id: "cus_eoin" }, data: { riskFlagged: true, abandonedOrdersCount: 3 } });

    const res = await app.inject({ method: "GET", url: "/alerts" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      alerts: [{ name: "Eoin Byrne", email: "eoin@example.com", completedOrdersCount: 1, abandonedOrdersCount: 3 }],
      failedRefunds: [],
    });
  });

  it("is empty when nobody is flagged", async () => {
    expect((await app.inject({ method: "GET", url: "/alerts" })).json()).toEqual({ alerts: [], failedRefunds: [] });
  });

  it("lists refunds that gave up, with the customer, so a person can follow them up", async () => {
    const as = { "x-customer-email": "alice@example.com" };
    const id = randomUUID();
    await app.inject({ method: "POST", url: "/orders", headers: as, payload: { id, items: [{ productId: "prd_oak_desk", quantity: 1 }] } });
    await app.inject({ method: "POST", url: `/orders/${id}/payments`, headers: as, payload: { id: randomUUID(), outcome: "succeed" } });
    await app.inject({ method: "POST", url: `/orders/${id}/refund`, headers: as });
    const failedAt = new Date("2026-12-08T10:00:00Z");
    await db.order.update({ where: { id }, data: { refundFailedAt: failedAt } }); // what the worker does when it gives up

    const res = await app.inject({ method: "GET", url: "/alerts" });

    expect(res.json().failedRefunds).toEqual([
      expect.objectContaining({ orderId: id, customerName: "Alice Turner", customerEmail: "alice@example.com", currency: "GBP", refundFailedAt: failedAt.toISOString() }),
    ]);
  });
});

describe("GET /alerts outside the demo", () => {
  it("doesn't exist unless demo staff views are switched on: it lists other customers' emails", async () => {
    const plainDb = createPrismaClient(inject("databaseUrl"));
    const plain = buildApp({ db: plainDb });

    expect((await plain.inject({ method: "GET", url: "/alerts" })).statusCode).toBe(404);
    await plain.close();
    await plainDb.$disconnect();
  });
});
