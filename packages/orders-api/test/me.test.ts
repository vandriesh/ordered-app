import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, db } = useTestApp();
const me = async (email: string) => (await app.inject({ method: "GET", url: "/me", headers: { "x-customer-email": email } })).json().customer;

describe("GET /me", () => {
  it("returns the customer's profile for the email", async () => {
    const res = await app.inject({ method: "GET", url: "/me", headers: { "x-customer-email": "Charlotte@Example.com " } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      customer: {
        name: "Charlotte Webb", email: "charlotte@example.com", deliveryCountry: "GB", orderCurrency: "EUR",
        completedOrdersCount: 0, abandonedOrdersCount: 0, loyaltyCoupons: [],
      },
    });
  });

  it("returns 404 for an unknown email", async () => {
    const res = await app.inject({ method: "GET", url: "/me", headers: { "x-customer-email": "nobody@example.com" } });

    expect(res.statusCode).toBe(404);
  });
});

describe("GET /me: counters and earned coupons (ADR-0010)", () => {
  it("shows the customer's order counters", async () => {
    expect(await me("eoin@example.com")).toMatchObject({ completedOrdersCount: 1, abandonedOrdersCount: 2 });
  });

  it("lists loyalty coupons the customer can still use, so they know they earned one", async () => {
    await db.discountCoupon.createMany({
      data: [
        { customerId: "cus_dana", code: "LOYALTY5", discountPercentage: 10, source: "loyalty", loyaltyKey: "loyalty:cus_dana:5" },
        { customerId: "cus_dana", code: "LOYALTY10", discountPercentage: 10, source: "loyalty", loyaltyKey: "loyalty:cus_dana:10", expired: true },
        { customerId: "cus_dana", code: "LOYALTY15", discountPercentage: 10, source: "loyalty", loyaltyKey: "loyalty:cus_dana:15", usedByOrderId: "x" },
        { customerId: "cus_dana", code: "SPRING20", discountPercentage: 20 },
      ],
    });

    expect((await me("dana@example.com")).loyaltyCoupons).toEqual([{ code: "LOYALTY5", discountPercentage: 10 }]);
  });

  it("never tells the customer they are flagged", async () => {
    await db.customer.update({ where: { id: "cus_eoin" }, data: { riskFlagged: true } });

    expect(await me("eoin@example.com")).not.toHaveProperty("riskFlagged");
  });
});
