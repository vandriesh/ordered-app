import { describe, expect, it } from "vitest";
import { quoteOrder, type QuoteCustomer, type QuoteProduct } from "./quote";

// Test fixtures are local literals (not the seed) so expected values are worked out by hand here.
const gbCustomer: QuoteCustomer = { deliveryCountry: "GB", orderCurrency: "GBP", coupons: [] };

const ieCustomer: QuoteCustomer = { deliveryCountry: "IE", orderCurrency: "EUR", coupons: [] };

const monitor: QuoteProduct = {
  id: "monitor", name: "Monitor", category: "electronics", inStock: 25, allowSellingWhenOutOfStock: false,
  priceList: { gbpMinor: 32999, eurMinor: 37999 },
};

const desk: QuoteProduct = {
  id: "desk", name: "Desk", category: "furniture", inStock: 10, allowSellingWhenOutOfStock: false,
  priceList: { gbpMinor: 24999, eurMinor: 28999 },
};

const cable: QuoteProduct = {
  id: "cable", name: "Cable", category: null, inStock: 100, allowSellingWhenOutOfStock: false,
  priceList: { gbpMinor: 999, eurMinor: 1149 },
};

const gbpOnlyLamp: QuoteProduct = {
  id: "lamp", name: "Lamp", category: null, inStock: 30, allowSellingWhenOutOfStock: false, priceList: { gbpMinor: 3495 },
};
const eurOnlyThrow: QuoteProduct = {
  id: "throw", name: "Throw", category: null, inStock: 12, allowSellingWhenOutOfStock: false, priceList: { eurMinor: 6450 },
};
/** Ships to GB (20% VAT) but prefers paying in EUR. */
const gbEurCustomer: QuoteCustomer = { deliveryCountry: "GB", orderCurrency: "EUR", coupons: [] };

const furniture20 = { code: "FURNITURE20", expired: false, discountPercentage: 20, category: "furniture" as const };
const welcome10 = { code: "WELCOME10", expired: false, discountPercentage: 10, category: null };

