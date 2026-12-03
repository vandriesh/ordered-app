/**
 * Pure order pricing (ADR-0005, ADR-0007, ADR-0011). No I/O: the API passes in a snapshot
 * of the customer and products. Used by both POST /orders/quote and POST /orders.
 */

export type Country = "GB" | "IE";
export type Currency = "GBP" | "EUR";
export type Category = "furniture" | "electronics";

export interface QuoteCoupon {
  code: string;
  expired: boolean;
  discountPercentage: number;
  category: Category | null;
  /** Reserved by a pending order or already used (G-12). */
  inUse?: boolean;
}

export interface QuoteCustomer {
  deliveryCountry: Country;
  orderCurrency: Currency;
  coupons: QuoteCoupon[];
}

export interface QuoteProduct {
  id: string;
  name: string;
  category: Category | null;
  inStock: number;
  allowSellingWhenOutOfStock: boolean;
  priceList: { gbpMinor?: number | null; eurMinor?: number | null };
}

export interface QuoteItem {
  productId: string;
  quantity: number;
}

export interface QuoteInput {
  customer: QuoteCustomer;
  products: QuoteProduct[];
  items: QuoteItem[];
  couponCode?: string | null;
}

export interface QuoteLine {
  productId: string;
  productName: string;
  unitPriceMinor: number;
  quantity: number;
  netMinor: number;
  discountPct: number;
  discountMinor: number;
  vatRateBp: number;
  vatMinor: number;
  grossMinor: number;
}

export interface Quote {
  currency: Currency;
  /** Set when we charge in a currency other than the customer's preferred one. */
  currencyNotice: string | null;
  couponCode: string | null;
  lines: QuoteLine[];
  subtotalMinor: number;
  discountTotalMinor: number;
  vatTotalMinor: number;
  totalMinor: number;
}

export type QuoteErrorCode =
  | "EMPTY_CART"
  | "TOO_MANY_LINES"
  | "INVALID_QUANTITY"
  | "DUPLICATE_PRODUCT"
  | "UNKNOWN_PRODUCT"
  | "OUT_OF_STOCK"
  | "COUPON_NOT_FOUND"
  | "COUPON_EXPIRED"
  | "COUPON_IN_USE"
  | "COUPON_NOT_APPLICABLE"
  | "NO_COMMON_CURRENCY";

export interface QuoteError {
  code: QuoteErrorCode;
  message: string;
  /** The product the error is about, when there is one. */
  productId?: string;
}

export type QuoteResult = { ok: true; quote: Quote } | { ok: false; error: QuoteError };

const fail = (code: QuoteErrorCode, message: string): QuoteResult => ({ ok: false, error: { code, message } });

export const CART_LIMITS = { maxLines: 50, minQuantity: 1, maxQuantity: 99 } as const;

/**
 * Checks that need no product data. Callers run this BEFORE loading products, so an oversized
 * cart is rejected without touching the database.
 */
export function validateCartShape(items: QuoteItem[]): QuoteResult | null {
  if (items.length === 0) return fail("EMPTY_CART", "The cart is empty");
  if (items.length > CART_LIMITS.maxLines) return fail("TOO_MANY_LINES", `At most ${CART_LIMITS.maxLines} products per order`);
  const seen = new Set<string>();
  for (const { productId, quantity } of items) {
    if (!Number.isInteger(quantity) || quantity < CART_LIMITS.minQuantity || quantity > CART_LIMITS.maxQuantity) {
      return fail("INVALID_QUANTITY", `Quantity must be a whole number from ${CART_LIMITS.minQuantity} to ${CART_LIMITS.maxQuantity}`);
    }
    if (seen.has(productId)) return fail("DUPLICATE_PRODUCT", `Product ${productId} appears more than once`);
    seen.add(productId);
  }
  return null;
}

function validateCart(items: QuoteItem[], products: QuoteProduct[]): QuoteResult | null {
  const invalidShape = validateCartShape(items);
  if (invalidShape) return invalidShape;
  for (const { productId, quantity } of items) {
    const product = products.find((p) => p.id === productId);
    if (!product) return fail("UNKNOWN_PRODUCT", `Product ${productId} doesn't exist`);
    // The quote checks a snapshot; the real guard is the atomic stock update + DB CHECK at order creation.
    if (!product.allowSellingWhenOutOfStock && product.inStock < quantity) {
      return { ok: false, error: { code: "OUT_OF_STOCK", message: `Only ${Math.max(product.inStock, 0)} × ${product.name} left`, productId } };
    }
  }
  return null;
}

