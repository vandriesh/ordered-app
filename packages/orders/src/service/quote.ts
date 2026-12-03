import type { PrismaClient } from "@fena/db";
import { findProducts, type CatalogCustomer } from "@fena/catalog";
import { quoteOrder, validateCartShape, type QuoteItem, type QuoteResult } from "../domain";

export interface QuoteCommand {
  items: QuoteItem[];
  couponCode?: string | null | undefined;
}

/** Price preview (ADR-0011): reads only, reserves nothing, not binding. */
export async function quoteForCustomer(db: PrismaClient, customer: CatalogCustomer, cmd: QuoteCommand): Promise<QuoteResult> {
  const invalid = validateCartShape(cmd.items);
  if (invalid) return invalid;
  const products = await findProducts(db, cmd.items.map((i) => i.productId));
  return quoteOrder({ customer, products, items: cmd.items, couponCode: cmd.couponCode ?? null });
}
