import { describe, expect, it } from "vitest";
import { renderOrderConfirmation, type OrderConfirmationSnapshot } from "./render";

// Values from the step 2 worked example: 2 × Oak Desk at £249.99 with FURNITURE20.
const deskOrder: OrderConfirmationSnapshot = {
  orderId: "3f2a9c1e-0000-4000-8000-000000000000",
  customer: { name: "Alice Turner", email: "alice@example.com" },
  currency: "GBP",
  couponCode: "FURNITURE20",
  lines: [{ productName: "Oak Desk", quantity: 2, netMinor: 49998 }],
  subtotalMinor: 49998,
  discountTotalMinor: 10000,
  vatTotalMinor: 8000,
  totalMinor: 47998,
};

describe("renderOrderConfirmation (R-12)", () => {
  it("links to the order page when given its URL", () => {
    const email = renderOrderConfirmation(deskOrder, { orderUrl: "https://shop.example/orders/3f2a9c1e-0000-4000-8000-000000000000" });
    expect(email.body.split("\n").at(-1)).toBe("View your order: https://shop.example/orders/3f2a9c1e-0000-4000-8000-000000000000");
  });

  it("addresses the customer and lists lines, discount, VAT and total in the order's currency", () => {
    const email = renderOrderConfirmation(deskOrder);

    expect(email.to).toBe("alice@example.com");
    expect(email.subject).toBe("Your order 3f2a9c1e is confirmed");
    expect(email.body).toBe(
      [
        "Hi Alice Turner,",
        "",
        "Thank you for your payment. Your order 3f2a9c1e is confirmed.",
        "",
        "Oak Desk × 2: £499.98",
        "",
        "Subtotal: £499.98",
        "Discount (FURNITURE20): −£100.00",
        "VAT: £80.00",
        "Total paid: £479.98",
        "",
        "Order reference: 3f2a9c1e-0000-4000-8000-000000000000",
      ].join("\n"),
    );
  });

  it("has no discount line without a coupon, and formats euros", () => {
    const email = renderOrderConfirmation({
      ...deskOrder, currency: "EUR", couponCode: null,
      lines: [{ productName: "Irish Linen Throw", quantity: 1, netMinor: 6450 }],
      subtotalMinor: 6450, discountTotalMinor: 0, vatTotalMinor: 1484, totalMinor: 7934, // IE 23%: 64.50 × 0.23 = 14.835 → 14.84
    });

    expect(email.body).toContain("Irish Linen Throw × 1: €64.50\n\nSubtotal: €64.50\nVAT: €14.84\nTotal paid: €79.34");
    expect(email.body).not.toContain("Discount");
  });
});
