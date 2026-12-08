import { describe, expect, it } from "vitest";
import { availableActions, decide, refundableUntil, type OrderState } from "./transitions";

// Order created at 10:00:00, so the 10-minute payment window closes at 10:10:00.
const expiresAt = new Date("2026-12-04T10:10:00Z");
const paidAt = new Date("2026-12-04T10:05:00Z"); // 14-day refund window closes 2026-12-18T10:05:00Z
const pending: OrderState = { paymentStatus: "pending", orderStatus: "awaiting_payment", expiresAt, paidAt: null };
const paid: OrderState = { paymentStatus: "paid", orderStatus: "confirmed", expiresAt, paidAt };
const refundPending: OrderState = { paymentStatus: "refund_pending", orderStatus: "confirmed", expiresAt, paidAt };
const expired: OrderState = { paymentStatus: "expired", orderStatus: "cancelled", expiresAt, paidAt: null };
const cancelled: OrderState = { paymentStatus: "cancelled", orderStatus: "cancelled", expiresAt, paidAt: null };

const at = (iso: string) => new Date(iso);

describe("decide (ADR-0004 state machine)", () => {
  it("a pending order can be paid before it expires", () => {
    expect(decide(pending, "pay", at("2026-12-04T10:09:59Z"))).toEqual({
      ok: true,
      next: { paymentStatus: "paid", orderStatus: "confirmed" },
    });
  });

  it("rejects payment once expiresAt is reached, even if the sweep hasn't marked the order expired yet", () => {
    // ADR-0004: pay requires expiresAt > now, so at exactly 10:10:00 the window is closed.
    expect(decide(pending, "pay", at("2026-12-04T10:10:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_EXPIRED" } });
    expect(decide(pending, "pay", at("2026-12-04T10:30:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_EXPIRED" } });
  });

  it("rejects paying an order twice", () => {
    expect(decide(paid, "pay", at("2026-12-04T10:05:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_ALREADY_PAID" } });
  });

  it("rejects paying an order the sweep has already expired", () => {
    expect(decide(expired, "pay", at("2026-12-04T10:05:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_EXPIRED" } });
  });

  it("expires a pending order once expiresAt has passed, which cancels it", () => {
    expect(decide(pending, "expire", at("2026-12-04T10:10:00.001Z"))).toEqual({
      ok: true,
      next: { paymentStatus: "expired", orderStatus: "cancelled" },
    });
  });

  it("doesn't expire an order before expiresAt", () => {
    expect(decide(pending, "expire", at("2026-12-04T10:09:59Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_EXPIRABLE" } });
  });

  it("never expires a paid order, however late the sweep runs", () => {
    expect(decide(paid, "expire", at("2026-12-04T11:00:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_EXPIRABLE" } });
  });
});

describe("refunds (ADR-0004, R-16)", () => {
  it("a paid order can be refunded within 14 days of payment; the refund then runs in the background", () => {
    expect(decide(paid, "refund", at("2026-12-18T10:04:59Z"))).toEqual({
      ok: true,
      next: { paymentStatus: "refund_pending", orderStatus: "confirmed" },
    });
  });

  it("closes the refund window 14 days after payment", () => {
    expect(decide(paid, "refund", at("2026-12-18T10:05:00Z"))).toMatchObject({ ok: false, error: { code: "REFUND_WINDOW_CLOSED" } });
  });

  it("uses a configured window instead of 14 days (G-29)", () => {
    const sevenDays = { refundWindowMs: 7 * 24 * 3_600_000 };
    expect(decide(paid, "refund", at("2026-12-11T10:04:59Z"), sevenDays)).toMatchObject({ ok: true });
    expect(decide(paid, "refund", at("2026-12-11T10:05:00Z"), sevenDays)).toMatchObject({ ok: false, error: { code: "REFUND_WINDOW_CLOSED" } });
  });

  it("can't refund an order that was never paid", () => {
    expect(decide(pending, "refund", at("2026-12-04T10:06:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_REFUNDABLE" } });
    expect(decide(expired, "refund", at("2026-12-04T10:06:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_REFUNDABLE" } });
  });

  it("completing a refund marks the order refunded and cancelled", () => {
    expect(decide(refundPending, "complete_refund", at("2026-12-05T09:00:00Z"))).toEqual({
      ok: true,
      next: { paymentStatus: "refunded", orderStatus: "cancelled" },
    });
  });

  it("only a refund in progress can be completed", () => {
    expect(decide(paid, "complete_refund", at("2026-12-05T09:00:00Z"))).toMatchObject({ ok: false, error: { code: "NO_REFUND_IN_PROGRESS" } });
  });
});

