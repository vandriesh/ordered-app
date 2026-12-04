import { useState } from "react"
import { useInfiniteQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import type { OrderDto, OrderListDto } from "@fena/contracts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PaymentPanel } from "@/components/PaymentPanel"
import { api } from "@/lib/api"
import { useNow } from "@/lib/clock"
import { money } from "@/lib/money"
import { formatRange, periodRange, PERIODS, type Period } from "@/lib/periods"
import { isSettling, ORDER_LABEL, PAYMENT_LABEL, paymentBadgeVariant } from "@/lib/status"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 20

/** "Oak Desk × 2 + 1 more" */
function itemSummary(o: OrderDto): string {
  const [first, ...rest] = o.lines
  if (!first) return ""
  return `${first.productName} × ${first.quantity}${rest.length ? ` + ${rest.length} more` : ""}`
}

function OrderRow({ order, now }: { order: OrderDto; now: number }) {
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link to={`/orders/${order.id}`} className="font-mono font-medium underline-offset-4 hover:underline">
            {order.id.slice(0, 8)}
          </Link>
          <span className="text-muted-foreground">{new Date(order.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
        </div>
        <p className="truncate text-sm">{itemSummary(order)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:justify-end">
        <span className="font-semibold tabular-nums">{money(order.totalMinor, order.currency)}</span>
        <div className="flex flex-col items-start sm:items-end">
          <Badge variant={paymentBadgeVariant(order.paymentStatus)}>{PAYMENT_LABEL[order.paymentStatus]}</Badge>
          {ORDER_LABEL[order.orderStatus] !== PAYMENT_LABEL[order.paymentStatus] && (
            <span className="text-xs text-muted-foreground">{ORDER_LABEL[order.orderStatus]}</span>
          )}
        </div>
        {/* Pay only, same component and rule as the order page; refunds live on the order page (Q5, Q11). */}
        <PaymentPanel order={order} windowOpen={Date.parse(order.expiresAt) > now} compact />
      </div>
    </li>
  )
}

/** "My orders" (R-18): newest first, 20 at a time, filtered by calendar period. */
export function OrdersPage() {
  const [period, setPeriod] = useState<Period>("all")
  const range = periodRange(period, new Date())
  const createdFrom = range?.start.toISOString()

  const orders = useInfiniteQuery({
    queryKey: ["orders", createdFrom ?? "all"],
    queryFn: ({ pageParam }) => {
      const q = new URLSearchParams({ limit: String(PAGE_SIZE) })
      if (createdFrom) q.set("createdFrom", createdFrom)
      if (pageParam) q.set("cursor", pageParam)
      return api<OrderListDto>(`/orders?${q}`)
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    // Poll while something on the list can change by itself (expiry, background refund). SSE is the production path.
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.orders.some((o) => isSettling(o.paymentStatus))) ? 3000 : false),
  })
  const rows = orders.data?.pages.flatMap((p) => p.orders) ?? []
  // Ticks only while an order can still be paid, so its Pay button disappears at the deadline, not on the next poll.
  const now = useNow(rows.some((o) => o.paymentStatus === "pending") ? 1000 : null)

  return (
    <Card className="mx-auto w-full max-w-3xl">
      <CardHeader className="gap-3">
        <CardTitle>My orders</CardTitle>
        <div role="tablist" aria-label="Period" className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1 sm:flex sm:w-fit">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={period === p.id}
              onClick={() => setPeriod(p.id)}
              className={cn(
                "whitespace-nowrap rounded-md px-1 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm",
                period === p.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <CardDescription>{range ? formatRange(period, range) : "All your orders, newest first."}</CardDescription>
      </CardHeader>
      <CardContent>
        {orders.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
        {orders.isError && <p className="text-sm text-destructive">Couldn't load your orders.</p>}
        {orders.isSuccess && rows.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {period === "all" ? <>No orders yet. <Link to="/" className="underline">Start shopping</Link></> : "No orders in this period."}
          </p>
        )}
        <ul className="divide-y">{rows.map((o) => <OrderRow key={o.id} order={o} now={now} />)}</ul>
        {orders.hasNextPage && (
          <div className="flex justify-center pt-4">
            <Button variant="outline" disabled={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()}>
              {orders.isFetchingNextPage ? "Loading…" : "Load more"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
