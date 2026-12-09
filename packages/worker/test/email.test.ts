import { describe, expect, it } from "vitest";
import { listEmailsForOrder } from "@fena/notifications";
import { buildHandlers } from "../src/handlers";
import { runRelayOnce } from "../src/relay";
import { randomUUID } from "node:crypto";
import { findCustomerByEmail } from "@fena/catalog";
import { payOrder } from "@fena/orders";
import { later, shop, useTestDb } from "./helpers";

const db = useTestDb();
const { placeOrder, pay, order } = shop(db);

const ALICE = "alice@example.com";
const t0 = new Date("2026-12-04T10:00:00Z");
const paidAt = later(t0, 60_000);
const twoDesks = [{ productId: "prd_oak_desk", quantity: 2 }];
const handlers = buildHandlers({ simulateFailures: true });

describe("order confirmation email (R-12..R-15)", () => {
  it("after payment, the customer gets one confirmation email with the order details", async () => {
    const id = await placeOrder(ALICE, twoDesks, t0, "FURNITURE20");
    await pay(ALICE, id, paidAt);

    await runRelayOnce(db, handlers, paidAt);

    const emails = await listEmailsForOrder(db, id);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({
      kind: "order_confirmation", status: "sent", to: ALICE, attempts: 1,
      subject: "Your order is confirmed",
    });
    expect(emails[0]!.body).toContain("Oak Desk × 2: £499.98");
    expect(emails[0]!.body).toContain("Total paid: £479.98");
  });

  it("payment completes without waiting for the email: nothing is sent until the worker runs (R-13)", async () => {
    const id = await placeOrder(ALICE, twoDesks, t0);

    const paid = await pay(ALICE, id, paidAt);

    expect(paid).toMatchObject({ ok: true, order: { paymentStatus: "paid" } });
    expect(await listEmailsForOrder(db, id)).toEqual([]);
  });

  it("a declined payment sends no email", async () => {
    const id = await placeOrder(ALICE, twoDesks, t0);
    const alice = (await findCustomerByEmail(db, ALICE))!;
    await payOrder(db, alice, id, { id: randomUUID(), outcome: "fail" }, paidAt);

    await runRelayOnce(db, handlers, paidAt);

    expect(await listEmailsForOrder(db, id)).toEqual([]);
  });

  it("a temporary failure loses nothing: paid with the demo trigger, the 1st attempt fails and the retry sends it (R-15)", async () => {
    const id = await placeOrder(ALICE, twoDesks, t0);
    await pay(ALICE, id, paidAt, "email_fails_once");

    await runRelayOnce(db, handlers, paidAt);
    expect(await listEmailsForOrder(db, id)).toEqual([]);

    await runRelayOnce(db, handlers, later(paidAt, 60_000)); // after the 2 s (+ jitter) backoff
    expect(await listEmailsForOrder(db, id)).toEqual([expect.objectContaining({ status: "sent", attempts: 2 })]);
  });

  it("without the demo trigger, the email goes out on the 1st attempt, whatever the item count", async () => {
    const id = await placeOrder(ALICE, [{ productId: "prd_oak_desk", quantity: 1 }], t0);
    await pay(ALICE, id, paidAt);

    await runRelayOnce(db, handlers, paidAt);

    expect(await listEmailsForOrder(db, id)).toEqual([expect.objectContaining({ status: "sent", attempts: 1 })]);
  });

  it("with simulated failures off, the demo trigger is ignored", async () => {
    const id = await placeOrder(ALICE, twoDesks, t0);
    await pay(ALICE, id, paidAt, "email_fails_once");

    await runRelayOnce(db, buildHandlers({ simulateFailures: false }), paidAt);

    expect(await listEmailsForOrder(db, id)).toEqual([expect.objectContaining({ status: "sent", attempts: 1 })]);
  });

  it("a permanent failure dead-letters after 2 attempts (the demo default), shows as failed, and leaves the order paid (R-14)", async () => {
    const BOUNCE = "bounce@example.com";
    const id = await placeOrder(BOUNCE, twoDesks, t0);
    await pay(BOUNCE, id, paidAt);

    for (let hour = 0; hour < 8; hour++) await runRelayOnce(db, handlers, later(paidAt, hour * 3_600_000));

    expect(await listEmailsForOrder(db, id)).toEqual([
      expect.objectContaining({ status: "dead", attempts: 2, to: BOUNCE, lastError: expect.stringContaining("bounce"), sentAt: null }),
    ]);
    expect(await order(BOUNCE, id)).toMatchObject({ paymentStatus: "paid", orderStatus: "confirmed" });
  });

  it("relays running again or at the same time still send exactly one email per order", async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, () => placeOrder(ALICE, twoDesks, t0)));
    for (const id of ids) await pay(ALICE, id, paidAt);

    await Promise.all([runRelayOnce(db, handlers, paidAt), runRelayOnce(db, handlers, paidAt)]);
    await runRelayOnce(db, handlers, later(paidAt, 3_600_000));

    for (const id of ids) expect(await listEmailsForOrder(db, id)).toHaveLength(1);
  });
});
