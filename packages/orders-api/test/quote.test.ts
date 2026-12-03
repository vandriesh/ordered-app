import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app } = useTestApp();

const quote = (email: string, body: unknown) =>
  app.inject({ method: "POST", url: "/orders/quote", headers: { "x-customer-email": email }, payload: body as object });

describe("POST /orders/quote", () => {
  it("returns 404 when no customer has that email (R-04)", async () => {
    const res = await quote("nobody@example.com", { items: [{ productId: "prd_oak_desk", quantity: 1 }] });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "CUSTOMER_NOT_FOUND" } });
  });

  it("returns the price breakdown with the coupon's effect", async () => {
    const res = await quote("alice@example.com", {
      items: [{ productId: "prd_oak_desk", quantity: 1 }],
      couponCode: "WELCOME10",
    });

    // Oak Desk £249.99, −10% → £25.00 off, taxable £224.99, VAT 20% = 44.998 → £45.00, total £269.99
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      quote: {
        currency: "GBP", currencyNotice: null, couponCode: "WELCOME10",
        lines: [{ productId: "prd_oak_desk", productName: "Oak Desk", unitPriceMinor: 24999, discountMinor: 2500, vatMinor: 4500, grossMinor: 26999 }],
        subtotalMinor: 24999, discountTotalMinor: 2500, vatTotalMinor: 4500, totalMinor: 26999,
      },
    });
  });

  it("returns 422 with the rule that failed", async () => {
    const res = await quote("alice@example.com", { items: [{ productId: "prd_oak_desk", quantity: 100 }] });

    expect(res.statusCode).toBe(422);
    expect(res.json()).toMatchObject({ error: { code: "INVALID_QUANTITY" } });
  });

  it("returns 409 when the current stock can't cover the cart", async () => {
    const res = await quote("alice@example.com", { items: [{ productId: "prd_keyboard", quantity: 1 }] });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "OUT_OF_STOCK", productId: "prd_keyboard" } });
  });
});
