import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

// Demo failure trigger (ADR-0003): the Dev button "Pay, email fails 1st try" asks the fake email provider to
// fail once. The request carries the wish, the event carries it to the worker. Outside the demo
// (DEMO_STAFF_VIEWS off) the field is refused.
const plain = useTestApp();
const demo = useTestApp({ demoStaffViews: true });

const ALICE = "alice@example.com";
const as = { "x-customer-email": ALICE };
const desk = [{ productId: "prd_oak_desk", quantity: 1 }];

async function placeOrder(app: typeof plain.app) {
  const id = randomUUID();
  expect((await app.inject({ method: "POST", url: "/orders", headers: as, payload: { id, items: desk } })).statusCode).toBe(201);
  return id;
}
const pay = (app: typeof plain.app, id: string, extra: object = {}) =>
  app.inject({ method: "POST", url: `/orders/${id}/payments`, headers: as, payload: { id: randomUUID(), outcome: "succeed", ...extra } });
const lastEvent = async (db: typeof plain.db, type: string) =>
  (await db.outboxEvent.findFirst({ where: { type }, orderBy: { createdAt: "desc" } }))!.payload;

describe("demo failure trigger", () => {
  it("a payment can ask for the confirmation email to fail once; the event carries it", async () => {
    const id = await placeOrder(demo.app);

    expect((await pay(demo.app, id, { simulate: "email_fails_once" })).statusCode).toBe(201);

    expect(await lastEvent(demo.db, "payment.succeeded")).toMatchObject({ orderId: id, demoEmailFailsOnce: true });
  });

  it("without the field nothing is asked for", async () => {
    const id = await placeOrder(demo.app);
    await pay(demo.app, id);

    expect(await lastEvent(demo.db, "payment.succeeded")).not.toHaveProperty("demoEmailFailsOnce");
  });

  it("outside the demo the field is refused, and nothing changes", async () => {
    const id = await placeOrder(plain.app);

    const paid = await pay(plain.app, id, { simulate: "email_fails_once" });
    expect(paid.statusCode).toBe(400);
    expect(paid.json()).toMatchObject({ error: { code: "DEMO_ONLY" } });
    expect((await plain.app.inject({ method: "GET", url: `/orders/${id}`, headers: as })).json().order.paymentStatus).toBe("pending");
  });
});
