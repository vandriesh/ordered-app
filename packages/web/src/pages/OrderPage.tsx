import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Link, useParams } from "react-router"
import type { OrderDto, PaymentStatus } from "@fena/contracts"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Breakdown } from "@/components/Breakdown"
import { Mailbox } from "@/components/Mailbox"
import { PaymentPanel } from "@/components/PaymentPanel"
import { RefundPanel } from "@/components/RefundPanel"
import { api, ApiError } from "@/lib/api"

const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  expired: "Expired",
  refund_pending: "Refund in progress",
  refunded: "Refunded",
}

function useCountdown(until: string | undefined): string | null {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (!until) return null
  const ms = Math.max(0, Date.parse(until) - now)
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

export function OrderPage() {
  const { id } = useParams()
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api<{ order: OrderDto }>(`/orders/${id}`),
    // ADR-0009: poll while the status can still change by itself (expiry, refund)
    refetchInterval: (q) => (["pending", "refund_pending"].includes(q.state.data?.order.paymentStatus ?? "") ? 3000 : false),
  })
  const o = order.data?.order
  const countdown = useCountdown(o?.paymentStatus === "pending" ? o.expiresAt : undefined)

  if (order.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>
  if (order.error instanceof ApiError && order.error.status === 404) return <p className="text-sm">Order not found. <Link className="underline" to="/">Back to shop</Link></p>
  if (!o) return <p className="text-sm text-destructive">Couldn't load the order.</p>

  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Order</CardTitle>
          <Badge variant={o.paymentStatus === "paid" ? "default" : o.paymentStatus === "expired" || o.paymentStatus === "refunded" ? "destructive" : "secondary"}>
            {PAYMENT_LABEL[o.paymentStatus]}
          </Badge>
        </div>
        <CardDescription className="break-all">
          {o.id} · {new Date(o.createdAt).toLocaleString()} · ships to {o.deliveryCountry}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
        <RefundPanel order={o} />
        <Breakdown totals={o} />
        <Mailbox order={o} />
      </CardContent>
    </Card>
  )
}
