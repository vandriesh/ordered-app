import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, db } = useTestApp();

describe("GET /alerts (demo back-office view, ADR-0010)", () => {
  it("lists flagged customers with their counters", async () => {
    await db.customer.update({ where: { id: "cus_eoin" }, data: { riskFlagged: true, abandonedOrdersCount: 3 } });

    const res = await app.inject({ method: "GET", url: "/alerts" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      alerts: [{ name: "Eoin Byrne", email: "eoin@example.com", completedOrdersCount: 1, abandonedOrdersCount: 3 }],
    });
  });

  it("is empty when nobody is flagged", async () => {
    expect((await app.inject({ method: "GET", url: "/alerts" })).json()).toEqual({ alerts: [] });
  });
});
