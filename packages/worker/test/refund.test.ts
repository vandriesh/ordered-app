import { describe, expect, it } from "vitest";
import { listEmailsForOrder } from "@fena/notifications";
import { listFailedRefunds, REFUND_REQUESTED } from "@fena/orders";
import { buildHandlers } from "../src/handlers";
import { runRelayOnce, type HandlerRegistry } from "../src/relay";
import { later, minutes, shop, useTestDb } from "./helpers";

const db = useTestDb();
const { placeOrder, pay, refund, order, stockOf, quote } = shop(db);

const ALICE = "alice@example.com";
const t0 = new Date("2026-12-04T10:00:00Z");
const paidAt = later(t0, minutes(1));
const refundAt = later(t0, minutes(30));
const handlers = buildHandlers({ simulateFailures: true });
const twoMonitors = [{ productId: "prd_monitor", quantity: 2 }];

/**
 * The same handlers, with a refund provider that refuses the 1st call or every call. The simulated
 * provider always succeeds (the demo has no refund failure trigger), so the tests fail it here.
 */
function withProviderFailing(registry: HandlerRegistry, fails: "first try" | "every try"): HandlerRegistry {
  const [processRefund, ...rest] = registry[REFUND_REQUESTED]!;
  const handler = processRefund!;
  return {
    ...registry,
    [REFUND_REQUESTED]: [
      {
        ...handler,
        async handle(tx, event, ctx) {
          if (fails === "every try" || ctx.attempt === 1) throw new Error("Refund provider unavailable");
          return handler.handle(tx, event, ctx);
        },
      },
      ...rest,
    ],
  };
}

async function paidOrder(items = twoMonitors, email = ALICE, couponCode?: string) {
  const id = await placeOrder(email, items, t0, couponCode);
  expect(await pay(email, id, paidAt)).toMatchObject({ ok: true });
  await runRelayOnce(db, handlers, paidAt); // confirmation email out of the way
  return id;
}

describe("refund processing (R-16, R-17, ADR-0004)", () => {
  it("completes the refund in the background: order refunded, stock back, refund email sent", async () => {
    const id = await paidOrder();
    const stockWhilePaid = await stockOf("prd_monitor");
    await refund(ALICE, id, refundAt);

    await runRelayOnce(db, handlers, refundAt);

    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refunded", orderStatus: "cancelled" });
    expect(await stockOf("prd_monitor")).toBe(stockWhilePaid + 2);
    const emails = await listEmailsForOrder(db, id);
    expect(emails.map((e) => [e.kind, e.status])).toEqual([["order_confirmation", "sent"], ["refund_confirmation", "sent"]]);
    expect(emails[1]!.subject).toBe("Your refund is complete");
    expect(emails[1]!.body).toContain("Amount refunded: £");
  });

  it("a temporary provider failure is retried: the 1st attempt fails, the retry completes it", async () => {
    const id = await paidOrder();
    await refund(ALICE, id, refundAt);
    const providerFlaky = withProviderFailing(handlers, "first try");

    await runRelayOnce(db, providerFlaky, refundAt);
    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refund_pending" });

    await runRelayOnce(db, providerFlaky, later(refundAt, minutes(1)));
    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refunded" });
  });

  it("the simulated provider refunds on the 1st attempt, whatever the item count", async () => {
    const id = await paidOrder([{ productId: "prd_monitor", quantity: 3 }]);
    await refund(ALICE, id, refundAt);

    await runRelayOnce(db, handlers, refundAt);

    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refunded" });
  });

  it("a refund the provider keeps refusing goes to a person: the order says so, and it's listed for staff", async () => {
    const id = await paidOrder();
    const stockWhilePaid = await stockOf("prd_monitor");
    await refund(ALICE, id, refundAt);
    const retryAt = later(refundAt, minutes(1));
    const providerDown = withProviderFailing(handlers, "every try");

    await runRelayOnce(db, providerDown, refundAt);
    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refund_pending", refundFailedAt: null }); // retried, not given up yet
    await runRelayOnce(db, providerDown, retryAt);

    // Still refund_pending: whether the money went out is for a person to find out, so nothing is undone or restocked.
    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refund_pending", orderStatus: "confirmed", refundFailedAt: retryAt });
    expect(await db.refund.findUnique({ where: { orderId: id } })).toMatchObject({ status: "failed", failedAt: retryAt });
    expect(await stockOf("prd_monitor")).toBe(stockWhilePaid);
    expect(await listFailedRefunds(db)).toEqual([
      expect.objectContaining({ orderId: id, customerId: "cus_alice", refundRequestedAt: refundAt, refundFailedAt: retryAt }),
    ]);
  });

  it("doesn't give the coupon back (G-12)", async () => {
    const desk = [{ productId: "prd_oak_desk", quantity: 2 }];
    const id = await paidOrder(desk, ALICE, "WELCOME10");
    await refund(ALICE, id, refundAt);

    await runRelayOnce(db, handlers, refundAt);

    expect(await order(ALICE, id)).toMatchObject({ paymentStatus: "refunded" });
    expect(await quote(ALICE, desk, "WELCOME10")).toMatchObject({ ok: false, error: { code: "COUPON_IN_USE" } });
  });

  it("returns the stock and sends the refund email exactly once, despite repeated requests and concurrent relays", async () => {
    const id = await paidOrder();
    const stockWhilePaid = await stockOf("prd_monitor");

    await Promise.all([refund(ALICE, id, refundAt), refund(ALICE, id, refundAt)]);
    await refund(ALICE, id, refundAt);
    await Promise.all([runRelayOnce(db, handlers, refundAt), runRelayOnce(db, handlers, refundAt)]);
    await runRelayOnce(db, handlers, later(refundAt, minutes(60)));

    expect(await stockOf("prd_monitor")).toBe(stockWhilePaid + 2);
    expect((await listEmailsForOrder(db, id)).filter((e) => e.kind === "refund_confirmation")).toHaveLength(1);
  });

  it("a refund email that can't be delivered doesn't undo the refund", async () => {
    const BOUNCE = "bounce@example.com";
    const id = await paidOrder(twoMonitors, BOUNCE);
    await refund(BOUNCE, id, refundAt);

    for (let hour = 0; hour < 8; hour++) await runRelayOnce(db, handlers, later(refundAt, hour * 3_600_000));

    expect(await order(BOUNCE, id)).toMatchObject({ paymentStatus: "refunded", orderStatus: "cancelled" });
    expect((await listEmailsForOrder(db, id)).map((e) => [e.kind, e.status])).toEqual([
      ["order_confirmation", "dead"],
      ["refund_confirmation", "dead"],
    ]);
  });
});
