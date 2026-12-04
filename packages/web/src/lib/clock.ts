import { useEffect, useState } from "react"

/**
 * The current time, refreshed every `intervalMs`, so components can compare against deadlines
 * without calling Date.now() during render. `null` stops the clock when nothing needs it.
 */
export function useNow(intervalMs: number | null = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (intervalMs === null) return
    const t = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}
