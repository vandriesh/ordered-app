import { useQuery } from "@tanstack/react-query"
import type { CustomerDto, ProductDto } from "@fena/contracts"
import { CartPanel } from "@/components/CartPanel"
import { ProductCard } from "@/components/ProductCard"
import { api } from "@/lib/api"
import type { CartApi } from "@/lib/cart"

export function ShopPage({ customer, cart }: { customer: CustomerDto; cart: CartApi }) {
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<{ products: ProductDto[] }>("/products") })

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      {/* Divider between products and cart: a rule right of the products (full height) side by side, a top rule on the cart when stacked. */}
      <section className="lg:border-r lg:pr-6">
        <h2 className="mb-3 text-lg font-semibold">Products</h2>
        {products.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
        {products.isError && <p className="text-sm text-destructive">Couldn't load products.</p>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.data?.products.map((p) => (
            <ProductCard key={p.id} product={p} currency={customer.orderCurrency} inCart={cart.cart[p.id] ?? 0} onAdd={() => cart.add(p.id)} />
          ))}
        </div>
      </section>
      <aside className="border-t pt-6 lg:sticky lg:top-4 lg:self-start lg:border-t-0 lg:pt-0">
        <CartPanel cart={cart} products={products.data?.products ?? []} earnedCoupons={customer.loyaltyCoupons} />
      </aside>
    </div>
  )
}
