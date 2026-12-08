# ADR-0007: Pricing, VAT and rounding

- **Status:** Accepted (grilling round 3, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** domain
- **Requirements:** R-05, R-07, R-08; G-04..G-06, G-08, G-09

## Decision

All amounts are **integers in minor units** of the order currency (ADR-0005). Rates come from config: `VAT_RATES = { GB: 0.20, IE: 0.23 }` (the production version adds an effective date).

Per line, rounding **half-up at each step**:

```
net      = unitPrice × qty
discount = round(net × couponPct)        // only lines the coupon applies to; category coupon → matching lines, null-category → all lines
taxable  = net − discount
vat      = round(taxable × vatRate)       // vatRate from the order's deliveryCountry
gross    = taxable + vat
```

Order totals are the **sums of the line values** (`subtotal`, `discountTotal`, `vatTotal`, `total`), so the summary the customer sees always adds up.

- Discount comes **before** VAT (VAT is charged on what the customer actually pays).
- No shipping cost (G-08).
- Order lines **snapshot** `unitPrice`, `vatRate`, `discountPct` at creation (G-09); later catalogue changes don't affect existing orders.
- Pure functions in `@fena/orders/src/domain/quote.ts` (VAT rates as basis points, `VAT_RATES_BP`, so the maths stays in integers), unit-tested with table cases (rounding edges like `0.5` minor units, 100% coupon, category mismatch).

## Consequences

- Per-line rounding can differ by a minor unit or two from rounding the order total. This is accepted, and documented for the PM/finance.
