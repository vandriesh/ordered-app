# 0030 — Phone: Products and Cart as tabs

- **Date:** 2026-12-06
- **Stage (§4):** Implement

## Prompt (verbatim)

```
Let's fix the mobile screen.
1) top nav is compored of logo on left, `cart (4)`  and humburger menu for the rest
2) cart show the counter in the menu ,  once clicked we can see the cart's contet with possibility to "exit" to prosucts

In fact I think it will be better if we combine products and cart into tabs and leave the top nav as it is.
But we'd still better to show the cart dump, the count of items in the cart, and better show some micro-animations whenever we hit the Add to Cart button from the product card.
```

## Engineer decisions

- Keep the top nav as it is; put Products and Cart in tabs on a phone, instead of a cart link plus a hamburger menu.
- The Cart tab shows the item count, and adding to the cart is animated.

## What the AI did

On a phone the cart sat below every product, so you had to scroll past the whole list to reach it. Below the `lg` breakpoint the shop page is now two tabs (Radix Tabs), Products and Cart, in a strip that stays at the top while scrolling. The Cart tab shows the total item count in a badge. On a wide screen the tabs are hidden and both panes show side by side as before (`forceMount`, with the inactive pane hidden only below `lg`). The "Products" and "Cart" headings are visually hidden on a phone, because the tabs already name them. An empty cart offers "Browse products" to go back to the other tab.

Micro-animations: the Add button scales down while pressed, then briefly shows "✓ Added (n in cart)" for about 0.9 s, and the Cart tab badge pops (zooms in) on every add. All of it is skipped when the user prefers reduced motion.

Checked in the browser at 390 px and 1280 px wide.

## Follow-up prompt (verbatim)

```
That's for mobile. Let me remind: this is for a mobile screen only.
```

The first version also showed the Add button's press effect and "✓ Added" text on desktop. Both are now limited to below `lg`, the same width where the tabs appear. On desktop the Add button behaves as it did before. Checked in the browser: at 1280 px the button goes straight to "Add another (1 in cart)" with no tabs, and at 390 px it shows "Added (2 in cart)" with the tabs.
