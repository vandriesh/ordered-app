/**
 * The "My orders" tabs (R-18): calendar periods in the browser's timezone. A week runs Monday 00:00 to
 * Sunday 23:59:59. Only the start is sent (createdFrom); no order is dated in the future, so the end is now.
 */
export type Period = "week" | "month" | "year" | "all"

export const PERIODS: { id: Period; label: string }[] = [
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "year", label: "This year" },
  { id: "all", label: "All" },
]

export function periodRange(period: Period, now: Date): { start: Date; end: Date } | null {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate()
  switch (period) {
    case "week": {
      const sinceMonday = (now.getDay() + 6) % 7 // getDay: Sunday = 0 → 6 days since Monday
      const start = new Date(y, m, d - sinceMonday)
      return { start, end: new Date(y, m, d - sinceMonday + 6) }
    }
    case "month":
      return { start: new Date(y, m, 1), end: new Date(y, m + 1, 0) }
    case "year":
      return { start: new Date(y, 0, 1), end: new Date(y, 11, 31) }
    case "all":
      return null
  }
}

/** "Mon 30 Nov – Sun 6 Dec" or "1 Dec – 31 Dec": first and last day, both included, as a person reads it. */
export function formatRange(period: Period, range: { start: Date; end: Date }): string {
  const fmt = new Intl.DateTimeFormat("en-GB", { ...(period === "week" && { weekday: "short" }), day: "numeric", month: "short" })
  return `${fmt.format(range.start)} – ${fmt.format(range.end)}`
}
