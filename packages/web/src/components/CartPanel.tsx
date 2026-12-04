import { useRef, useState } from "react"
import { useMutation, useQuery, keepPreviousData } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import type { CustomerDto, OrderDto, ProductDto, QuoteDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Breakdown } from "@/components/Breakdown"
import { api, ApiError } from "@/lib/api"
import type { CartApi } from "@/lib/cart"

const COUPON_ERRORS = new Set(["COUPON_NOT_FOUND", "COUPON_EXPIRED", "COUPON_IN_USE", "COUPON_NOT_APPLICABLE"])

export function CartPanel({ cart, products, earnedCoupons = [] }: {
  cart: CartApi
  products: ProductDto[]
  /** ADR-0010: loyalty coupons the customer earned and can still use. */
  earnedCoupons?: CustomerDto["loyaltyCoupons"]
}) {
  const navigate = useNavigate()
  const [couponInput, setCouponInput] = useState("")
  const [coupon, setCoupon] = useState<string | null>(null)
  const body = { items: cart.items, couponCode: coupon }
  const bodyKey = JSON.stringify(body)

  // ADR-0011: live, non-binding preview, so the customer sees the coupon's effect before checkout
  const quote = useQuery({
    queryKey: ["quote", bodyKey],
    queryFn: () => api<{ quote: QuoteDto }>("/orders/quote", { method: "POST", body }),
    enabled: cart.items.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  })

  // ADR-0006: one id per distinct cart; a retry after a network error reuses it, so it can't create a 2nd order.
  // Kept in a ref (not useMemo, which React may drop) and made on submit, so render stays pure.
  const orderId = useRef<{ cart: string; id: string } | null>(null)
  const place = useMutation({
    mutationFn: () => {
      if (orderId.current?.cart !== bodyKey) orderId.current = { cart: bodyKey, id: crypto.randomUUID() }
      // The total shown for *this* cart (not a previous cart's placeholder); the server reprices and says if it differs (ADR-0011).
      const shown = quote.data && !quote.isPlaceholderData ? quote.data.quote : undefined
      const expected = shown && { totalMinor: shown.totalMinor, currency: shown.currency }
      return api<{ order: OrderDto; totalChanged: boolean }>("/orders", { method: "POST", body: { id: orderId.current.id, expected, ...body } })
        .then((res) => ({ ...res, expected }))
    },
    onSuccess: ({ order, totalChanged, expected }) => {
      cart.clear()
      navigate(`/orders/${order.id}`, { state: totalChanged ? { preview: expected } : null })
    },
  })

  if (cart.items.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cart</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Your cart is empty.</CardContent>
      </Card>
    )
  }

  const err = quote.error instanceof ApiError ? quote.error : null
  const couponError = err && COUPON_ERRORS.has(err.code) ? err.message : null
  const cartError = err && !couponError ? err.message : quote.isError && !err ? "Couldn't price the cart. Try again." : null
  const placeError = place.error instanceof ApiError ? place.error.message : place.isError ? "Couldn't reach the server. Try again; you won't be charged twice." : null
  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? id

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cart</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-2 text-sm">
          {cart.items.map(({ productId, quantity }) => (
            <li key={productId} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{nameOf(productId)}</span>
              <span className="flex shrink-0 items-center gap-1">
                <Button size="icon-sm" variant="outline" aria-label="Decrease" onClick={() => cart.setQty(productId, quantity - 1)}>−</Button>
                <span className="w-6 text-center tabular-nums">{quantity}</span>
                <Button size="icon-sm" variant="outline" aria-label="Increase" onClick={() => cart.setQty(productId, quantity + 1)}>+</Button>
              </span>
            </li>
          ))}
        </ul>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            setCoupon(couponInput.trim() || null)
          }}
        >
          <Input placeholder="Coupon code" value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase())} aria-label="Coupon code" />
          <Button type="submit" variant="secondary">Apply</Button>
        </form>
        {earnedCoupons.length > 0 && !coupon && (
          <div className="flex flex-col gap-1 rounded-md border border-dashed p-2 text-sm">
            {earnedCoupons.map((c) => (
              <div key={c.code} className="flex flex-wrap items-center justify-between gap-2">
                <span>You earned <span className="font-mono font-medium">{c.code}</span>: {c.discountPercentage}% off for being a loyal customer.</span>
                <Button size="sm" variant="secondary" onClick={() => { setCouponInput(c.code); setCoupon(c.code) }}>Use it</Button>
              </div>
            ))}
          </div>
        )}
        {coupon && !couponError && (
          <button className="self-start text-xs text-muted-foreground underline" onClick={() => { setCoupon(null); setCouponInput("") }}>
            Remove coupon {coupon}
          </button>
        )}
        {couponError && (
          <Alert variant="destructive">
            <AlertDescription>{couponError}</AlertDescription>
          </Alert>
        )}
        {cartError && (
          <Alert variant="destructive">
            <AlertDescription>{cartError}</AlertDescription>
          </Alert>
        )}
        {quote.data?.quote.currencyNotice && !err && (
          <Alert>
            <AlertDescription>{quote.data.quote.currencyNotice}</AlertDescription>
          </Alert>
        )}
        {quote.data && !err && <Breakdown totals={quote.data.quote} />}
      </CardContent>
      <CardFooter className="flex flex-col gap-2">
        {placeError && (
          <Alert variant="destructive">
            <AlertDescription>{placeError}</AlertDescription>
          </Alert>
        )}
        <Button className="w-full" disabled={!!err || quote.isFetching || place.isPending} onClick={() => place.mutate()}>
          {place.isPending ? "Placing order…" : "Place order"}
        </Button>
        <p className="text-xs text-muted-foreground">You'll have 10 minutes to pay.</p>
      </CardFooter>
    </Card>
  )
}
