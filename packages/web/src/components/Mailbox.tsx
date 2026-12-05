import { useQuery } from "@tanstack/react-query"
import type { EmailDto, OrderDto } from "@fena/contracts"
import { Badge } from "@/components/ui/badge"
import { api } from "@/lib/api"

/**
 * The demo Mailbox for one order (ADR-0003). The email is sent by the worker after payment, so it
 * isn't here at first: poll until it's either sent or given up on.
 */
export function Mailbox({ order }: { order: OrderDto }) {
  const paid = order.paymentStatus !== "pending" && order.paymentStatus !== "expired"
  const emails = useQuery({
    queryKey: ["emails", order.id, order.paymentStatus],
    queryFn: () => api<{ emails: EmailDto[] }>(`/orders/${order.id}/emails`),
    enabled: paid,
    // Poll until every email this order should have (confirmation, + refund once refunded) is in.
    refetchInterval: (q) => {
      const list = q.state.data?.emails ?? []
      const expected = order.paymentStatus === "refunded" ? 2 : 1
      return list.length >= expected ? false : 2000
    },
  })
  if (!paid) return null
  const list = emails.data?.emails ?? []

  return (
    <section className="flex flex-col gap-2 border-t pt-4">
      <h2 className="text-sm font-medium">Emails</h2>
      {list.length === 0 && (
        <p className="text-sm text-muted-foreground">Confirmation email: sending… (it doesn't hold up your order; failed tries are retried)</p>
      )}
      {order.paymentStatus === "refunded" && !list.some((e) => e.kind === "refund_confirmation") && (
        <p className="text-sm text-muted-foreground">Refund email: sending…</p>
      )}
      {/* A plain list with dividers, not boxes: this already sits inside the order card. */}
      <div className="flex flex-col divide-y">
      {list.map((e) => (
        <details key={e.id} className="py-2 text-sm">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2">
            <span className="font-medium">{e.subject}</span>
            {e.status === "sent" && <Badge variant="secondary">Sent{e.attempts > 1 ? ` on try ${e.attempts}` : ""}</Badge>}
            {e.status === "dead" && <Badge variant="destructive">Not delivered</Badge>}
          </summary>
          <div className="mt-2 flex flex-col gap-2">
            <p className="text-muted-foreground break-all">
              To {e.to}
              {e.sentAt && ` · ${new Date(e.sentAt).toLocaleString()}`}
            </p>
            {e.status === "dead" && (
              <p className="text-destructive">
                {e.failureReason} We tried {e.attempts} times. Your order is still confirmed.
              </p>
            )}
            <pre className="whitespace-pre-wrap font-sans">{e.body}</pre>
          </div>
        </details>
      ))}
      </div>
    </section>
  )
}
