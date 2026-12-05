import { useQuery } from "@tanstack/react-query"
import type { EmailDto, OrderDto } from "@fena/contracts"
import { Fragment } from "react"
import { Link } from "react-router"
import { ChevronRight, Loader2 } from "lucide-react"
import { DeliveryLog } from "@/components/DeliveryLog"
import { Badge } from "@/components/ui/badge"
import { api } from "@/lib/api"

/**
 * The demo Mailbox for one order (ADR-0003). The email is sent by the worker after payment, so it
 * isn't here at first: poll until it's either sent or given up on.
 */
const LINK = "text-primary underline underline-offset-4"

/** Email bodies are plain text. The demo inbox links the order number to the order page, as a mail client would link it. */
function EmailBody({ text, orderId }: { text: string; orderId: string }) {
  const ref = new RegExp(`(${orderId}|${orderId.slice(0, 8)})`)
  return (
    <pre className="whitespace-pre-wrap break-words font-sans">
      {text.split(ref).map((part, i) =>
        i % 2 === 0 ? <Fragment key={i}>{part}</Fragment> : <Link key={i} to={`/orders/${orderId}`} className={LINK}>{part}</Link>,
      )}
    </pre>
  )
}

export function Mailbox({ order }: { order: OrderDto }) {
  const paid = order.paymentStatus !== "pending" && order.paymentStatus !== "expired"
  const emails = useQuery({
    queryKey: ["emails", order.id, order.paymentStatus],
    queryFn: () => api<{ emails: EmailDto[] }>(`/orders/${order.id}/emails`),
    enabled: paid,
    // Poll until every email this order should have (confirmation, + refund once refunded) is in.
    refetchInterval: (q) => {
      const list = q.state.data?.emails ?? []
      return list.length >= (order.paymentStatus === "refunded" ? 2 : 1) ? false : 1000
    },
  })
  // Wait for the first answer, so a finished order doesn't flash "sending…" or replay the log's fold.
  if (!paid || !emails.data) return null
  const list = emails.data.emails
  const expected = order.paymentStatus === "refunded" ? 2 : 1
  const sending = [
    ...(list.length === 0 ? [{ name: "Confirmation email", note: "Your order is already confirmed; failed tries are retried." }] : []),
    ...(order.paymentStatus === "refunded" && !list.some((e) => e.kind === "refund_confirmation")
      ? [{ name: "Refund email", note: "Your refund is already done; failed tries are retried." }]
      : []),
  ]

  return (
    <section className="flex flex-col gap-2">
      {/* One heading whether the order has one email or two; the order page puts this in its right-hand column. */}
      <h2 className="mb-1 text-lg font-semibold">Emailing</h2>
      {sending.map(({ name, note }) => (
        <div key={name} className="flex flex-col gap-0.5 text-sm">
          <p className="flex items-center gap-2">
            <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
            {name} <span className="text-muted-foreground">· sending…</span>
          </p>
          <p className="pl-6 text-xs text-muted-foreground">{note}</p>
        </div>
      ))}
      {/* A plain list with dividers, not boxes: this already sits inside the order card. */}
      <div className="flex flex-col divide-y">
      {list.map((e) => (
        <details key={e.id} className="group/email py-2 text-sm">
          {/* display:flex hides the native marker, so a chevron shows the row opens. */}
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open/email:rotate-90" />
            <span className="font-medium underline-offset-4 group-hover/email:underline">{e.subject}</span>
            {e.status === "sent" && <Badge variant="secondary">Sent{e.attempts > 1 ? ` on try ${e.attempts}` : ""}</Badge>}
            {e.status === "dead" && <Badge variant="destructive">Not delivered</Badge>}
          </summary>
          <div className="mt-2 flex flex-col gap-2 pl-6">
            <p className="text-muted-foreground break-all">
              To {e.to}
              {e.sentAt && ` · ${new Date(e.sentAt).toLocaleString()}`}
            </p>
            {e.status === "dead" && (
              <p className="text-destructive">
                {e.failureReason} We tried {e.attempts} times. Your order is still confirmed.
              </p>
            )}
            <EmailBody text={e.body} orderId={order.id} />
          </div>
        </details>
      ))}
      </div>
      <DeliveryLog orderId={order.id} done={list.length >= expected} />
    </section>
  )
}
