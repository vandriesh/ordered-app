import { DropdownMenu } from "radix-ui"
import type { CustomerDto } from "@fena/contracts"
import { Button } from "@/components/ui/button"

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")

/** The signed-in demo customer: who they are, where orders ship, their counters (ADR-0010), and switching customer. */
export function UserMenu({ customer, onSignOut }: { customer: CustomerDto; onSignOut: () => void }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="sm" className="gap-2" aria-label={`Account: ${customer.name}`}>
          <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-semibold">
            {initials(customer.name)}
          </span>
          <span className="hidden sm:inline">{customer.name}</span>
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-64 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          <div className="flex flex-col gap-0.5 px-2 py-1.5">
            <span className="font-medium">{customer.name}</span>
            <span className="break-all text-xs text-muted-foreground">{customer.email}</span>
          </div>
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 px-2 py-1.5 text-xs">
            <dt className="text-muted-foreground">Ships to</dt>
            <dd>{customer.deliveryCountry}</dd>
            <dt className="text-muted-foreground">Currency</dt>
            <dd>{customer.orderCurrency}</dd>
            <dt className="text-muted-foreground">Orders</dt>
            <dd>{customer.completedOrdersCount} completed · {customer.abandonedOrdersCount} abandoned</dd>
          </dl>
          <DropdownMenu.Separator className="-mx-1 my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={onSignOut}
            className="cursor-pointer rounded-sm px-2 py-1.5 outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
          >
            Switch customer
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
