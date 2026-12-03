import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app } = useTestApp();

describe("GET /products", () => {
  it("lists the catalogue with stock and the prices each product has", async () => {
    const res = await app.inject({ method: "GET", url: "/products" });

    expect(res.statusCode).toBe(200);
    const products = res.json().products;
    expect(products).toHaveLength(9);
    expect(products).toContainEqual({
      id: "prd_desk_lamp", name: "Desk Lamp", shortDescription: "LED lamp, UK plug only.", category: null,
      inStock: 30, allowSellingWhenOutOfStock: false, priceList: { gbpMinor: 3495, eurMinor: null },
    });
  });
});
