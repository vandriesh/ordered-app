import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app, db } = useTestApp();

const ALICE = "alice@example.com";
const BRENDAN = "brendan@example.com";

const createOrder = (email: string, body: object) =>
  app.inject({ method: "POST", url: "/orders", headers: { "x-customer-email": email }, payload: body });
const quote = (email: string, body: object) =>
  app.inject({ method: "POST", url: "/orders/quote", headers: { "x-customer-email": email }, payload: body });
const lastChair = [{ productId: "prd_ergo_chair", quantity: 1 }];
const getOrder = (email: string, id: string) =>
  app.inject({ method: "GET", url: `/orders/${id}`, headers: { "x-customer-email": email } });

/** Waits until another connection is blocked on a row lock: the order's reservation UPDATE. */
async function untilAnUpdateWaitsOnALock(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const [{ waiting }] = await db.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE 'UPDATE%'`;
    if (waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("The order never reached its reservation UPDATE");
}

const stockOf = async (productId: string): Promise<number> =>
  (await app.inject({ method: "GET", url: "/products" })).json().products.find((p: { id: string }) => p.id === productId).inStock;

describe("POST /orders", () => {
  it("creates a pending order that expires 10 minutes after creation", async () => {
    const id = randomUUID();
    const created = await createOrder(ALICE, { id, items: [{ productId: "prd_oak_desk", quantity: 2 }], couponCode: "FURNITURE20" });
    expect(created.statusCode).toBe(201);

    const res = await getOrder(ALICE, id);

    // 2 × £249.99 = £499.98, −20% = 99.996 → £100.00, taxable £399.98, VAT 79.996 → £80.00, total £479.98
    expect(res.statusCode).toBe(200);
    const order = res.json().order;
    expect(order).toMatchObject({
      id, currency: "GBP", couponCode: "FURNITURE20", orderStatus: "awaiting_payment", paymentStatus: "pending",
      lines: [{ productId: "prd_oak_desk", quantity: 2, unitPriceMinor: 24999, discountMinor: 10000, vatMinor: 8000, grossMinor: 47998 }],
      subtotalMinor: 49998, discountTotalMinor: 10000, vatTotalMinor: 8000, totalMinor: 47998,
    });
    expect(Date.parse(order.expiresAt) - Date.parse(order.createdAt)).toBe(10 * 60 * 1000);
  });

  it("reserves stock: once the last chair is ordered, the next order for it is rejected", async () => {
    expect((await createOrder(ALICE, { id: randomUUID(), items: lastChair })).statusCode).toBe(201);

    const res = await createOrder(BRENDAN, { id: randomUUID(), items: lastChair });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "OUT_OF_STOCK", productId: "prd_ergo_chair" } });
  });

  it("doesn't reserve anything for a quote", async () => {
    expect((await quote(ALICE, { items: lastChair })).statusCode).toBe(200);

    const res = await createOrder(BRENDAN, { id: randomUUID(), items: lastChair });

    expect(res.statusCode).toBe(201);
  });

  it("sells the last chair exactly once when two customers order it at the same moment", async () => {
    const results = await Promise.all([
      createOrder(ALICE, { id: randomUUID(), items: lastChair }),
      createOrder(BRENDAN, { id: randomUUID(), items: lastChair }),
    ]);

    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const products = (await app.inject({ method: "GET", url: "/products" })).json().products;
    expect(products.find((p: { id: string }) => p.id === "prd_ergo_chair").inStock).toBe(0);
  });

  it("reserves the coupon: the same coupon can't be used on a second order", async () => {
    const desk = [{ productId: "prd_oak_desk", quantity: 1 }];
    expect((await createOrder(ALICE, { id: randomUUID(), items: desk, couponCode: "WELCOME10" })).statusCode).toBe(201);

    const res = await createOrder(ALICE, { id: randomUUID(), items: desk, couponCode: "WELCOME10" });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: "COUPON_IN_USE" } });
  });

  // The tests above are refused by the quote, which reads the stock and the coupon before the order's
  // transaction starts. These two make another order commit between that read and the reservation, so
  // only the conditional UPDATE in reserveStock / reserveCoupon can refuse it. A plain race does that
  // only when the requests happen to interleave. Here the test holds the row lock instead.
  describe("when another order takes the item between the quote and the reservation", () => {
    it("refuses the last chair", async () => {
      let res!: ReturnType<typeof createOrder>;
      await db.$transaction(async (tx) => {
        await tx.product.update({ where: { id: "prd_ergo_chair" }, data: { inStock: 0 } });
        res = createOrder(ALICE, { id: randomUUID(), items: lastChair });
        await untilAnUpdateWaitsOnALock();
      });

      expect((await res).statusCode).toBe(409);
      expect((await res).json()).toMatchObject({ error: { code: "OUT_OF_STOCK", productId: "prd_ergo_chair" } });
      expect(await stockOf("prd_ergo_chair")).toBe(0);
    });

    it("refuses the coupon", async () => {
      const id = randomUUID();
      let res!: ReturnType<typeof createOrder>;
      await db.$transaction(async (tx) => {
        await tx.discountCoupon.updateMany({ where: { code: "WELCOME10", customer: { email: ALICE } }, data: { reservedByOrderId: randomUUID() } });
        res = createOrder(ALICE, { id, items: [{ productId: "prd_usb_cable", quantity: 1 }], couponCode: "WELCOME10" });
        await untilAnUpdateWaitsOnALock();
      });

      expect((await res).statusCode).toBe(409);
      expect((await res).json()).toMatchObject({ error: { code: "COUPON_IN_USE" } });
      expect((await getOrder(ALICE, id)).statusCode).toBe(404);
    });
  });

  describe("idempotency (ADR-0006)", () => {
    const body = () => ({ id: randomUUID(), items: [{ productId: "prd_oak_desk", quantity: 1 }], couponCode: "WELCOME10" });

    it("returns the same order when a request is retried, and takes stock only once", async () => {
      const request = body();
      const first = await createOrder(ALICE, request);

      const retry = await createOrder(ALICE, request);

      expect(first.statusCode).toBe(201);
      expect(retry.statusCode).toBe(200);
      expect(retry.json().order).toEqual(first.json().order);
      expect(await stockOf("prd_oak_desk")).toBe(9);
    });

    it("returns the same order when the retry arrives while the first request is still running", async () => {
      const request = body();

      const results = await Promise.all([createOrder(ALICE, request), createOrder(ALICE, request)]);

      expect(results.map((r) => r.statusCode).sort()).toEqual([200, 201]);
      expect(await stockOf("prd_oak_desk")).toBe(9);
    });
 
    it("rejects the same id with a different body", async () => {
      const request = body();
      await createOrder(ALICE, request);

      const res = await createOrder(ALICE, { ...request, items: [{ productId: "prd_oak_desk", quantity: 2 }] });

      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: { code: "IDEMPOTENCY_CONFLICT" } });
    });

    it("treats another customer's order id as not found, and changes nothing", async () => {
      const request = body();
      await createOrder(ALICE, request);

      const res = await createOrder(BRENDAN, { id: request.id, items: [{ productId: "prd_oak_desk", quantity: 1 }] });

      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_FOUND" } });
      expect(await stockOf("prd_oak_desk")).toBe(9);
    });
  });
});

describe("GET /orders/:id", () => {
  it("returns 404 for another customer's order (ADR-0008)", async () => {
    const id = randomUUID();
    await createOrder(ALICE, { id, items: [{ productId: "prd_usb_cable", quantity: 1 }] });

    const res = await getOrder(BRENDAN, id);

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: "ORDER_NOT_FOUND" } });
  });
});

describe("POST /orders: total vs. the cart preview (ADR-0011)", () => {
  const desk = [{ productId: "prd_oak_desk", quantity: 1 }];
  const preview = async () => (await quote(ALICE, { items: desk })).json().quote as { totalMinor: number; currency: string };

  it("says the total is unchanged when it matches the preview", async () => {
    const { totalMinor, currency } = await preview();
    const created = await createOrder(ALICE, { id: randomUUID(), items: desk, expected: { totalMinor, currency } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ order: { totalMinor }, totalChanged: false });
  });

  it("flags a total that differs from the preview the customer saw", async () => {
    const { totalMinor, currency } = await preview();
    const created = await createOrder(ALICE, { id: randomUUID(), items: desk, expected: { totalMinor: totalMinor - 100, currency } });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ order: { totalMinor }, totalChanged: true });
  });

  it("flags a change of currency even when the amount is the same", async () => {
    const { totalMinor } = await preview();
    const created = await createOrder(ALICE, { id: randomUUID(), items: desk, expected: { totalMinor, currency: "EUR" } });
    expect(created.json()).toMatchObject({ order: { currency: "GBP" }, totalChanged: true });
  });

  it("doesn't flag anything when the client sent no preview total", async () => {
    const created = await createOrder(ALICE, { id: randomUUID(), items: desk });
    expect(created.json().totalChanged).toBe(false);
  });
});
