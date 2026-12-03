import { useState, type FormEvent } from "react"
import type { CustomerDto } from "@fena/contracts"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, ApiError } from "@/lib/api"

const DEMO_EMAILS = ["alice@example.com", "brendan@example.com", "charlotte@example.com", "dana@example.com", "eoin@example.com", "bounce@example.com"]

/** Not authentication (out of scope, ADR-0008): the email only selects which customer we act as. */
export function EmailGate({ onSignedIn }: { onSignedIn: (email: string) => void }) {
  const [email, setEmailInput] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { customer } = await api<{ customer: CustomerDto }>("/me", { email })
      onSignedIn(customer.email)
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? "No customer with this email." : "Couldn't reach the server. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Fena shop</CardTitle>
          <CardDescription>Enter your email to browse and order.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmailInput(e.target.value)} autoFocus />
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Checking…" : "Continue"}
            </Button>
          </form>
          <p className="mt-4 text-xs text-muted-foreground">Demo customers:</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {DEMO_EMAILS.map((d) => (
              <button key={d} type="button" className="rounded border px-2 py-0.5 text-xs hover:bg-muted" onClick={() => setEmailInput(d)}>
                {d}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
