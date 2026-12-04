import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { deliverOrderConfirmation, recordUndeliverableConfirmation } from "@fena/notifications";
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

  it("never shows the customer the raw delivery error, only a fixed reason", async () => {
    const other = randomUUID();
    await app.inject({ method: "POST", url: "/orders", headers: as(ALICE), payload: { id: other, items: [{ productId: "prd_oak_desk", quantity: 2 }] } });
    const o = (await app.inject({ method: "GET", url: `/orders/${other}`, headers: as(ALICE) })).json().order;
    await db.$transaction((tx) =>
      recordUndeliverableConfirmation(tx, { ...o, orderId: other, customer: { name: "Alice Turner", email: ALICE } },
        { attempts: 5, error: 'PrismaClientKnownRequestError: relation "notifications.Email" at db-internal:5432', now: new Date() }),
    );

    const res = await app.inject({ method: "GET", url: `/orders/${other}/emails`, headers: as(ALICE) });

    expect(res.body).not.toContain("Prisma");
    expect(res.body).not.toContain("db-internal");
    expect(res.json().emails).toEqual([expect.objectContaining({ status: "dead", attempts: 5, failureReason: "We couldn't deliver this email." })]);
  });
});
