import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, clock } = useTestApp();
const DAY = 24 * 3_600_000;

const ALICE = "alice@example.com";
const BRENDAN = "brendan@example.com";
const as = (email: string) => ({ "x-customer-email": email });

async function paidOrder(email = ALICE, items = [{ productId: "prd_oak_desk", quantity: 2 }]) {
  const id = randomUUID();
  const created = await app.inject({ method: "POST", url: "/orders", headers: as(email), payload: { id, items } });
  expect(created.statusCode).toBe(201);
  const paid = await app.inject({ method: "POST", url: `/orders/${id}/payments`, headers: as(email), payload: { id: randomUUID(), outcome: "succeed" } });
  expect(paid.statusCode).toBe(201);
  return id;
}
const refund = (email: string, id: string) => app.inject({ method: "POST", url: `/orders/${id}/refund`, headers: as(email) });

describe("POST /orders/:id/refund (R-16)", () => {
  it("accepts a refund for a paid order; it then runs in the background", async () => {
    const id = await paidOrder();

    const res = await refund(ALICE, id);

    expect(res.statusCode).toBe(202);
    expect(res.json().order).toMatchObject({ id, paymentStatus: "refund_pending", orderStatus: "confirmed", availableActions: [] });
  });

  it("asking again doesn't start a second refund: same state, 200 (ADR-0006)", async () => {
    const id = await paidOrder();
    await refund(ALICE, id);

    const again = await refund(ALICE, id);

    expect(again.statusCode).toBe(200);
    expect(again.json().order).toMatchObject({ paymentStatus: "refund_pending" });
  });

  it("rejects a refund 14 days after payment", async () => {
    const id = await paidOrder();
    clock.advance(14 * DAY);

    const res = await refund(ALICE, id);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "REFUND_WINDOW_CLOSED" } });
  });

  it("rejects a refund for an unpaid order", async () => {
    const id = randomUUID();
    await app.inject({ method: "POST", url: "/orders", headers: as(ALICE), payload: { id, items: [{ productId: "prd_oak_desk", quantity: 1 }] } });

    const res = await refund(ALICE, id);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_REFUNDABLE" } });
  });

  it("another customer's order looks missing (ADR-0008)", async () => {
    const id = await paidOrder();

    expect((await refund(BRENDAN, id)).statusCode).toBe(404);
  });

  it("two refund requests at the same moment start one refund", async () => {
    // Ten orders, so the race actually interleaves at least once.
    const ids = await Promise.all(Array.from({ length: 10 }, () => paidOrder(ALICE, [{ productId: "prd_usb_cable", quantity: 1 }])));

    const results = await Promise.all(ids.map((id) => Promise.all([refund(ALICE, id), refund(ALICE, id)])));

    for (const pair of results) expect(pair.map((r) => r.statusCode).sort()).toEqual([200, 202]);
  });
});
