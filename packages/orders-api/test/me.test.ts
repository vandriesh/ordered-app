import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app } = useTestApp();

describe("GET /me", () => {
  it("returns the customer's profile for the email", async () => {
    const res = await app.inject({ method: "GET", url: "/me", headers: { "x-customer-email": "Charlotte@Example.com " } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      customer: { name: "Charlotte Webb", email: "charlotte@example.com", deliveryCountry: "GB", orderCurrency: "EUR" },
    });
  });

  it("returns 404 for an unknown email", async () => {
    const res = await app.inject({ method: "GET", url: "/me", headers: { "x-customer-email": "nobody@example.com" } });

    expect(res.statusCode).toBe(404);
  });
});
