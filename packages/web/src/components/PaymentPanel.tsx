import { useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { OrderDto, PaymentAttemptDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api, ApiError } from "@/lib/api"

type Outcome = "succeed" | "fail"

/**
 * Simulated payment (ADR-0004). Shown only while the server lists "pay" in availableActions.
 * Each click gets a new attempt id; a network retry of the same click reuses it (ADR-0006).
 * `compact` (the order list): Pay now only, no decline simulation.
 */
export function PaymentPanel({ order, windowOpen, compact = false }: { order: OrderDto; windowOpen: boolean; compact?: boolean }) {
  const queryClient = useQueryClient()
  const attemptId = useRef<string | null>(null)
  const [message, setMessage] = useState<{ kind: "error" | "warning"; text: string } | null>(null)

  const pay = useMutation({
    mutationFn: (outcome: Outcome) => {
      attemptId.current ??= crypto.randomUUID()
      return api<{ attempt: PaymentAttemptDto; order: OrderDto }>(`/orders/${order.id}/payments`, {
        method: "POST",
        body: { id: attemptId.current, outcome },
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

  if (!order.availableActions.includes("pay") || !windowOpen) {
    return message?.kind === "error" ? <Alert variant="destructive"><AlertDescription>{message.text}</AlertDescription></Alert> : null
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Button disabled={pay.isPending} onClick={() => pay.mutate("succeed")}>Pay now</Button>
        {!compact && <Button variant="outline" disabled={pay.isPending} onClick={() => pay.mutate("fail")}>Simulate a declined payment</Button>}
      </div>
      {message && (
        <Alert variant={message.kind === "error" ? "destructive" : "warning"}>
          {message.kind === "warning" && <TriangleAlert aria-hidden />}
          <AlertDescription>{message.text}</AlertDescription>
        </Alert>
      )}
    </div>
  )
}
