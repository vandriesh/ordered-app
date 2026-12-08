import { useQuery } from "@tanstack/react-query"
import type { FailedRefundDto, RiskAlertDto } from "@fena/contracts"
import { money } from "@/lib/money"
import { api } from "@/lib/api"

/**
 * Demo back-office view (ADR-0010): customers flagged for review because at least half of at least
 * 4 orders were abandoned. Flag only: nobody is blocked. Not protected, since the app has no auth (G-17).
 */
export function AlertsPage() {
  const alerts = useQuery({
    queryKey: ["alerts"],
    queryFn: () => api<{ alerts: RiskAlertDto[]; failedRefunds: FailedRefundDto[] }>("/alerts"),
    refetchInterval: 5000,
  })

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-lg font-semibold">Alerts</h1>
        <p className="text-sm text-muted-foreground">Staff view (demo): what needs a person.</p>
      </header>
      <header className="flex flex-col gap-1.5">
        <h2 className="text-base font-semibold">Risk flags</h2>
        <p className="text-sm text-muted-foreground">
          Customers flagged for review because many of their orders were abandoned. They can still order.
        </p>
      </header>
      <div>
        {alerts.isPending && <p className="text-sm text-muted-foreground">Loading…</p>}
        {alerts.isError && <p className="text-sm text-destructive">Couldn't load alerts.</p>}
        {alerts.data && alerts.data.alerts.length === 0 && <p className="text-sm text-muted-foreground">No customers flagged.</p>}
        {alerts.data && alerts.data.alerts.length > 0 && (
          <ul className="divide-y">
            {alerts.data.alerts.map((a) => (
              <li key={a.email} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span><span className="font-medium">{a.name}</span> <span className="text-muted-foreground">{a.email}</span></span>
                <span className="tabular-nums text-muted-foreground">
                  {a.abandonedOrdersCount} of {a.completedOrdersCount + a.abandonedOrdersCount} orders abandoned
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <header className="flex flex-col gap-1.5 border-t pt-4">
        <h2 className="text-base font-semibold">Refunds that need a person</h2>
        <p className="text-sm text-muted-foreground">
          The provider kept refusing these refunds, so the worker gave up. The orders stay refund_pending (the customer sees "Refund delayed") until someone checks with the provider.
        </p>
      </header>
      <div>
        {alerts.data && alerts.data.failedRefunds.length === 0 && <p className="text-sm text-muted-foreground">None.</p>}
        {alerts.data && alerts.data.failedRefunds.length > 0 && (
          <ul className="divide-y">
            {alerts.data.failedRefunds.map((r) => (
              <li key={r.orderId} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span><span className="font-medium">{r.customerName}</span> <span className="text-muted-foreground">{r.customerEmail} · order {r.orderId.slice(0, 8)}</span></span>
                <span className="tabular-nums text-muted-foreground">
                  {money(r.totalMinor, r.currency)} · gave up {new Date(r.refundFailedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