describe("decide: the customer cancels an unpaid order (G-24)", () => {
  it("cancels a pending order within its payment window", () => {
    expect(decide(pending, "cancel", at("2026-12-04T10:09:59Z"))).toEqual({
      ok: true,
      next: { paymentStatus: "cancelled", orderStatus: "cancelled" },
    });
  });

  it("refuses once expiresAt is reached: from then on the sweep expires it", () => {
    expect(decide(pending, "cancel", at("2026-12-04T10:10:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_CANCELLABLE" } });
    expect(decide(pending, "expire", at("2026-12-04T10:10:00.001Z"))).toMatchObject({ ok: true });
  });

  it("refuses a paid, expired or already cancelled order", () => {
    const now = at("2026-12-04T10:05:00Z");
    for (const order of [paid, expired, cancelled, refundPending]) {
      expect(decide(order, "cancel", now)).toMatchObject({ ok: false, error: { code: "ORDER_NOT_CANCELLABLE" } });
    }
  });

  it("a cancelled order can't be paid or expired", () => {
    expect(decide(cancelled, "pay", at("2026-12-04T10:05:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_CANCELLED" } });
    expect(decide(cancelled, "expire", at("2026-12-04T10:30:00Z"))).toMatchObject({ ok: false, error: { code: "ORDER_NOT_EXPIRABLE" } });
    expect(availableActions(cancelled, at("2026-12-04T10:05:00Z"))).toEqual([]);
  });
});

describe("availableActions (what the customer can do now, R-18)", () => {
  it("offers pay while the payment window is open", () => {
    expect(availableActions(pending, at("2026-12-04T10:05:00Z"))).toEqual(["pay", "cancel"]);
  });

  it("offers nothing once the window has closed, before the sweep runs", () => {
    expect(availableActions(pending, at("2026-12-04T10:10:00Z"))).toEqual([]);
  });

  it("offers refund for a paid order until the refund window closes", () => {
    expect(availableActions(paid, at("2026-12-10T12:00:00Z"))).toEqual(["refund"]);
    expect(availableActions(paid, at("2026-12-18T10:05:00Z"))).toEqual([]);
  });

  it("offers nothing for expired orders or refunds already requested", () => {
    expect(availableActions(expired, at("2026-12-04T10:05:00Z"))).toEqual([]);
    expect(availableActions(refundPending, at("2026-12-05T10:00:00Z"))).toEqual([]);
  });
});

describe("refundableUntil (the deadline shown in 'Problem with this order?', R-16/R-18)", () => {
  it("is 14 days after payment, the first moment a refund is refused", () => {
    const deadline = refundableUntil(paid);
    expect(deadline).toEqual(at("2026-12-18T10:05:00Z"));
    expect(decide(paid, "refund", deadline!)).toMatchObject({ ok: false, error: { code: "REFUND_WINDOW_CLOSED" } });
  });

  it("follows a configured window (G-29)", () => {
    expect(refundableUntil(paid, { refundWindowMs: 7 * 24 * 3_600_000 })).toEqual(at("2026-12-11T10:05:00Z"));
  });

  it("has no deadline for an order that was never paid", () => {
    expect(refundableUntil(pending)).toBeNull();
    expect(refundableUntil(expired)).toBeNull();
  });
});
