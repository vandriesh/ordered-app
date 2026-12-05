import { useState } from "react"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { BrowserRouter, Link, Route, Routes } from "react-router"
import type { CustomerDto } from "@fena/contracts"
import { Button } from "@/components/ui/button"
import { Breadcrumbs } from "@/components/Breadcrumbs"
import { EmailGate } from "@/components/EmailGate"
import { UserMenu } from "@/components/UserMenu"
import { OrderPage } from "@/pages/OrderPage"
import { AlertsPage } from "@/pages/AlertsPage"
import { OrdersPage } from "@/pages/OrdersPage"
import { ShopPage } from "@/pages/ShopPage"
import { api, ApiError } from "@/lib/api"
import { useCart } from "@/lib/cart"
import { getEmail, setEmail } from "@/lib/session"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // 4xx answers won't change on retry (not found, rule broken); only retry network/5xx errors
      retry: (failures, err) => !(err instanceof ApiError && err.status < 500) && failures < 2,
    },
    mutations: { retry: false },
  },
})

function Shell({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const cart = useCart(email)
  // Polled: the worker changes the counters and issues loyalty coupons after a payment or refund.
  const me = useQuery({ queryKey: ["me", email], queryFn: () => api<{ customer: CustomerDto }>("/me"), refetchInterval: 5000 })
  const customer = me.data?.customer

  return (
    <div className="mx-auto flex min-h-svh max-w-7xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumbs />
        <div className="flex items-center gap-1 text-sm">
          <nav aria-label="Main" className="flex items-center gap-1">
            <Button asChild variant="ghost" size="sm"><Link to="/orders">My orders</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link to="/alerts">Alerts</Link></Button>
          </nav>
          {customer ? <UserMenu customer={customer} onSignOut={onSignOut} /> : <Button variant="outline" size="sm" onClick={onSignOut}>Switch customer</Button>}
        </div>
      </header>
      {me.isError && <p className="text-sm text-destructive">Couldn't load your profile.</p>}
      {customer && (
        <Routes>
          <Route path="/" element={<ShopPage customer={customer} cart={cart} />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:id" element={<OrderPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
        </Routes>
      )}
    </div>
  )
}

export function App() {
  const [email, setEmailState] = useState(getEmail)
  const signIn = (e: string | null) => {
    setEmail(e)
    setEmailState(e)
    queryClient.clear() // never show one customer's cached data to another
    window.history.replaceState(null, "", "/") // and don't keep the previous customer's page open
  }

  return (
    <QueryClientProvider client={queryClient}>
      {email ? (
        <BrowserRouter>
          <Shell key={email} email={email} onSignOut={() => signIn(null)} />
        </BrowserRouter>
      ) : (
        <EmailGate onSignedIn={signIn} />
      )}
    </QueryClientProvider>
  )
}

export default App
