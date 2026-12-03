import type { Currency } from "@fena/contracts"

const formatters: Record<Currency, Intl.NumberFormat> = {
  GBP: new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }),
  EUR: new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }),
}

/** Amounts are integers in minor units (pence/cents). */
export function money(minor: number, currency: Currency): string {
  return formatters[currency].format(minor / 100)
}

export function priceIn(priceList: { gbpMinor: number | null; eurMinor: number | null }, currency: Currency): number | null {
  return currency === "GBP" ? priceList.gbpMinor : priceList.eurMinor
}
