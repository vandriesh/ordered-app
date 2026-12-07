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

/**
 * Whether `deadline` (epoch ms) has passed. Unlike useNow, it re-renders once, when the deadline
 * passes, instead of every tick. `null`: no deadline, never passes.
 */
export function useDeadlinePassed(deadline: number | null): boolean {
  // Already passed on mount (e.g. an old order opened from the list): closed from the first render.
  const [passedAt, setPassedAt] = useState(() => (deadline !== null && Date.now() >= deadline ? deadline : null))
  useEffect(() => {
    if (deadline === null) return
    const t = setTimeout(() => setPassedAt(deadline), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(t)
  }, [deadline])
  return deadline !== null && passedAt === deadline
}
