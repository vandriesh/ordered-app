import { useQuery } from "@tanstack/react-query"
import { Link, useLocation, useParams } from "react-router"
import type { Currency, OrderDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Breakdown } from "@/components/Breakdown"
import { Mailbox } from "@/components/Mailbox"
import { PaymentPanel } from "@/components/PaymentPanel"
import { RefundPanel } from "@/components/RefundPanel"
import { api, ApiError } from "@/lib/api"
import { useNow } from "@/lib/clock"
import { money } from "@/lib/money"
import { isSettling, ORDER_LABEL, orderHint, PAYMENT_HINT, PAYMENT_LABEL, paymentBadgeVariant } from "@/lib/status"

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })

/**
 * Refunds are tucked away rather than always on show (Q6, Q11): a paid order offers them under
 * "Problem with this order?", with the deadline shown only once the section is opened.
 */
function ProblemSection({ order }: { order: OrderDto }) {
  if (order.paymentStatus !== "paid" || !order.refundableUntil) return null
  const canRefund = order.availableActions.includes("refund")
  return (
    <details className="group rounded-md border px-3 py-2 text-sm">
      <summary className="cursor-pointer select-none font-medium text-muted-foreground group-open:text-foreground">Problem with this order?</summary>
      <div className="flex flex-col gap-3 pt-3">
        {canRefund ? (
          <>
            <p>You can ask for a full refund until {when(order.refundableUntil)}.</p>
            <RefundPanel order={order} />
          </>
        ) : (
          <p className="text-muted-foreground">The refund period for this order ended on {when(order.refundableUntil)}.</p>
        )}
      </div>
    </details>
  )
}

function useCountdown(until: string | undefined): string | null {
  const now = useNow()
  if (!until) return null
  const ms = Math.max(0, Date.parse(until) - now)
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

export function OrderPage() {
  const { id } = useParams()
  // Set by the cart when the created order's total differs from the preview (ADR-0011).
  const preview = (useLocation().state as { preview?: { totalMinor: number; currency: Currency } } | null)?.preview
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<{ order: OrderDto }>(`/orders/${id}`),
    // ADR-0009: poll while the status can still change by itself (expiry, refund)
    refetchInterval: (q) => (q.state.data && isSettling(q.state.data.order.paymentStatus) ? 3000 : false),
  })
  const o = order.data?.order
  const countdown = useCountdown(o?.paymentStatus === "pending" ? o.expiresAt : undefined)

  if (order.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (order.error instanceof ApiError && order.error.status === 404) return <p className="text-sm">Order not found. <Link className="underline" to="/orders">Back to my orders</Link></p>
  if (!o) return <p className="text-sm text-destructive">Couldn't load the order.</p>

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Order <Link to="/orders" className="ml-2 text-sm font-normal text-muted-foreground underline-offset-4 hover:underline">← My orders</Link></CardTitle>
          <Badge variant={paymentBadgeVariant(o.paymentStatus)}>
            {PAYMENT_LABEL[o.paymentStatus]}
          </Badge>
        </div>
        <CardDescription className="break-all">
          {o.id} · {new Date(o.createdAt).toLocaleString()} · ships to {o.deliveryCountry}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {o.paymentStatus === "pending" && preview && (
          <Alert>
            <AlertDescription>
              The total changed since your cart preview: it was {money(preview.totalMinor, preview.currency)}, it's now {money(o.totalMinor, o.currency)}, because a price changed in the meantime. Check the details below before you pay.
            </AlertDescription>
          </Alert>
        )}
        {countdown && countdown !== "0:00" && (
          <p className="text-sm">
            Pay within <span className="font-semibold tabular-nums">{countdown}</span> or the order expires.
          </p>
        )}
        {o.paymentStatus === "pending" && countdown === "0:00" && (
          <p className="text-sm text-muted-foreground">The payment window has closed. This order will be cancelled shortly.</p>
        )}
        {o.paymentStatus === "expired" && (
          <p className="text-sm text-muted-foreground">This order wasn't paid within 10 minutes, so it was cancelled. Its items are back in stock.</p>
        )}
        {o.paymentStatus === "paid" && o.paidAt && (
          <p className="text-sm">Paid on {new Date(o.paidAt).toLocaleString()}. Your order is confirmed.</p>
        )}
        {o.paymentStatus === "refund_pending" && (
          <p className="text-sm">Refund requested{o.refundRequestedAt && ` on ${new Date(o.refundRequestedAt).toLocaleString()}`}. We're processing it; this page updates by itself.</p>
        )}
        {o.paymentStatus === "refunded" && (
          <p className="text-sm">Refunded{o.refundedAt && ` on ${new Date(o.refundedAt).toLocaleString()}`}. The order is cancelled and its items are back in stock.</p>
        )}
        <PaymentPanel order={o} windowOpen={countdown !== "0:00"} />
        {/* Both statuses, each explained: payment is about the money, the order is about delivery (ADR-0004). */}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-md border p-3 text-sm">
          <dt className="text-muted-foreground">Payment</dt>
          <dd><span className="font-medium">{PAYMENT_LABEL[o.paymentStatus]}</span>: {PAYMENT_HINT[o.paymentStatus]}</dd>
          <dt className="text-muted-foreground">Order</dt>
          <dd><span className="font-medium">{ORDER_LABEL[o.orderStatus]}</span>: {orderHint(o)}</dd>
        </dl>
        <Breakdown totals={o} />
        <ProblemSection order={o} />
        <Mailbox order={o} />
      </CardContent>
    </Card>
  )
}
