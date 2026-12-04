import type { PrismaClient } from "@fena/db";
import type { CatalogCustomer } from "@fena/catalog";
import type { OrderView } from "./orders";

export interface ListOrdersQuery {
  /** Only orders created at or after this moment (the UI's This week / month / year tabs). */
  createdFrom?: Date | undefined;
  /** Opaque, from the previous page's nextCursor. */
  cursor?: string | undefined;
  limit: number;
}

export type ListOrdersResult =
  | { ok: true; orders: OrderView[]; nextCursor: string | null }
  | { ok: false; error: { code: "INVALID_CURSOR"; message: string } };

interface Position {
  createdAt: Date;
  id: string;
}

const encodeCursor = (p: Position) => Buffer.from(JSON.stringify([p.createdAt.toISOString(), p.id])).toString("base64url");

function decodeCursor(cursor: string): Position | null {
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown[];
    const date = new Date(String(createdAt));
    if (typeof createdAt !== "string" || typeof id !== "string" || Number.isNaN(date.getTime())) return null;
    return { createdAt: date, id };
  } catch {
    return null;
  }
}

/**
 * The customer's orders, newest first (R-18, ADR-0008). Keyset pagination on (createdAt, id): the id
 * breaks ties, so a page boundary never skips or repeats an order, and new orders don't shift later pages.
 * Uses the (customerId, createdAt) index.
 */
export async function listOrders(db: PrismaClient, customer: CatalogCustomer, query: ListOrdersQuery): Promise<ListOrdersResult> {
  const after = query.cursor ? decodeCursor(query.cursor) : null;
  if (query.cursor && !after) return { ok: false, error: { code: "INVALID_CURSOR", message: "This cursor is not valid" } };

  const rows = await db.order.findMany({
    where: {
      customerId: customer.id,
      ...(query.createdFrom && { createdAt: { gte: query.createdFrom } }),
      ...(after && {
        OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }],
      }),
    },
    include: { lines: { orderBy: { productId: "asc" } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
  });

  const orders = rows.slice(0, query.limit);
  const last = orders.at(-1);
  return { ok: true, orders, nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null };
}