describe("quoteOrder", () => {
  it("prices a single GB line with 20% VAT", () => {
    const result = quoteOrder({ customer: gbCustomer, products: [desk], items: [{ productId: "desk", quantity: 1 }] });

    // 249.99 net; VAT 20% = 49.998 → 50.00; total 299.99
    expect(result).toMatchObject({
      ok: true,
      quote: {
        currency: "GBP",
        lines: [{ productId: "desk", unitPriceMinor: 24999, quantity: 1, netMinor: 24999, discountMinor: 0, vatRateBp: 2000, vatMinor: 5000, grossMinor: 29999 }],
        subtotalMinor: 24999, discountTotalMinor: 0, vatTotalMinor: 5000, totalMinor: 29999,
      },
    });
  });

  it("prices an IE order in EUR with 23% VAT", () => {
    const result = quoteOrder({ customer: ieCustomer, products: [monitor], items: [{ productId: "monitor", quantity: 2 }] });

    // 2 × 379.99 = 759.98 net; VAT 23% = 174.7954 → 174.80; total 934.78
    expect(result).toMatchObject({
      ok: true,
      quote: {
        currency: "EUR",
        lines: [{ netMinor: 75998, vatRateBp: 2300, vatMinor: 17480, grossMinor: 93478 }],
        totalMinor: 93478,
      },
    });
  });

  it("applies a whole-order coupon to every line, before VAT", () => {
    const result = quoteOrder({
      customer: { ...gbCustomer, coupons: [welcome10] },
      products: [desk, cable],
      items: [{ productId: "desk", quantity: 1 }, { productId: "cable", quantity: 3 }],
      couponCode: "WELCOME10",
    });

    // desk:  249.99, −10% = 24.999 → 25.00, taxable 224.99, VAT 44.998 → 45.00, gross 269.99
    // cable: 3 × 9.99 = 29.97, −10% = 2.997 → 3.00, taxable 26.97, VAT 5.394 → 5.39, gross 32.36
    expect(result).toMatchObject({
      ok: true,
      quote: {
        couponCode: "WELCOME10",
        lines: [
          { productId: "desk", discountPct: 10, discountMinor: 2500, vatMinor: 4500, grossMinor: 26999 },
          { productId: "cable", discountPct: 10, discountMinor: 300, vatMinor: 539, grossMinor: 3236 },
        ],
        subtotalMinor: 27996, discountTotalMinor: 2800, vatTotalMinor: 5039, totalMinor: 30235,
      },
    });
  });

  it("applies a category coupon only to lines in that category", () => {
    const result = quoteOrder({
      customer: { ...gbCustomer, coupons: [furniture20] },
      products: [desk, cable],
      items: [{ productId: "desk", quantity: 1 }, { productId: "cable", quantity: 1 }],
      couponCode: "FURNITURE20",
    });

    // desk (furniture): 249.99, −20% = 49.998 → 50.00, taxable 199.99, VAT 39.998 → 40.00, gross 239.99
    // cable (no category): no discount, 9.99, VAT 1.998 → 2.00, gross 11.99
    expect(result).toMatchObject({
      ok: true,
      quote: {
        lines: [
          { productId: "desk", discountPct: 20, discountMinor: 5000, vatMinor: 4000, grossMinor: 23999 },
          { productId: "cable", discountPct: 0, discountMinor: 0, vatMinor: 200, grossMinor: 1199 },
        ],
        subtotalMinor: 25998, discountTotalMinor: 5000, vatTotalMinor: 4200, totalMinor: 25198,
      },
    });
  });

  it("rounds VAT half-up per line, and totals are the sum of the rounded lines", () => {
    const sticker = (id: string): QuoteProduct => ({
      id, name: id, category: null, inStock: 100, allowSellingWhenOutOfStock: false, priceList: { eurMinor: 50 },
    });
    const result = quoteOrder({
      customer: ieCustomer,
      products: [sticker("a"), sticker("b")],
      items: [{ productId: "a", quantity: 1 }, { productId: "b", quantity: 1 }],
    });

    // each line: €0.50 × 23% = 11.5 cents → 12 (half-up)
    // total VAT 24, not 23 (which rounding the order total, 1.00 × 23%, would give): ADR-0007
    expect(result).toMatchObject({
      ok: true,
      quote: { lines: [{ vatMinor: 12 }, { vatMinor: 12 }], vatTotalMinor: 24, totalMinor: 124 },
    });
  });

  it.each([
    { case: "unknown code", coupons: [], code: "NOPE", error: "COUPON_NOT_FOUND" },
    { case: "expired", coupons: [{ ...welcome10, expired: true }], code: "WELCOME10", error: "COUPON_EXPIRED" },
    { case: "reserved or used by another order", coupons: [{ ...welcome10, inUse: true }], code: "WELCOME10", error: "COUPON_IN_USE" },
    { case: "category matches no line", coupons: [furniture20], code: "FURNITURE20", error: "COUPON_NOT_APPLICABLE" },
  ])("rejects a coupon that is $case", ({ coupons, code, error }) => {
    const result = quoteOrder({
      customer: { ...gbCustomer, coupons },
      products: [cable],
      items: [{ productId: "cable", quantity: 1 }],
      couponCode: code,
    });

    expect(result).toMatchObject({ ok: false, error: { code: error } });
  });

  describe("currency (ADR-0005)", () => {
    it("falls back to a currency every line shares, with a notice, when the preferred one is missing", () => {
      const result = quoteOrder({
        customer: gbEurCustomer,
        products: [desk, gbpOnlyLamp],
        items: [{ productId: "desk", quantity: 1 }, { productId: "lamp", quantity: 1 }],
      });

      // GBP prices, GB VAT: desk 249.99 + 50.00; lamp 34.95 + 6.99 → 341.93
      expect(result).toMatchObject({
        ok: true,
        quote: { currency: "GBP", currencyNotice: expect.stringContaining("GBP"), totalMinor: 34193 },
      });
    });

    it("has no notice when the preferred currency works", () => {
      const result = quoteOrder({ customer: gbEurCustomer, products: [desk], items: [{ productId: "desk", quantity: 1 }] });

      expect(result).toMatchObject({ ok: true, quote: { currency: "EUR", currencyNotice: null } });
    });

    it("rejects items that share no currency", () => {
      const result = quoteOrder({
        customer: gbEurCustomer,
        products: [gbpOnlyLamp, eurOnlyThrow],
        items: [{ productId: "lamp", quantity: 1 }, { productId: "throw", quantity: 1 }],
      });

      expect(result).toMatchObject({ ok: false, error: { code: "NO_COMMON_CURRENCY" } });
    });
  });

  describe("cart rules (ADR-0011)", () => {
    const manyProducts = Array.from({ length: 51 }, (_, i): QuoteProduct => ({ ...cable, id: `p${i}` }));

    it.each([
      { case: "an empty cart", products: [cable], items: [], error: "EMPTY_CART" },
      { case: "quantity 0", products: [cable], items: [{ productId: "cable", quantity: 0 }], error: "INVALID_QUANTITY" },
      { case: "quantity 100", products: [cable], items: [{ productId: "cable", quantity: 100 }], error: "INVALID_QUANTITY" },
      { case: "a fractional quantity", products: [cable], items: [{ productId: "cable", quantity: 1.5 }], error: "INVALID_QUANTITY" },
      {
        case: "the same product twice", products: [cable],
        items: [{ productId: "cable", quantity: 1 }, { productId: "cable", quantity: 2 }], error: "DUPLICATE_PRODUCT",
      },
      {
        case: "more than 50 lines", products: manyProducts,
        items: manyProducts.map((p) => ({ productId: p.id, quantity: 1 })), error: "TOO_MANY_LINES",
      },
      { case: "an unknown product", products: [cable], items: [{ productId: "ghost", quantity: 1 }], error: "UNKNOWN_PRODUCT" },
    ])("rejects $case", ({ products, items, error }) => {
      const result = quoteOrder({ customer: gbCustomer, products, items });

      expect(result).toMatchObject({ ok: false, error: { code: error } });
    });

    it("accepts quantity 99 and exactly 50 lines", () => {
      const fifty = manyProducts.slice(0, 50);
      const result = quoteOrder({
        customer: gbCustomer, products: fifty, items: fifty.map((p, i) => ({ productId: p.id, quantity: i === 0 ? 99 : 1 })),
      });

      expect(result).toMatchObject({ ok: true });
    });
  });

  describe("stock", () => {
    const lastChair: QuoteProduct = { ...desk, id: "chair", inStock: 1 };
    const bookshelf: QuoteProduct = { ...desk, id: "shelf", inStock: 0, allowSellingWhenOutOfStock: true };

    it("rejects more than is in stock when backorders aren't allowed", () => {
      const result = quoteOrder({ customer: gbCustomer, products: [lastChair], items: [{ productId: "chair", quantity: 2 }] });

      expect(result).toMatchObject({ ok: false, error: { code: "OUT_OF_STOCK", productId: "chair" } });
    });

    it("accepts the last item", () => {
      const result = quoteOrder({ customer: gbCustomer, products: [lastChair], items: [{ productId: "chair", quantity: 1 }] });

      expect(result).toMatchObject({ ok: true });
    });

    it("accepts any quantity of an out-of-stock product that allows backorders", () => {
      const result = quoteOrder({ customer: gbCustomer, products: [bookshelf], items: [{ productId: "shelf", quantity: 5 }] });

      expect(result).toMatchObject({ ok: true });
    });
  });
});
