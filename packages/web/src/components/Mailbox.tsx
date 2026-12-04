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
    queryKey: ["emails", order.id],
    queryFn: () => api<{ emails: EmailDto[] }>(`/orders/${order.id}/emails`),
    enabled: paid,
    refetchInterval: (q) => {
      const list = q.state.data?.emails ?? []
      return list.length > 0 && list.every((e) => e.status !== "pending") ? false : 2000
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
      {list.map((e) => (
        <details key={e.id} className="rounded-md border p-3 text-sm">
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
                Gave up after {e.attempts} tries: {e.lastError}. Your order is still confirmed.
              </p>
            )}
            <pre className="whitespace-pre-wrap font-sans">{e.body}</pre>
          </div>
        </details>
      ))}
    </section>
  )
}
