import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { OrderDto, PaymentAttemptDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"
import { useDemoViews } from "@/lib/demo"
import { DevBox } from "@/components/DevBox"

type Outcome = "succeed" | "fail"
type Simulate = "email_fails_once"

/**
 * Simulated payment (ADR-0004). Shown only while the server lists "pay" in availableActions.
 * Each click gets a new attempt id; a network retry of the same click reuses it (ADR-0006).
 * Cancel (G-24) sits in the same row: it asks once, then frees the stock and the coupon.
 * `compact` (the order list): Pay now only, no decline simulation, no cancel, no Dev box.
 * In the demo, a Dev box offers a payment whose confirmation email fails its 1st try (ADR-0003).
 */
export function PaymentPanel({ order, windowOpen, compact = false }: { order: OrderDto; windowOpen: boolean; compact?: boolean }) {
  const queryClient = useQueryClient()
  const attemptId = useRef<string | null>(null)
  const [message, setMessage] = useState<{ kind: "error" | "warning"; text: string } | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const demo = useDemoViews()

  const pay = useMutation({
    mutationFn: ({ outcome, simulate }: { outcome: Outcome; simulate?: Simulate }) => {
      attemptId.current ??= crypto.randomUUID()
      return api<{ attempt: PaymentAttemptDto; order: OrderDto }>(`/orders/${order.id}/payments`, {
        method: "POST",
        body: { id: attemptId.current, outcome, ...(simulate && { simulate }) },
      })
    },
    retry: (count, err) => !(err instanceof ApiError) && count < 2, // retry network errors only, same attempt id
    onSuccess: (res) => {
      attemptId.current = null
      queryClient.setQueryData(["order", order.id], { order: res.order })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      setMessage(res.attempt.outcome === "failed" ? { kind: "warning", text: "The payment was declined. Nothing was charged; you can try again." } : null)
    },
    onError: (err) => {
      attemptId.current = null
      setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Couldn't reach the server. Please try again." })
      void queryClient.invalidateQueries({ queryKey: ["order", order.id] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
    },
  })

  const cancel = useMutation({
    mutationFn: () => api<{ order: OrderDto }>(`/orders/${order.id}/cancel`, { method: "POST" }),
    retry: (count, err) => !(err instanceof ApiError) && count < 2, // idempotent by state (ADR-0006)
    onSuccess: (res) => {
      setConfirmingCancel(false)
      setMessage(null)
      queryClient.setQueryData(["order", order.id], { order: res.order })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
    },
    onError: (err) => {
      setMessage({ kind: "error", text: err instanceof ApiError ? err.message : "Couldn't reach the server. Please try again." })
      void queryClient.invalidateQueries({ queryKey: ["order", order.id] })
    },
  })
  const busy = pay.isPending || cancel.isPending
  const canCancel = !compact && order.availableActions.includes("cancel")

  if (!order.availableActions.includes("pay") || !windowOpen) {
    return message?.kind === "error" ? <Alert variant="destructive"><AlertDescription>{message.text}</AlertDescription></Alert> : null
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => pay.mutate({ outcome: "succeed" })}>Pay now</Button>
        {!compact && <Button variant="outline" disabled={busy} onClick={() => pay.mutate({ outcome: "fail" })}>Simulate a declined payment</Button>}
        {canCancel && <Button variant="ghost" className="ml-auto text-destructive hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20" disabled={busy || confirmingCancel} onClick={() => setConfirmingCancel(true)}>Cancel order</Button>}
      </div>
      {canCancel && confirmingCancel && (
        <div className="flex flex-col gap-2 text-sm">
          <p>Cancel this order? Nothing has been charged. Its items go back on sale{order.couponCode ? ` and coupon ${order.couponCode} can be used again` : ""}.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" disabled={busy} onClick={() => cancel.mutate()}>Yes, cancel</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmingCancel(false)}>Keep the order</Button>
          </div>
        </div>
      )}
      {demo && !compact && (
        <DevBox title="demo payment">
          <Button variant="outline" size="sm" disabled={busy} onClick={() => pay.mutate({ outcome: "succeed", simulate: "email_fails_once" })}>
            Pay, email fails 1st try
          </Button>
          <span>The confirmation email's 1st try fails; the retry sends it. Watch it in the delivery log.</span>
        </DevBox>
      )}
      {message && (
        <Alert variant={message.kind === "error" ? "destructive" : "warning"}>
          {message.kind === "warning" && <TriangleAlert aria-hidden />}
          <AlertDescription>{message.text}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}
