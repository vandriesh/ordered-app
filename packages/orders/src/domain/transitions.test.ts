import { describe, expect, it } from "vitest";
import { availableActions, decide, type OrderState } from "./transitions";

// Order created at 10:00:00, so the 10-minute payment window closes at 10:10:00.
const expiresAt = new Date("2026-12-04T10:10:00Z");
const pending: OrderState = { paymentStatus: "pending", orderStatus: "awaiting_payment", expiresAt };
const paid: OrderState = { paymentStatus: "paid", orderStatus: "confirmed", expiresAt };
const expired: OrderState = { paymentStatus: "expired", orderStatus: "cancelled", expiresAt };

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

describe("availableActions (what the customer can do now, R-18)", () => {
  it("offers pay while the payment window is open", () => {
    expect(availableActions(pending, at("2026-12-04T10:05:00Z"))).toEqual(["pay"]);
  });

  it("offers nothing once the window has closed, before the sweep runs", () => {
    expect(availableActions(pending, at("2026-12-04T10:10:00Z"))).toEqual([]);
  });

  it("offers nothing for paid or expired orders (refund arrives in step 5)", () => {
    expect(availableActions(paid, at("2026-12-04T10:05:00Z"))).toEqual([]);
    expect(availableActions(expired, at("2026-12-04T10:05:00Z"))).toEqual([]);
  });
});
