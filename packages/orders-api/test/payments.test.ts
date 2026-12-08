import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, clock } = useTestApp();
const TEN_MINUTES = 10 * 60 * 1000;

const ALICE = "alice@example.com";
const BRENDAN = "brendan@example.com";
const desk = [{ productId: "prd_oak_desk", quantity: 1 }];

const createOrder = async (email: string, items = desk) => {
  const id = randomUUID();
  const res = await app.inject({ method: "POST", url: "/orders", headers: { "x-customer-email": email }, payload: { id, items } });
  expect(res.statusCode).toBe(201);
  return id;
};
const pay = (email: string, orderId: string, outcome: "succeed" | "fail", attemptId = randomUUID()) =>
  app.inject({ method: "POST", url: `/orders/${orderId}/payments`, headers: { "x-customer-email": email }, payload: { id: attemptId, outcome } });
const getOrder = async (email: string, id: string) =>
  (await app.inject({ method: "GET", url: `/orders/${id}`, headers: { "x-customer-email": email } })).json().order;

describe("POST /orders/:id/payments", () => {
  it("a successful payment confirms the order", async () => {
    const id = await createOrder(ALICE);

    const res = await pay(ALICE, id, "succeed");

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ attempt: { outcome: "succeeded" }, order: { id, paymentStatus: "paid", orderStatus: "confirmed" } });
    const order = await getOrder(ALICE, id);
    expect(order).toMatchObject({ paymentStatus: "paid", orderStatus: "confirmed" });
    expect(order.paidAt).not.toBeNull();
  });

  it("a failed payment leaves the order unpaid, and the customer can try again", async () => {
    const id = await createOrder(ALICE);

    const failed = await pay(ALICE, id, "fail");

    expect(failed.statusCode).toBe(201);
    expect(failed.json()).toMatchObject({ attempt: { outcome: "failed" }, order: { paymentStatus: "pending", orderStatus: "awaiting_payment", paidAt: null } });
    expect((await pay(ALICE, id, "succeed")).json()).toMatchObject({ order: { paymentStatus: "paid" } });
  });

  it("rejects a payment once the 10-minute window has closed, even before the expiry sweep runs", async () => {
    const id = await createOrder(ALICE);
    clock.advance(TEN_MINUTES);

    const res = await pay(ALICE, id, "succeed");

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_EXPIRED" } });
    expect(await getOrder(ALICE, id)).toMatchObject({ paymentStatus: "pending", paidAt: null });
  });

  it("rejects paying an order that is already paid", async () => {
    const id = await createOrder(ALICE);
    await pay(ALICE, id, "succeed");

    const res = await pay(ALICE, id, "succeed");

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_ALREADY_PAID" } });
  });

  it("can't pay another customer's order: it looks like a missing order (ADR-0008)", async () => {
    const id = await createOrder(ALICE);

    const res = await pay(BRENDAN, id, "succeed");

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_FOUND" } });
    expect(await getOrder(ALICE, id)).toMatchObject({ paymentStatus: "pending" });
  });

  it("the order tells the UI whether it can be paid right now (R-18)", async () => {
    const id = await createOrder(ALICE);
    expect(await getOrder(ALICE, id)).toMatchObject({ availableActions: ["pay", "cancel"] });

    clock.advance(TEN_MINUTES);

    expect(await getOrder(ALICE, id)).toMatchObject({ paymentStatus: "pending", availableActions: [] });
  });

  it("two payments racing for one order: exactly one succeeds", async () => {
    // Ten orders, so the race actually interleaves at least once (one try often runs in sequence).
    const ids = await Promise.all(Array.from({ length: 10 }, () => createOrder(ALICE, [{ productId: "prd_usb_cable", quantity: 1 }])));

    const results = await Promise.all(ids.map((id) => Promise.all([pay(ALICE, id, "succeed"), pay(ALICE, id, "succeed")])));

    for (const pair of results) expect(pair.map((r) => r.statusCode).sort()).toEqual([201, 409]);
  });

  describe("idempotency (ADR-0006)", () => {
    it("the same request sent twice at once creates one attempt; both get its result", async () => {
      const id = await createOrder(ALICE);
      const attemptId = randomUUID();

      const results = await Promise.all([pay(ALICE, id, "succeed", attemptId), pay(ALICE, id, "succeed", attemptId)]);

      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 201]);
      expect(results[0]!.json().attempt).toEqual(results[1]!.json().attempt);
    });

    it("a retried successful payment returns the original result instead of 'already paid'", async () => {
      const id = await createOrder(ALICE);
      const attemptId = randomUUID();
      const first = await pay(ALICE, id, "succeed", attemptId);

      const retry = await pay(ALICE, id, "succeed", attemptId);

      expect(retry.statusCode).toBe(200);
      expect(retry.json()).toEqual(first.json());
    });

    it("a retried failed payment is not counted as a second attempt", async () => {
      const id = await createOrder(ALICE);
      const attemptId = randomUUID();
      const first = await pay(ALICE, id, "fail", attemptId);

      const retry = await pay(ALICE, id, "fail", attemptId);

      expect(retry.statusCode).toBe(200);
      expect(retry.json().attempt).toEqual(first.json().attempt);
    });

    it("rejects reusing an attempt id with a different outcome", async () => {
      const id = await createOrder(ALICE);
      const attemptId = randomUUID();
      await pay(ALICE, id, "fail", attemptId);

      const res = await pay(ALICE, id, "succeed", attemptId);

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: { code: "IDEMPOTENCY_CONFLICT" } });
      expect(await getOrder(ALICE, id)).toMatchObject({ paymentStatus: "pending" });
    });
  });
});
