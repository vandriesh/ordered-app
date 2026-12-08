import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, db, clock } = useTestApp();
const DAY = 24 * 3_600_000;

// Brendan and Charlotte have no seeded order history, so these lists hold only what each test creates.
const BRENDAN = "brendan@example.com";
const CHARLOTTE = "charlotte@example.com";
const as = (email: string) => ({ "x-customer-email": email });
const cable = [{ productId: "prd_usb_cable", quantity: 1 }];

async function createOrder(email: string) {
  const id = randomUUID();
  const res = await app.inject({ method: "POST", url: "/orders", headers: as(email), payload: { id, items: cable } });
  expect(res.statusCode).toBe(201);
  return id;
}
const list = (email: string, query = "") => app.inject({ method: "GET", url: `/orders${query}`, headers: as(email) });

describe("GET /orders, the customer's order list (R-18)", () => {
  it("lists only the caller's orders, newest first (ADR-0008)", async () => {
    const first = await createOrder(BRENDAN);
    clock.advance(1000);
    await createOrder(CHARLOTTE);
    clock.advance(1000);
    const second = await createOrder(BRENDAN);

    const res = await list(BRENDAN);

    expect(res.statusCode).toBe(200);
    expect(res.json().orders.map((o: { id: string }) => o.id)).toEqual([second, first]);
    expect(res.json().nextCursor).toBeNull();
  });

  it("each order has the same shape as the detail endpoint, with what can be done now and the refund deadline", async () => {
    const unpaid = await createOrder(BRENDAN);
    const paid = await createOrder(BRENDAN);
    await app.inject({ method: "POST", url: `/orders/${paid}/payments`, headers: as(BRENDAN), payload: { id: randomUUID(), outcome: "succeed" } });

    const orders: { id: string }[] = (await list(BRENDAN)).json().orders;
    const detail = async (id: string) => (await app.inject({ method: "GET", url: `/orders/${id}`, headers: as(BRENDAN) })).json().order;

    const paidDetail = await detail(paid);
    expect(paidDetail).toMatchObject({ availableActions: ["refund"] });
    expect(new Date(paidDetail.refundableUntil).getTime()).toBe(new Date(paidDetail.paidAt).getTime() + 14 * DAY);
    expect(await detail(unpaid)).toMatchObject({ availableActions: ["pay", "cancel"], refundableUntil: null });
    expect(orders.find((o) => o.id === paid)).toEqual(paidDetail);
    expect(orders.find((o) => o.id === unpaid)).toEqual(await detail(unpaid));
  });

  it("pages through every order exactly once, even when orders share a creation time", async () => {
    const ids = [];
    for (let i = 0; i < 7; i++) ids.push(await createOrder(BRENDAN));
    // Same timestamp for all: only the id can break the tie, so a cursor on createdAt alone would skip or repeat.
    await db.order.updateMany({ where: { id: { in: ids } }, data: { createdAt: new Date("2026-12-01T09:00:00Z") } });

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res = await list(BRENDAN, `?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      expect(res.statusCode).toBe(200);
      seen.push(...res.json().orders.map((o: { id: string }) => o.id));
      cursor = res.json().nextCursor;
      pages++;
    } while (cursor);

    expect(pages).toBe(3);
    expect([...seen].sort()).toEqual([...ids].sort());
    expect(new Set(seen).size).toBe(7);
  });

  it("shows 20 orders per page unless asked otherwise", async () => {
    for (let i = 0; i < 21; i++) await createOrder(BRENDAN);

    const res = await list(BRENDAN);

    expect(res.json().orders).toHaveLength(20);
    expect(res.json().nextCursor).not.toBeNull();
  });

  it("filters to orders created from a given moment (the This week / month / year tabs)", async () => {
    const old = await createOrder(BRENDAN);
    clock.advance(3 * DAY);
    const recent = await createOrder(BRENDAN);
    const from = new Date(Date.now() + 2 * DAY).toISOString();

    const res = await list(BRENDAN, `?createdFrom=${encodeURIComponent(from)}`);

    expect(res.json().orders.map((o: { id: string }) => o.id)).toEqual([recent]);
    expect(old).not.toBe(recent);
  });

  it("rejects a malformed cursor or limit instead of guessing", async () => {
    expect((await list(BRENDAN, "?cursor=not-a-cursor")).statusCode).toBe(400);
    expect((await list(BRENDAN, "?limit=0")).statusCode).toBe(400);
    expect((await list(BRENDAN, "?limit=101")).statusCode).toBe(400);
  });
});
