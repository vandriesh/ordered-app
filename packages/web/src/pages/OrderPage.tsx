import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useLocation, useParams } from "react-router"
import type { Currency, OrderDto } from "@fena/contracts"
import { TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Breakdown } from "@/components/Breakdown"
import { Mailbox } from "@/components/Mailbox"
import { PaymentPanel } from "@/components/PaymentPanel"
import { RefundPanel } from "@/components/RefundPanel"
import { api, ApiError } from "@/lib/api"
import { useNow } from "@/lib/clock"
import { money } from "@/lib/money"
import { isSettling, ORDER_LABEL, PAYMENT_LABEL, paymentBadgeVariant } from "@/lib/status"

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })

/**
 * Refunds are tucked away rather than always on show (Q6, Q11): a paid order offers them under
 * "Problem with this order?", with the deadline shown only once the section is opened.
 */
function ProblemSection({ order }: { order: OrderDto }) {
  if (order.paymentStatus !== "paid" || !order.refundableUntil) return null
  const canRefund = order.availableActions.includes("refund")
  return (
    <details className="group border-t pt-4 text-sm">
      <summary className="cursor-pointer select-none font-medium text-muted-foreground hover:text-foreground group-open:text-foreground">Problem with this order?</summary>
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

type Tone = "info" | "success" | "warning" | "muted"

/** What the payment status means for the money right now; the countdown and dates live here, nowhere else. */
function paymentCard(o: OrderDto, countdown: string | null): { tone: Tone; text: ReactNode } {
  switch (o.paymentStatus) {
    case "pending":
      return countdown && countdown !== "0:00"
        ? { tone: "info", text: <>Pay within <span className="font-semibold tabular-nums">{countdown}</span> or the order expires.</> }
        : { tone: "warning", text: "The payment window has closed. This order will be cancelled shortly." }
    case "paid":
      return { tone: "success", text: o.paidAt ? `Paid on ${when(o.paidAt)}.` : "We've received your payment." }
    case "expired":
      return { tone: "muted", text: "No payment arrived within 10 minutes, so nothing was charged." }
    case "refund_pending":
      return { tone: "info", text: `Refund requested${o.refundRequestedAt ? ` on ${when(o.refundRequestedAt)}` : ""}. We're processing it; this page updates by itself.` }
    case "refunded":
      return { tone: "muted", text: `Refunded${o.refundedAt ? ` on ${when(o.refundedAt)}` : ""}. The full amount has been returned to you.` }
  }
}

/** What the order status means for delivery. Cancelled says why, since expiry and refund both end there (ADR-0004). */
function orderCard(o: OrderDto): { tone: Tone; text: string } {
  switch (o.orderStatus) {
    case "awaiting_payment":
      return { tone: "info", text: "Your items are reserved and will be confirmed once you pay." }
    case "confirmed":
      return o.paymentStatus === "refund_pending"
        ? { tone: "info", text: "Still confirmed until the refund completes; then it will be cancelled." }
        : { tone: "success", text: "Your order is confirmed." }
    case "cancelled":
      return { tone: "muted", text: `${o.paymentStatus === "refunded" ? "Cancelled because it was refunded." : "Cancelled because it wasn't paid in time."} It won't be delivered, and its items are back in stock.` }
  }
}

/** Two info cards: Payment (the money) and Order (the delivery), so the two statuses can't be confused. */
function StatusCards({ order, countdown }: { order: OrderDto; countdown: string | null }) {
  const cards = [
    { label: "Payment", status: PAYMENT_LABEL[order.paymentStatus], ...paymentCard(order, countdown) },
    { label: "Order", status: ORDER_LABEL[order.orderStatus], ...orderCard(order) },
  ]
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((c) => (
        <Alert key={c.label} variant={c.tone} role="status">
          <AlertTitle className="flex items-baseline justify-between gap-2">
            <span>{c.status}</span>
            <span className="text-xs font-normal uppercase tracking-wide opacity-70">{c.label}</span>
          </AlertTitle>
          <AlertDescription>{c.text}</AlertDescription>
        </Alert>
      ))}
    </div>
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
          <CardTitle>Order</CardTitle>
          <Badge variant={paymentBadgeVariant(o.paymentStatus)}>
            {PAYMENT_LABEL[o.paymentStatus]}
          </Badge>
        </div>
        <CardDescription>
          Placed {when(o.createdAt)} · ships to {o.deliveryCountry}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {o.paymentStatus === "pending" && preview && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden />
            <AlertDescription>
              The total changed since your cart preview: it was {money(preview.totalMinor, preview.currency)}, it's now {money(o.totalMinor, o.currency)}, because a price changed in the meantime. Check the details below before you pay.
            </AlertDescription>
          </Alert>
        )}
        <StatusCards order={o} countdown={countdown} />
        <PaymentPanel order={o} windowOpen={countdown !== "0:00"} />
        <Breakdown totals={o} />
        <ProblemSection order={o} />
        <Mailbox order={o} />
      </CardContent>
    </Card>
  )
}
