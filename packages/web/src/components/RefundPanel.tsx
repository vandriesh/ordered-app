import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { OrderDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import { money } from "@/lib/money"

/**
 * Full refund (R-16). Shown only while the server lists "refund" in availableActions (14-day window).
 * Asks once before sending; a repeated request is harmless (idempotent by state, ADR-0006).
 */
export function RefundPanel({ order }: { order: OrderDto }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refund = useMutation({
    mutationFn: () => api<{ order: OrderDto }>(`/orders/${order.id}/refund`, { method: "POST" }),
    retry: (count, err) => !(err instanceof ApiError) && count < 2,
    onSuccess: (res) => {
      setConfirming(false)
      setError(null)
      queryClient.setQueryData(["order", order.id], { order: res.order })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : "Couldn't reach the server. Please try again.")
      void queryClient.invalidateQueries({ queryKey: ["order", order.id] })
    },
  })

  if (!order.availableActions.includes("refund")) {
    return error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null
  }

  return (
    <div className="flex flex-col gap-3">
      {!confirming ? (
        <div>
          <Button variant="outline" onClick={() => setConfirming(true)}>Request a refund</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-md border p-3 text-sm">
          <p>Refund {money(order.totalMinor, order.currency)} in full? This cancels the order.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={refund.isPending} onClick={() => refund.mutate()}>Yes, refund</Button>
            <Button variant="ghost" disabled={refund.isPending} onClick={() => setConfirming(false)}>Keep the order</Button>
          </div>
        </div>
      )}
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    </div>
  )
}
