import { describe, expect, it } from "vitest";
import { runExpirySweep } from "../src/expiry";
import { buildHandlers } from "../src/handlers";
import { runRelayOnce } from "../src/relay";
import { later, minutes, shop, useTestDb } from "./helpers";

const db = useTestDb();
const handlers = buildHandlers({ simulateFailures: false });
const { placeOrder, order, stockOf, quote, pay, cancel, customer } = shop(db);

const ALICE = "alice@example.com";
const desk = [{ productId: "prd_oak_desk", quantity: 1 }];
const lastChair = [{ productId: "prd_ergo_chair", quantity: 1 }];
const t0 = new Date("2026-12-04T10:00:00Z");

describe("expiry sweep (ADR-0003, ADR-0004)", () => {
  it("expires an unpaid order once its 10 minutes are up, and leaves a newer one alone", async () => {
    const overdue = await placeOrder(ALICE, desk, t0);
    const fresh = await placeOrder(ALICE, desk, later(t0, minutes(5)));

    await runExpirySweep(db, later(t0, minutes(11)));

    expect(await order(ALICE, overdue)).toMatchObject({ paymentStatus: "expired", orderStatus: "cancelled" });
    expect(await order(ALICE, fresh)).toMatchObject({ paymentStatus: "pending", orderStatus: "awaiting_payment" });
  });

  it("gives the stock back once the expiry event is processed", async () => {
    await placeOrder(ALICE, lastChair, t0);
    expect(await stockOf("prd_ergo_chair")).toBe(0);
    const t = later(t0, minutes(11));

    await runExpirySweep(db, t);
    await runRelayOnce(db, handlers, t);

    expect(await stockOf("prd_ergo_chair")).toBe(1);
  });

  it("releases the coupon once the expiry event is processed, so the customer can use it again", async () => {
    await placeOrder(ALICE, desk, t0, "WELCOME10");
    expect(await quote(ALICE, desk, "WELCOME10")).toMatchObject({ ok: false, error: { code: "COUPON_IN_USE" } });
    const t = later(t0, minutes(11));

    await runExpirySweep(db, t);
    await runRelayOnce(db, handlers, t);

    expect(await quote(ALICE, desk, "WELCOME10")).toMatchObject({ ok: true, quote: { couponCode: "WELCOME10" } });
  });

  it("releases stock once, however many sweeps and relays run, one after another or at the same time", async () => {
    await placeOrder(ALICE, [{ productId: "prd_monitor", quantity: 3 }], t0);
    const before = await stockOf("prd_monitor");
    const t = later(t0, minutes(11));

    const counts = await Promise.all([runExpirySweep(db, t), runExpirySweep(db, t), runExpirySweep(db, t)]);
    await runExpirySweep(db, t);
    await Promise.all([runRelayOnce(db, handlers, t), runRelayOnce(db, handlers, t)]);
    await runRelayOnce(db, handlers, t);

    expect(counts.reduce((a, b) => a + b)).toBe(1);
    expect(await stockOf("prd_monitor")).toBe(before + 3);
  });

  it("a payment and the sweep racing at the deadline: exactly one wins, and stock matches the winner", async () => {
    // Ten orders, so the race actually interleaves. The payment is 1 ms before the deadline; the
    // sweep runs late, after it. Each order ends up paid (stock kept) or expired (stock returned).
    const cable = [{ productId: "prd_usb_cable", quantity: 1 }];
    const stockBefore = await stockOf("prd_usb_cable");
    const ids = await Promise.all(Array.from({ length: 10 }, () => placeOrder(ALICE, cable, t0)));
    const justInTime = later(t0, minutes(10) - 1);
    const sweepTime = later(t0, minutes(10) + 1);

    const [payments] = await Promise.all([Promise.all(ids.map((id) => pay(ALICE, id, justInTime))), runExpirySweep(db, sweepTime)]);
    await runRelayOnce(db, handlers, sweepTime);

    const orders = await Promise.all(ids.map((id) => order(ALICE, id)));
    ids.forEach((_, i) => {
      expect(orders[i]!.paymentStatus).toBe(payments[i]!.ok ? "paid" : "expired");
    });
    const paidCount = orders.filter((o) => o!.paymentStatus === "paid").length;
    expect(await stockOf("prd_usb_cable")).toBe(stockBefore - paidCount);
  });
});

describe("the customer cancels an unpaid order (G-24)", () => {
  it("releases the coupon without waiting for the window to close, and counts as abandoned", async () => {
    const id = await placeOrder(ALICE, desk, t0, "WELCOME10");
    const before = (await customer(ALICE)).abandonedOrdersCount;
    const t = later(t0, minutes(1));

    expect(await cancel(ALICE, id, t)).toMatchObject({ ok: true, order: { paymentStatus: "cancelled" } });
    await runRelayOnce(db, handlers, t);

    expect(await quote(ALICE, desk, "WELCOME10")).toMatchObject({ ok: true, quote: { couponCode: "WELCOME10" } });
    expect((await customer(ALICE)).abandonedOrdersCount).toBe(before + 1);
  });

  it("gives the stock back once", async () => {
    const id = await placeOrder(ALICE, lastChair, t0);
    expect(await stockOf("prd_ergo_chair")).toBe(0);
    const t = later(t0, minutes(1));

    await Promise.all([cancel(ALICE, id, t), cancel(ALICE, id, t)]);
    await runRelayOnce(db, handlers, t);
    await runExpirySweep(db, later(t0, minutes(11)));
    await runRelayOnce(db, handlers, later(t0, minutes(11)));

    expect(await stockOf("prd_ergo_chair")).toBe(1);
    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "cancelled", orderStatus: "cancelled" });
  });
});
