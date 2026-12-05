import { useEffect, useState } from "react"

export type Cart = Record<string, number> // productId → quantity

export const MAX_QTY = 99

/** One cart per customer, so switching customer never shows someone else's cart. */
const storageKey = (email: string) => `fena.cart:${email.toLowerCase()}`

/** Reads a saved cart, dropping anything malformed. Storage can be blocked or edited by hand, so never trust it. */
function load(email: string): Cart {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(storageKey(email)) ?? "{}")
    if (!raw || typeof raw !== "object") return {}
    const cart: Cart = {}
    for (const [id, qty] of Object.entries(raw)) {
      if (Number.isInteger(qty) && qty > 0) cart[id] = Math.min(qty, MAX_QTY)
    }
    return cart
  } catch {
    return {}
  }
}

function save(email: string, cart: Cart): void {
  try {
    if (Object.keys(cart).length === 0) localStorage.removeItem(storageKey(email))
    else localStorage.setItem(storageKey(email), JSON.stringify(cart))
  } catch {
    // ignore: the cart just won't survive a reload
  }
}

/**
 * The customer's cart: one line per product (duplicates are merged here, ADR-0011). Saved in
 * localStorage, so it survives a reload or a new tab; prices are never stored, the server quotes them fresh.
 */
export function useCart(email: string) {
  const [cart, setCart] = useState<Cart>(() => load(email))
  useEffect(() => save(email, cart), [email, cart])
  const setQty = (productId: string, qty: number) =>
    setCart((c) => {
      const next = { ...c }
      if (qty <= 0) delete next[productId]
      else next[productId] = Math.min(qty, MAX_QTY)
      return next
    })
  return {
    cart,
    items: Object.entries(cart).map(([productId, quantity]) => ({ productId, quantity })),
    add: (productId: string) => setQty(productId, (cart[productId] ?? 0) + 1),
    setQty,
    clear: () => setCart({}),
  }
}
export type CartApi = ReturnType<typeof useCart>
