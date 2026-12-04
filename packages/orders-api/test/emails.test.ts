import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deliverOrderConfirmation } from "@fena/notifications";
import { useTestApp } from "./helpers";

const { app, db } = useTestApp();

const ALICE = "alice@example.com";
const BRENDAN = "brendan@example.com";
const as = (email: string) => ({ "x-customer-email": email });

async function paidOrderWithEmail() {
  const id = randomUUID();
  await app.inject({ method: "POST", url: "/orders", headers: as(ALICE), payload: { id, items: [{ productId: "prd_oak_desk", quantity: 2 }] } });
  const paid = await app.inject({ method: "POST", url: `/orders/${id}/payments`, headers: as(ALICE), payload: { id: randomUUID(), outcome: "succeed" } });
  const o = paid.json().order;
  // Arrange: what the worker does after payment.succeeded (the API doesn't run the worker).
  await db.$transaction((tx) =>
    deliverOrderConfirmation(tx, { ...o, orderId: id, customer: { name: "Alice Turner", email: ALICE } }, { attempt: 1, now: new Date(), simulateFailures: false }),
  );
  return id;
}

describe("GET /orders/:id/emails (the demo Mailbox)", () => {
  it("lists the order's emails with delivery status", async () => {
    const id = await paidOrderWithEmail();

    const res = await app.inject({ method: "GET", url: `/orders/${id}/emails`, headers: as(ALICE) });

    expect(res.statusCode).toBe(200);
    expect(res.json().emails).toEqual([
      expect.objectContaining({ kind: "order_confirmation", status: "sent", attempts: 1, to: ALICE, subject: `Your order ${id.slice(0, 8)} is confirmed` }),
    ]);
  });

  it("another customer's order looks missing (ADR-0008)", async () => {
    const id = await paidOrderWithEmail();

    const res = await app.inject({ method: "GET", url: `/orders/${id}/emails`, headers: as(BRENDAN) });

    expect(res.statusCode).toBe(404);
  });
});
