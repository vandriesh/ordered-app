import { useQuery } from "@tanstack/react-query"
import type { DeliveryTryDto } from "@fena/contracts"
import { useEffect, useState, type ReactNode } from "react"
import { Ban, ChevronRight, CircleCheck, CircleX, Clock, Loader2, Zap } from "lucide-react"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

const EMAIL_NAME: Record<DeliveryTryDto["kind"], string> = {
  order_confirmation: "confirmation email",
  refund_confirmation: "refund email",
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`

/** One log line, decorated by what kind of step it is (event, failed try, retry, sent, gave up). */
function Line({ icon, tone, at, children }: { icon: ReactNode; tone: string; at?: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className={cn("mt-0.5 shrink-0", tone)}>{icon}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
      {at && <span className="shrink-0 tabular-nums text-muted-foreground">{at}</span>}
    </li>
  )
}

function lines(tries: DeliveryTryDto[], waiting: boolean) {
  const start = tries[0] ? Date.parse(tries[0].at) : 0
  const stamp = (iso: string) => `+${secs(Date.parse(iso) - start)}`
  const out: ReactNode[] = []
  const seenEvents = new Set<string>()
  const icon = "size-3.5"
  tries.forEach((t, i) => {
    if (!seenEvents.has(t.eventType)) {
      seenEvents.add(t.eventType)
      out.push(
        <Line key={`e${i}`} icon={<Zap className={icon} />} tone="text-violet-600 dark:text-violet-400">
          <span className="text-muted-foreground">event</span> {t.eventType} <span className="text-muted-foreground">→ send {EMAIL_NAME[t.kind]}</span>
        </Line>,
      )
    }
    if (t.outcome === "ok") {
      out.push(<Line key={`t${i}`} icon={<CircleCheck className={icon} />} tone="text-emerald-600 dark:text-emerald-400" at={stamp(t.at)}>try {t.attempt}: sent</Line>)
      return
    }
    out.push(<Line key={`t${i}`} icon={<CircleX className={icon} />} tone="text-destructive" at={stamp(t.at)}>try {t.attempt} failed: {t.error}</Line>)
    if (t.retryAt) {
      out.push(
        <Line key={`r${i}`} icon={<Clock className={icon} />} tone="text-amber-600 dark:text-amber-400">
          retry scheduled in {secs(Date.parse(t.retryAt) - Date.parse(t.at))} (backoff + jitter)
        </Line>,
      )
    }
    if (t.gaveUp) {
      out.push(<Line key={`g${i}`} icon={<Ban className={icon} />} tone="text-destructive">gave up after {t.attempt} tries: marked not delivered, order unaffected</Line>)
    }
  })
  if (waiting) {
    out.push(
      <Line key="wait" icon={<Loader2 className={cn(icon, "animate-spin")} />} tone="text-muted-foreground">
        <span className="text-muted-foreground">{tries.length === 0 ? "waiting for the worker…" : "waiting for the next try…"}</span>
      </Line>,
    )
  }
  return out
}

/**
 * Demo-only (DEMO_STAFF_VIEWS): what the worker is doing with this order's emails, try by try.
 * Open while sending; once every email is sent or given up on, it folds away after a moment.
 * Hidden when the API doesn't offer the log (404 outside the demo).
 */
export function DeliveryLog({ orderId, done }: { orderId: string; done: boolean }) {
  const log = useQuery({
    queryKey: ["delivery-log", orderId, done],
    queryFn: () => api<{ tries: DeliveryTryDto[] }>(`/orders/${orderId}/delivery-log`),
    refetchInterval: done ? false : 1000,
    retry: false,
  })

  const [open, setOpen] = useState(!done)
  const [prevDone, setPrevDone] = useState(done)
  const [autoCollapse, setAutoCollapse] = useState(false)
  // New activity (e.g. a refund email starts) opens it; finishing schedules the fold.
  if (done !== prevDone) {
    setPrevDone(done)
    if (done) setAutoCollapse(true)
    else setOpen(true)
  }
  useEffect(() => {
    if (!autoCollapse) return
    const t = setTimeout(() => {
      setOpen(false)
      setAutoCollapse(false)
    }, 1500)
    return () => clearTimeout(t)
  }, [autoCollapse])

  if (log.isError) return null
  const tries = log.data?.tries ?? []
  const last = tries.at(-1)
  const summary = !done ? "running" : last?.gaveUp ? "not delivered" : `${tries.length} ${tries.length === 1 ? "try" : "tries"}`

  return (
    <div className="rounded-md border border-dashed font-mono text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-muted-foreground hover:text-foreground"
      >
        <ChevronRight aria-hidden className={cn("size-3.5 transition-transform", open && "rotate-90")} />
        <span className="font-semibold uppercase tracking-wide">Dev · delivery log</span>
        <span className="ml-auto">{summary}</span>
      </button>
      {/* grid-rows 1fr → 0fr animates the height of content with no fixed size. */}
      <div className={cn("grid transition-[grid-template-rows] duration-700 ease-in-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden">
          <div className="flex flex-col gap-2 px-3 pb-3">
            <p className="text-muted-foreground">
              Demo failures: “Pay, email fails 1st try” fails the 1st try, the retry sends. bounce@example.com fails both tries.
            </p>
            <ul className="flex flex-col gap-1">{lines(tries, !done)}</ul>
          </div>
        </div>
      </div>
    </div>
  )
}
