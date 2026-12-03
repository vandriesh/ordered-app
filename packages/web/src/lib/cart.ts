import { useState } from "react"

export type Cart = Record<string, number> // productId → quantity

export const MAX_QTY = 99

/** Cart in memory: one line per product (duplicates are merged here, ADR-0011). */
export function useCart() {
  const [cart, setCart] = useState<Cart>({})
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
