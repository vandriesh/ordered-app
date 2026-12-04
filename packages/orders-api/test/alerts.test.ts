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
    });
  });

  it("is empty when nobody is flagged", async () => {
    expect((await app.inject({ method: "GET", url: "/alerts" })).json()).toEqual({ alerts: [] });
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
