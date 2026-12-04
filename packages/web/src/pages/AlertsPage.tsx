import { useQuery } from "@tanstack/react-query"
import type { RiskAlertDto } from "@fena/contracts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { api } from "@/lib/api"

/**
 * Demo back-office view (ADR-0010): customers flagged for review because at least half of at least
 * 4 orders were abandoned. Flag only: nobody is blocked. Not protected, since the app has no auth (G-17).
 */
export function AlertsPage() {
  const alerts = useQuery({
    queryKey: ["alerts"],
    queryFn: () => api<{ alerts: RiskAlertDto[] }>("/alerts"),
    refetchInterval: 5000,
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Risk alerts</CardTitle>
        <CardDescription>
          Staff view (demo): customers flagged for review because many of their orders were abandoned. They can still order.
        </CardDescription>
      </CardHeader>
      <CardContent>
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
      </CardContent>
    </Card>
  )
}