/** Standard VAT rates in basis points (2000 = 20%). */
export const VAT_RATES_BP: Record<Country, number> = { GB: 2000, IE: 2300 };

const CURRENCIES: Currency[] = ["GBP", "EUR"];

function priceIn(product: QuoteProduct, currency: Currency): number | null {
  return (currency === "GBP" ? product.priceList.gbpMinor : product.priceList.eurMinor) ?? null;
}

/** Preferred currency if every product has a price in it, else one they all share, else null. */
function chooseCurrency(preferred: Currency, products: QuoteProduct[]): Currency | null {
  const candidates = [preferred, ...CURRENCIES.filter((c) => c !== preferred)];
  return candidates.find((c) => products.every((p) => priceIn(p, c) !== null)) ?? null;
}

/** Round half-up of (amount × pct / 100) using integers only. */
function applyPct(amountMinor: number, pct: number): number {
  return Math.floor((amountMinor * pct + 50) / 100);
}

/** Round half-up of (amount × bp / 10000) using integers only. */
function applyBp(amountMinor: number, bp: number): number {
  return Math.floor((amountMinor * bp + 5000) / 10000);
}

export function quoteOrder(input: QuoteInput): QuoteResult {
  const invalid = validateCart(input.items, input.products);
  if (invalid) return invalid;

  const preferred = input.customer.orderCurrency;
  const cartProducts = input.items.map((item) => input.products.find((p) => p.id === item.productId)!);
  const currency = chooseCurrency(preferred, cartProducts);
  if (!currency) return fail("NO_COMMON_CURRENCY", "These items can't be bought together: they share no currency");
  const vatRateBp = VAT_RATES_BP[input.customer.deliveryCountry];
  const coupon = input.couponCode ? input.customer.coupons.find((c) => c.code === input.couponCode) : undefined;
  if (input.couponCode) {
    if (!coupon) return fail("COUPON_NOT_FOUND", `Coupon ${input.couponCode} not found`);
    if (coupon.expired) return fail("COUPON_EXPIRED", `Coupon ${coupon.code} has expired`);
    if (coupon.inUse) return fail("COUPON_IN_USE", `Coupon ${coupon.code} is already used by another order`);
  }

  const lines = input.items.map((item, i): QuoteLine => {
    const product = cartProducts[i]!;
    const unitPriceMinor = priceIn(product, currency)!;
    const netMinor = unitPriceMinor * item.quantity;
    const couponApplies = coupon !== undefined && (coupon.category === null || coupon.category === product.category);
    const discountPct = couponApplies ? coupon.discountPercentage : 0;
    const discountMinor = applyPct(netMinor, discountPct);
    const taxableMinor = netMinor - discountMinor;
    const vatMinor = applyBp(taxableMinor, vatRateBp);
    return {
      productId: product.id, productName: product.name, unitPriceMinor, quantity: item.quantity,
      netMinor, discountPct, discountMinor, vatRateBp, vatMinor, grossMinor: taxableMinor + vatMinor,
    };
  });

  if (coupon && lines.every((l) => l.discountPct === 0)) {
    return fail("COUPON_NOT_APPLICABLE", `Coupon ${coupon.code} doesn't apply to any item`);
  }

  const sum = (f: (l: QuoteLine) => number) => lines.reduce((acc, l) => acc + f(l), 0);
  return {
    ok: true,
    quote: {
      currency,
      currencyNotice:
        currency === preferred ? null : `Some items aren't sold in ${preferred}, so this order is charged in ${currency}.`,
      couponCode: coupon?.code ?? null,
      lines,
      subtotalMinor: sum((l) => l.netMinor),
      discountTotalMinor: sum((l) => l.discountMinor),
      vatTotalMinor: sum((l) => l.vatMinor),
      totalMinor: sum((l) => l.grossMinor),
    },
  };
}
