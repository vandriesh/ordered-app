import type { QuoteDto } from "@fena/contracts"
import type { ReactNode } from "react"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { money } from "@/lib/money"

/** Price breakdown shared by the cart preview and the order page (R-08). `onRemoveCoupon` adds a remove button to the discount row (cart only). */
export function Breakdown({ totals, onRemoveCoupon }: { totals: Omit<QuoteDto, "currencyNotice">; onRemoveCoupon?: () => void }) {
  const c = totals.currency
  const vatPct = totals.lines[0] ? totals.lines[0].vatRateBp / 100 : 0
  return (
    <div className="flex flex-col gap-2 text-sm">
      {totals.lines.map((l) => (
        <div key={l.productId} className="flex justify-between gap-2">
          <span>
            {l.productName} × {l.quantity}
            {l.discountPct > 0 && <span className="text-muted-foreground"> (−{l.discountPct}%)</span>}
          </span>
          <span className="tabular-nums">{money(l.netMinor - l.discountMinor, c)}</span>
        </div>
      ))}
      <Separator />
      {/* The working-out: smaller and grey, so the lines and the total stand out. */}
      <div className="flex flex-col gap-1 text-xs text-muted-foreground">
        <Row label="Subtotal" value={money(totals.subtotalMinor, c)} />
        {/* In the cart, an applied coupon keeps its row (even at £0) so it can be removed. */}
        {(totals.discountTotalMinor > 0 || (onRemoveCoupon && totals.couponCode)) && (
          <Row
            label={
              <span className="flex items-center gap-1">
                Discount ({totals.couponCode})
                {onRemoveCoupon && (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    aria-label={`Remove coupon ${totals.couponCode}`}
                    title="Remove coupon"
                    className="-my-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    onClick={onRemoveCoupon}
                  >
                    <X />
                  </Button>
                )}
              </span>
            }
            value={`−${money(totals.discountTotalMinor, c)}`}
          />
        )}
        <Row label={`VAT ${vatPct}%`} value={money(totals.vatTotalMinor, c)} />
      </div>
      <Separator />
      <Row label="Total" value={money(totals.totalMinor, c)} strong />
    </div>
  )
}

function Row({ label, value, strong }: { label: ReactNode; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-center justify-between ${strong ? "text-base font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
