# ADR-0005: Order currency selection without FX

- **Status:** Accepted (grilling round 2, decided in a side chat, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** domain
- **Requirements:** R-06, R-07; G-03, G-07

## Context

`Customer.orderCurrency` is GBP or EUR; `Product.priceList.gbpMinor` / `eurMinor` are both optional; `deliveryCountry` is GB or IE and can disagree with the currency. We have no exchange rates and no PM guidance.

## Decision

- **No currency conversion (bank-conversion model).** We charge in a currency the product has a price for; the customer's bank converts if needed.
- A product must have **at least one** price. A product with none is invalid; the seed and validation reject it.
- **Order currency:**
  1. the customer's `orderCurrency`, read as *preferred*, if every line has a price in it;
  2. otherwise a currency that every line shares, shown with a clear notice;
  3. otherwise reject: "these items can't be bought together".
- The order **stores its currency**; it never changes afterwards.
- **VAT always follows `deliveryCountry`** (GB 20%, IE 23%), whatever the currency.
- Seed: all products have both prices, except one GBP-only product (optionally one EUR-only) to show the rule.

## Future improvements / questions for the PM

- Admin-managed FX rates to allow carts with mixed currencies.
