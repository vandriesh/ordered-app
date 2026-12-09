import type { ReactNode } from "react"

/**
 * A dashed "Dev" box: demo-only controls and hints (DEMO_STAFF_VIEWS=on, set by `pnpm dev`).
 * Callers render it only when useDemoViews() is true.
 */
export function DevBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-dashed px-3 py-2 font-mono text-xs text-muted-foreground">
      <span className="font-semibold uppercase tracking-wide">Dev · {title}</span>
      {children}
    </div>
  )
}
