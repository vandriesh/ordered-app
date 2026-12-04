import { describe, expect, it } from "vitest";
import { CUSTOMER_RISK_FLAGGED, LOYALTY_COUPON_ISSUED } from "@fena/catalog";
import { runExpirySweep } from "../src/expiry";
import { buildHandlers } from "../src/handlers";
import { runRelayOnce } from "../src/relay";
import { later, minutes, shop, useTestDb } from "./helpers";

const db = useTestDb();
const handlers = buildHandlers({ simulateFailures: false });
const { placeOrder, pay, refund, quote, customer } = shop(db);

const DANA = "dana@example.com"; // seeded with 4 completed orders: the next paid one is the 5th
const EOIN = "eoin@example.com"; // seeded with 1 completed + 2 abandoned: one more expiry flags him
const BRENDAN = "brendan@example.com"; // 0 + 0
const monitor = [{ productId: "prd_monitor", quantity: 1 }];
const lamp = [{ productId: "prd_desk_lamp", quantity: 1 }];
const t0 = new Date("2026-12-04T10:00:00Z");
const paidAt = later(t0, minutes(1));

/** Places, pays and lets the worker process the payment. */
async function completedOrder(email: string, items = monitor, couponCode?: string, at = t0) {
  const id = await placeOrder(email, items, at, couponCode);
  expect(await pay(email, id, later(at, minutes(1)))).toMatchObject({ ok: true });
  await runRelayOnce(db, handlers, later(at, minutes(1)));
  return id;
}

async function refunded(email: string, orderId: string, at = later(t0, minutes(30))) {
  expect(await refund(email, orderId, at)).toMatchObject({ ok: true });
  await runRelayOnce(db, handlers, at); // refund.requested → refund.completed → its handlers
}

async function abandonedOrder(email: string, items = lamp) {
  await placeOrder(email, items, t0);
  const t = later(t0, minutes(11));
  await runExpirySweep(db, t);
  await runRelayOnce(db, handlers, t);
}

const loyaltyCoupons = async (email: string) => (await customer(email)).coupons.filter((c) => c.source === "loyalty");

describe("customer counters (ADR-0010)", () => {
  it("a paid order counts as completed once the payment event is processed", async () => {
    await completedOrder(BRENDAN);

    expect(await customer(BRENDAN)).toMatchObject({ completedOrdersCount: 1, abandonedOrdersCount: 0 });
  });

  it("an expired order counts as abandoned", async () => {
    await abandonedOrder(BRENDAN);

    expect(await customer(BRENDAN)).toMatchObject({ completedOrdersCount: 0, abandonedOrdersCount: 1 });
  });

  it("a completed refund takes the order back off the completed count", async () => {
    const id = await completedOrder(BRENDAN);

    await refunded(BRENDAN, id);

    expect(await customer(BRENDAN)).toMatchObject({ completedOrdersCount: 0, abandonedOrdersCount: 0 });
  });

  it("payments processed at the same time for one customer are each counted", async () => {
    const ids = await Promise.all(Array.from({ length: 6 }, () => placeOrder(BRENDAN, lamp, t0)));
    for (const id of ids) await pay(BRENDAN, id, paidAt);

    await Promise.all([runRelayOnce(db, handlers, paidAt), runRelayOnce(db, handlers, paidAt), runRelayOnce(db, handlers, paidAt)]);

    expect(await customer(BRENDAN)).toMatchObject({ completedOrdersCount: 6 });
  });
});

describe("loyalty coupon (ADR-0010)", () => {
  it("the 5th completed order issues a 10% coupon for the whole order, usable on the next order", async () => {
    await completedOrder(DANA);

    expect(await loyaltyCoupons(DANA)).toEqual([
      { code: "LOYALTY5", discountPercentage: 10, category: null, expired: false, inUse: false, source: "loyalty" },
    ]);
    expect(await quote(DANA, monitor, "LOYALTY5")).toMatchObject({ ok: true, quote: { couponCode: "LOYALTY5" } });
  });

  it("issues one coupon per threshold, even when two payments crossing it are processed at once", async () => {
    const ids = await Promise.all([placeOrder(DANA, monitor, t0), placeOrder(DANA, monitor, t0)]);
    for (const id of ids) await pay(DANA, id, paidAt);

    await Promise.all([runRelayOnce(db, handlers, paidAt), runRelayOnce(db, handlers, paidAt)]);

    expect(await customer(DANA)).toMatchObject({ completedOrdersCount: 6 });
    expect((await loyaltyCoupons(DANA)).map((c) => c.code)).toEqual(["LOYALTY5"]);
  });

  it("a refund that drops the count below 5 revokes the coupon if it hasn't been used", async () => {
    const fifth = await completedOrder(DANA);

    await refunded(DANA, fifth);

    expect(await loyaltyCoupons(DANA)).toMatchObject([{ code: "LOYALTY5", expired: true }]);
    expect(await quote(DANA, monitor, "LOYALTY5")).toMatchObject({ ok: false });
  });

  it("a coupon already used on a paid order stays used when a refund drops the count", async () => {
    const fifth = await completedOrder(DANA);
    const sixth = await completedOrder(DANA, monitor, "LOYALTY5");

    await refunded(DANA, fifth);
    await refunded(DANA, sixth);

    expect(await customer(DANA)).toMatchObject({ completedOrdersCount: 4 });
    expect(await loyaltyCoupons(DANA)).toMatchObject([{ code: "LOYALTY5", expired: false, inUse: true }]);
  });

  it("reaching the threshold again gives back a revoked coupon", async () => {
    await refunded(DANA, await completedOrder(DANA));

    await completedOrder(DANA);

    expect(await loyaltyCoupons(DANA)).toMatchObject([{ code: "LOYALTY5", expired: false, inUse: false }]);
  });
});

describe("risk flag (ADR-0010)", () => {
  it("flags a customer once half of at least 4 orders were abandoned", async () => {
    expect(await customer(EOIN)).toMatchObject({ riskFlagged: false });

    await abandonedOrder(EOIN);

    expect(await customer(EOIN)).toMatchObject({ abandonedOrdersCount: 3, riskFlagged: true });
  });

  it("keeps the flag when later orders bring the ratio down: a person reviews it", async () => {
    await abandonedOrder(EOIN);

    for (let i = 0; i < 3; i++) await completedOrder(EOIN, lamp);

    expect(await customer(EOIN)).toMatchObject({ completedOrdersCount: 4, abandonedOrdersCount: 3, riskFlagged: true });
  });

  it("can't flag a new customer after one bad afternoon", async () => {
    for (let i = 0; i < 3; i++) await abandonedOrder(BRENDAN);

    expect(await customer(BRENDAN)).toMatchObject({ abandonedOrdersCount: 3, riskFlagged: false });
  });
});

describe("rule events (ADR-0010)", () => {
  it("announces an issued coupon and a new flag once each, for future consumers", async () => {
    await completedOrder(DANA);
    await abandonedOrder(EOIN);
    await abandonedOrder(EOIN);

    const events = await db.outboxEvent.findMany({ where: { type: { in: [LOYALTY_COUPON_ISSUED, CUSTOMER_RISK_FLAGGED] } } });
    expect(events.map((e) => [e.type, e.payload])).toEqual(expect.arrayContaining([
      [LOYALTY_COUPON_ISSUED, { customerId: "cus_dana", code: "LOYALTY5", discountPercentage: 10, threshold: 5 }],
      [CUSTOMER_RISK_FLAGGED, { customerId: "cus_eoin", completed: 1, abandoned: 3 }],
    ]));
    expect(events).toHaveLength(2);
  });
});
