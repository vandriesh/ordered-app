import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Tabs } from "radix-ui"
import type { CustomerDto, ProductDto } from "@fena/contracts"
import { CartPanel } from "@/components/CartPanel"
import { ProductCard } from "@/components/ProductCard"
import { api } from "@/lib/api"
import type { CartApi } from "@/lib/cart"

const tabTrigger =
  "flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"

/**
 * Products and cart. Side by side on a wide screen; on a phone they are two tabs, so the cart is one
 * tap away instead of below every product. The Cart tab shows the item count and pops when something is added.
 */
export function ShopPage({ customer, cart }: { customer: CustomerDto; cart: CartApi }) {
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<{ products: ProductDto[] }>("/products") })
  const [tab, setTab] = useState<"products" | "cart">("products")
  // Bumped on each add; re-keys the count badge so its pop animation replays (never on first render).
  const [added, setAdded] = useState(0)
  const count = cart.items.reduce((n, i) => n + i.quantity, 0)

  return (
    <Tabs.Root value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="flex flex-col gap-4">
      {/* Phone only: on a wide screen both panes are always shown. */}
      <Tabs.List aria-label="Shop" className="sticky top-0 z-10 -mx-4 flex gap-1 bg-background px-4 py-2 lg:hidden">
        <div className="flex w-full gap-1 rounded-lg bg-muted p-1">
          <Tabs.Trigger value="products" className={tabTrigger}>Products</Tabs.Trigger>
          <Tabs.Trigger value="cart" className={tabTrigger} aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
            Cart
            <span
              key={added}
              aria-hidden
              className={`min-w-5 rounded-full px-1.5 text-xs tabular-nums ${count > 0 ? "bg-primary text-primary-foreground" : "bg-muted-foreground/20"} ${added > 0 ? "animate-in zoom-in-50 duration-300 motion-reduce:animate-none" : ""}`}
            >
              {count}
            </span>
          </Tabs.Trigger>
        </div>
      </Tabs.List>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* forceMount + hidden: a phone shows one tab, a wide screen shows both. */}
        <Tabs.Content value="products" forceMount className="data-[state=inactive]:hidden lg:border-r lg:pr-6 lg:data-[state=inactive]:block">
          <h2 className="mb-3 text-lg font-semibold max-lg:sr-only">Products</h2>
          {products.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
          {products.isError && <p className="text-sm text-destructive">Couldn't load products.</p>}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.data?.products.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                currency={customer.orderCurrency}
                inCart={cart.cart[p.id] ?? 0}
                onAdd={() => {
                  cart.add(p.id)
                  setAdded((n) => n + 1)
                }}
              />
            ))}
          </div>
        </Tabs.Content>
        <Tabs.Content value="cart" forceMount className="data-[state=inactive]:hidden lg:sticky lg:top-4 lg:self-start lg:data-[state=inactive]:block">
          <CartPanel cart={cart} products={products.data?.products ?? []} earnedCoupons={customer.loyaltyCoupons} onBrowse={() => setTab("products")} />
        </Tabs.Content>
      </div>
    </Tabs.Root>
  )
}
