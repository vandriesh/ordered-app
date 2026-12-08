import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useLocation, useParams } from "react-router"
import type { Currency, OrderDto } from "@fena/contracts"
import { ChevronRight, TriangleAlert } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Breakdown } from "@/components/Breakdown"
import { Mailbox } from "@/components/Mailbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { cn } from "@/lib/utils"
import { PaymentPanel } from "@/components/PaymentPanel"
import { RefundPanel } from "@/components/RefundPanel"
import { api, ApiError } from "@/lib/api"
import { useDeadlinePassed, useNow } from "@/lib/clock"
import { useDemoViews } from "@/lib/demo"
import { money } from "@/lib/money"
import { isSettling, paymentBadgeVariant, paymentLabel, wasPaid } from "@/lib/status"

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })

/**
 * Refunds are tucked away rather than always on show (Q6, Q11): a paid order offers them under
 * "Problem with this order?", with the deadline shown only once the section is opened.
 */
function ProblemSection({ order }: { order: OrderDto }) {
  const demo = useDemoViews()
  if (order.paymentStatus !== "paid" || !order.refundableUntil) return null
  const canRefund = order.availableActions.includes("refund")
  return (
    <Collapsible className="border-t pt-4 text-sm">
      <CollapsibleTrigger className="group flex items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground data-[state=open]:text-foreground">
        <ChevronRight aria-hidden className="size-4 transition-transform group-data-[state=open]:rotate-90" />
        Problem with this order?
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-3 pt-3 pl-5.5">
        {canRefund ? (
          <>
            <p>You can ask for a full refund until {when(order.refundableUntil)}.</p>
            <RefundPanel order={order} />
            {demo && (
              <p className="rounded-md border border-dashed px-3 py-2 font-mono text-xs text-muted-foreground">
                <span className="font-semibold uppercase tracking-wide">Dev · demo refunds</span>
                <br />
                An odd item count fails the refund's 1st try; the retry completes it. Exactly 3 items fail every try, so the refund shows as delayed and is listed on Alerts.
              </p>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">The refund period for this order ended on {when(order.refundableUntil)}.</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

type Tone = "info" | "success" | "warning" | "muted"

/** "9 min 30 s", "45 s": unambiguous, unlike "9:30" (which reads like a clock time). */
const duration = (secs: number) => (secs >= 60 ? `${Math.floor(secs / 60)} min ${secs % 60} s` : `${secs} s`)

/**
 * One card that sums up where the order stands. The order and payment statuses are tracked
 * separately (ADR-0004), but the customer needs one story; the text explains both where they differ.
 */
function statusSummary(o: OrderDto, windowOpen: boolean): { tone: Tone; title: string; text: ReactNode } {
  switch (o.paymentStatus) {
    case "pending":
      return windowOpen
        ? { tone: "info", title: "Awaiting payment", text: <>Your items are reserved for the next <Countdown deadline={Date.parse(o.expiresAt)} />. Pay before then, or the order expires and they go back on sale.</> }
        : { tone: "warning", title: "Payment window closed", text: "This order wasn't paid in time and will be cancelled shortly. Its items go back on sale." }
    case "paid":
      return { tone: "success", title: "Paid and confirmed", text: `${o.paidAt ? `Paid on ${when(o.paidAt)}. ` : ""}Your order is confirmed and will be delivered to ${o.deliveryCountry}.` }
    case "refund_pending":
      if (o.refundFailedAt) return { tone: "warning", title: "Refund delayed", text: `Refund requested${o.refundRequestedAt ? ` on ${when(o.refundRequestedAt)}` : ""}. The payment provider hasn't confirmed it yet, so our team is checking it by hand. You don't need to do anything.` }
      return { tone: "info", title: "Refund in progress", text: `Refund requested${o.refundRequestedAt ? ` on ${when(o.refundRequestedAt)}` : ""}. The order stays confirmed until the refund completes, then it's cancelled. This page updates by itself.` }
    case "refunded":
      return { tone: "muted", title: "Refunded and cancelled", text: `Refunded${o.refundedAt ? ` on ${when(o.refundedAt)}` : ""}: the full amount has been returned to you. The order is cancelled and its items are back in stock.` }
    case "expired":
      return { tone: "muted", title: "Expired", text: "No payment arrived within 10 minutes, so the order was cancelled. Nothing was charged, and its items are back in stock." }
    case "cancelled":
      return { tone: "muted", title: "Cancelled", text: `You cancelled this order${o.cancelledAt ? ` on ${when(o.cancelledAt)}` : ""}. Nothing was charged. Its items are back on sale${o.couponCode ? `, and coupon ${o.couponCode} can be used again` : ""}.` }
  }
}

/** The only part that changes every second, so each tick re-renders this one span, not the page. */
function Countdown({ deadline }: { deadline: number }) {
  const now = useNow()
  return <span className="font-semibold tabular-nums">{duration(Math.max(0, Math.ceil((deadline - now) / 1000)))}</span>
}

/** The status card and the pay buttons. Re-renders when the order changes and once when the window closes. */
function OrderPaymentStatus({ order }: { order: OrderDto }) {
  const deadline = order.paymentStatus === "pending" ? Date.parse(order.expiresAt) : null
  const passed = useDeadlinePassed(deadline)
  const windowOpen = deadline !== null && !passed
  const { tone, title, text } = statusSummary(order, windowOpen)

  return (
    <>
      <Alert variant={tone} role="status">
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>{text}</AlertDescription>
      </Alert>
      <PaymentPanel order={order} windowOpen={windowOpen} />
    </>
  )
}

export function OrderPage() {
  const { id } = useParams()
  // Set by the cart when the created order's total differs from the preview (ADR-0011).
  const preview = (useLocation().state as { preview?: { totalMinor: number; currency: Currency } } | null)?.preview
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<{ order: OrderDto }>(`/orders/${id}`),
    // ADR-0009: poll while the status can still change by itself (expiry, refund)
    refetchInterval: (q) => (q.state.data && isSettling(q.state.data.order) ? 3000 : false),
  })
  const o = order.data?.order

  if (order.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (order.error instanceof ApiError && order.error.status === 404) return <p className="text-sm">Order not found. <Link className="underline" to="/orders">Back to my orders</Link></p>
  if (!o) return <p className="text-sm text-destructive">Couldn't load the order.</p>

  // Once paid, emails go out: they get a right-hand column, like the cart on the shop page.
  const hasEmails = wasPaid(o)

  return (
    <div
      className={
        hasEmails
          ? "mx-auto grid w-full max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_380px]"
          : "mx-auto w-full max-w-xl"
      }
    >
      <div
        className={cn(
          "flex flex-col gap-4",
          hasEmails && "lg:border-r lg:pr-6"
        )}
      >
        <header className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-lg font-semibold">Order</h1>
            <Badge variant={paymentBadgeVariant(o.paymentStatus)}>
              {paymentLabel(o)}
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
                The total changed since your cart preview: it was{" "}
                {money(preview.totalMinor, preview.currency)}, it's now{" "}
                {money(o.totalMinor, o.currency)}, because a price changed in
                the meantime. Check the details below before you pay.
              </AlertDescription>
            </Alert>
          )}
          <OrderPaymentStatus key={o.id} order={o} />
          <Breakdown totals={o} />
          <ProblemSection order={o} />
        </div>
      </div>
      {hasEmails && (
        <aside className="border-t pt-6 lg:sticky lg:top-4 lg:self-start lg:border-t-0 lg:pt-0">
          <Mailbox order={o} />
        </aside>
      )}
    </div>
  )
}
