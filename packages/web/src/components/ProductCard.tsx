import type { Currency, ProductDto } from "@fena/contracts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { money, priceIn } from "@/lib/money"

function stockLabel(p: ProductDto): { text: string; variant: "secondary" | "outline" | "destructive" } {
  if (p.inStock > 0) return p.inStock <= 3 ? { text: `Only ${p.inStock} left`, variant: "outline" } : { text: "In stock", variant: "secondary" }
  return p.allowSellingWhenOutOfStock ? { text: "Backorder", variant: "outline" } : { text: "Sold out", variant: "destructive" }
}

export function ProductCard({ product, currency, inCart, onAdd }: { product: ProductDto; currency: Currency; inCart: number; onAdd: () => void }) {
  const preferred = priceIn(product.priceList, currency)
  const other: Currency = currency === "GBP" ? "EUR" : "GBP"
  const fallback = priceIn(product.priceList, other)
  const stock = stockLabel(product)
  const canAdd = product.allowSellingWhenOutOfStock || inCart < product.inStock

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle>{product.name}</CardTitle>
          <Badge variant={stock.variant}>{stock.text}</Badge>
        </div>
        <CardDescription>{product.shortDescription}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto">
        {preferred !== null ? (
          <p className="text-lg font-medium">{money(preferred, currency)}</p>
        ) : (
          // ADR-0005: shown, not hidden, so the currency rule is visible
          <p className="text-lg font-medium">
            {money(fallback!, other)} <span className="text-xs font-normal text-muted-foreground">only sold in {other}</span>
          </p>
        )}
        <p className="text-xs text-muted-foreground">excl. VAT{product.category ? ` · ${product.category}` : ""}</p>
      </CardContent>
      <CardFooter>
        <Button className="w-full" disabled={!canAdd} onClick={onAdd}>
          {inCart > 0 ? `Add another (${inCart} in cart)` : "Add to cart"}
        </Button>
      </CardFooter>
    </Card>
  )
}
