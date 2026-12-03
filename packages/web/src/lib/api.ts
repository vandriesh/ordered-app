import { getEmail } from "./session"

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly productId?: string

  constructor(status: number, code: string, message: string, productId?: string) {
    super(message)
    this.status = status
    this.code = code
    this.productId = productId
  }
}

/** Calls orders-api through the Vite proxy, always as the current customer (X-Customer-Email). */
export async function api<T>(path: string, init: { method?: string; body?: unknown; email?: string } = {}): Promise<T> {
  const email = init.email ?? getEmail()
  const headers: Record<string, string> = {}
  if (email) headers["x-customer-email"] = email
  if (init.body !== undefined) headers["content-type"] = "application/json"

  const res = await fetch(`/api${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = data.error ?? {}
    throw new ApiError(res.status, err.code ?? `HTTP_${res.status}`, err.message ?? data.message ?? "Request failed", err.productId)
  }
  return data as T
}
