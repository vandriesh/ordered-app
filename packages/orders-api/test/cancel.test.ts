import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { untilAnUpdateWaitsOnALock, useTestApp } from "./helpers";

const { app, clock, db } = useTestApp();
const TEN_MINUTES = 10 * 60 * 1000;

const ALICE = "alice@example.com";
const BRENDAN = "brendan@example.com";
const as = (email: string) => ({ "x-customer-email": email });
const desk = [{ productId: "prd_oak_desk", quantity: 1 }];

async function unpaidOrder(email = ALICE) {
  const id = randomUUID();
  const res = await app.inject({ method: "POST", url: "/orders", headers: as(email), payload: { id, items: desk } });
  expect(res.statusCode).toBe(201);
  return id;
}
const cancel = (email: string, id: string) => app.inject({ method: "POST", url: `/orders/${id}/cancel`, headers: as(email) });
const pay = (email: string, id: string) =>
  app.inject({ method: "POST", url: `/orders/${id}/payments`, headers: as(email), payload: { id: randomUUID(), outcome: "succeed" } });

describe("POST /orders/:id/cancel (G-24)", () => {
  it("cancels an unpaid order; nothing more can be done with it", async () => {
    const id = await unpaidOrder();

    const res = await cancel(ALICE, id);

    expect(res.statusCode).toBe(200);
    expect(res.json().order).toMatchObject({ id, paymentStatus: "cancelled", orderStatus: "cancelled", availableActions: [] });
    expect(res.json().order.cancelledAt).toEqual(expect.any(String));
  });

  it("cancelling again returns the same cancelled order (ADR-0006)", async () => {
    const id = await unpaidOrder();
    await cancel(ALICE, id);

    const again = await cancel(ALICE, id);

    expect(again.statusCode).toBe(200);
    expect(again.json().order).toMatchObject({ paymentStatus: "cancelled" });
  });

  it("a cancelled order can't be paid", async () => {
    const id = await unpaidOrder();
    await cancel(ALICE, id);

    const res = await pay(ALICE, id);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_CANCELLED" } });
  });

  it("a paid order can't be cancelled (that's a refund)", async () => {
    const id = await unpaidOrder();
    await pay(ALICE, id);

    const res = await cancel(ALICE, id);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_CANCELLABLE" } });
  });

  it("once the payment window has closed, the order is left to the expiry sweep", async () => {
    const id = await unpaidOrder();
    clock.advance(TEN_MINUTES);

    const res = await cancel(ALICE, id);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_CANCELLABLE" } });
  });

  // The tests above are refused by decide(), which reads the order before the transaction. This one
  // pays the order between that read and the cancel's UPDATE (the test holds the row lock), so only
  // the conditional UPDATE can refuse it. Without that guard a paid order would be cancelled.
  it("a payment that lands between the cancel's read and its update wins", async () => {
    const id = await unpaidOrder();
    let res!: ReturnType<typeof cancel>;
    await db.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { paymentStatus: "paid", orderStatus: "confirmed", paidAt: clock.now() } });
      res = cancel(ALICE, id);
      await untilAnUpdateWaitsOnALock(db);
    });

    expect((await res).statusCode).toBe(409);
    expect((await res).json()).toMatchObject({ error: { code: "ORDER_NOT_CANCELLABLE" } });
    const final = (await app.inject({ method: "GET", url: `/orders/${id}`, headers: as(ALICE) })).json().order;
    expect(final).toMatchObject({ paymentStatus: "paid", orderStatus: "confirmed", cancelledAt: null });
  });

  it("another customer's order is not found", async () => {
    const id = await unpaidOrder(ALICE);

    expect((await cancel(BRENDAN, id)).statusCode).toBe(404);
  });
});
