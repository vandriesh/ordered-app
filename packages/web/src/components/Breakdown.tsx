import type { QuoteDto } from "@fena/contracts"
import { Separator } from "@/components/ui/separator"
import { money } from "@/lib/money"

/** Price breakdown shared by the cart preview and the order page (R-08). */
export function Breakdown({ totals }: { totals: Omit<QuoteDto, "currencyNotice"> }) {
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
        {totals.discountTotalMinor > 0 && <Row label={`Discount (${totals.couponCode})`} value={`−${money(totals.discountTotalMinor, c)}`} />}
        <Row label={`VAT ${vatPct}%`} value={money(totals.vatTotalMinor, c)} />
      </div>
      <Separator />
      <Row label="Total" value={money(totals.totalMinor, c)} strong />
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "text-base font-semibold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}
