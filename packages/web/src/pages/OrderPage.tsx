import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useLocation, useParams } from "react-router"
import type { Currency, OrderDto } from "@fena/contracts"
import { TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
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

/** "9 min 30 s", "45 s": unambiguous, unlike "9:30" (which reads like a clock time). */
const duration = (secs: number) => (secs >= 60 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : `${secs} s`)

/** What the payment status means for the money (after the payment window; pending is one combined card). */
function paymentCard(o: OrderDto): { tone: Tone; text: ReactNode } {
  switch (o.paymentStatus) {
    case "pending":
      return { tone: "info", text: "We're waiting for your payment." }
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

/**
 * While the order waits for payment, one card says it all: the items are held for a limited time.
 * After that, two cards: Payment (the money) and Order (the delivery), so the two statuses can't be confused.
 */
function StatusCards({ order, secondsLeft }: { order: OrderDto; secondsLeft: number | null }) {
  if (order.paymentStatus === "pending") {
    const open = secondsLeft !== null && secondsLeft > 0
    return (
      <Alert variant={open ? "info" : "warning"} role="status">
        <AlertTitle>{open ? "Awaiting payment" : "Payment window closed"}</AlertTitle>
        <AlertDescription>
          {open ? (
            <>Your items are reserved for the next <span className="font-semibold tabular-nums">{duration(secondsLeft)}</span>. Pay before then, or the order expires and they go back on sale.</>
          ) : (
            "This order wasn't paid in time and will be cancelled shortly. Its items go back on sale."
          )}
        </AlertDescription>
      </Alert>
    )
  }
  const cards = [
    { label: "Payment", status: PAYMENT_LABEL[order.paymentStatus], ...paymentCard(order) },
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

/** Whole seconds left until `until` (0 once it has passed), or null when there's no deadline. */
function useSecondsLeft(until: string | undefined): number | null {
  const now = useNow()
  if (!until) return null
  return Math.max(0, Math.floor((Date.parse(until) - now) / 1000))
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
  const secondsLeft = useSecondsLeft(o?.paymentStatus === "pending" ? o.expiresAt : undefined)

  if (order.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (order.error instanceof ApiError && order.error.status === 404) return <p className="text-sm">Order not found. <Link className="underline" to="/orders">Back to my orders</Link></p>
  if (!o) return <p className="text-sm text-destructive">Couldn't load the order.</p>

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">Order</h1>
          <Badge variant={paymentBadgeVariant(o.paymentStatus)}>
            {PAYMENT_LABEL[o.paymentStatus]}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Placed {when(o.createdAt)} · ships to {o.deliveryCountry}
        </p>
      </header>
      <div className="flex flex-col gap-4">
        {o.paymentStatus === "pending" && preview && (
          <Alert variant="warning">
            <TriangleAlert aria-hidden />
            <AlertDescription>
              The total changed since your cart preview: it was {money(preview.totalMinor, preview.currency)}, it's now {money(o.totalMinor, o.currency)}, because a price changed in the meantime. Check the details below before you pay.
            </AlertDescription>
          </Alert>
        )}
        <StatusCards order={o} secondsLeft={secondsLeft} />
        <PaymentPanel order={o} windowOpen={secondsLeft !== 0} />
        <Breakdown totals={o} />
        <ProblemSection order={o} />
        <Mailbox order={o} />
      </div>
    </div>
  )
}
