import { useQuery } from "@tanstack/react-query"
import { api } from "./api"

/**
 * Whether the API runs with the demo staff views on (DEMO_STAFF_VIEWS=on, set by `pnpm dev`). They
 * have no flag of their own, so this asks for one of them: GET /alerts answers 404 when they're off.
 * Dev hints (demo failure triggers) show only then, like the delivery log.
 */
export function useDemoViews(): boolean {
  const probe = useQuery({ queryKey: ["demo-views"], queryFn: () => api("/alerts"), retry: false, staleTime: Infinity })
  return probe.isSuccess
}
