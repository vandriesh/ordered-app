# 0029 — Keep the cart in localStorage

- **Date:** 2026-12-05
- **Stage (§4):** Fix

## Prompt (verbatim)

```
here is a bug - after I leave the products page to place the order and go back - the cart is empty
how about persisting it in the localstorage?!
```

## Engineer decisions

- Persist the cart in localStorage.

## What the AI did

The cart lived in React state only, so it survived in-app navigation but not a full page load (reload, typed URL, new tab). `useCart(email)` now loads from and saves to localStorage under `fena.cart:<email>`, one cart per customer, so switching customer never shows another customer's cart. Only product ids and quantities are stored (prices are always quoted fresh by the server); malformed or hand-edited values are dropped, and blocked storage falls back to an in-memory cart. Placing an order still empties the cart on purpose: its items are now in the order.

Checked in the browser: items survive a full page load, Brendan sees an empty cart, Alice's cart is back after switching, and it's empty after placing an order.
