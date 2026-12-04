import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, isRisky, loyaltyThresholdsReached } from "./customer-rules";

describe("loyalty coupon thresholds (ADR-0010)", () => {
  it("every 5th completed order is a threshold", () => {
    expect(loyaltyThresholdsReached(4)).toEqual([]);
    expect(loyaltyThresholdsReached(5)).toEqual([5]);
    expect(loyaltyThresholdsReached(14)).toEqual([5, 10]);
  });

  it("follows a configured interval", () => {
    expect(loyaltyThresholdsReached(6, { ...DEFAULT_RULES, loyaltyEvery: 3 })).toEqual([3, 6]);
  });
});

describe("risk alert (ADR-0010)", () => {
  it("fires when at least half of at least 4 orders were abandoned", () => {
    expect(isRisky({ completed: 2, abandoned: 2 })).toBe(true);
    expect(isRisky({ completed: 1, abandoned: 3 })).toBe(true);
  });

  it("doesn't fire below half", () => {
    expect(isRisky({ completed: 3, abandoned: 2 })).toBe(false);
  });

  it("doesn't flag a customer with fewer than 4 orders, however bad", () => {
    expect(isRisky({ completed: 0, abandoned: 3 })).toBe(false);
  });

  it("follows configured thresholds", () => {
    expect(isRisky({ completed: 1, abandoned: 1 }, { ...DEFAULT_RULES, riskMinOrders: 2 })).toBe(true);
    expect(isRisky({ completed: 3, abandoned: 2 }, { ...DEFAULT_RULES, riskRatio: 0.4 })).toBe(true);
  });
});
