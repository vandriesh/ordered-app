/**
 * ADR-0010: the two rules invented for the customer counters (PM-3). Pure, so thresholds can be
 * tested without a database; catalog's event handlers apply them after every counter change.
 */
export interface CustomerRules {
  /** A loyalty coupon is issued at every multiple of this many completed orders. */
  loyaltyEvery: number;
  loyaltyPercent: number;
  /** Abandoned share of all orders at or above which a customer is flagged… */
  riskRatio: number;
  /** …once they have at least this many orders. */
  riskMinOrders: number;
}

export const DEFAULT_RULES: CustomerRules = { loyaltyEvery: 5, loyaltyPercent: 10, riskRatio: 0.5, riskMinOrders: 4 };

/** Every threshold (5, 10, …) at or below the completed count: each one earns one coupon. */
export function loyaltyThresholdsReached(completed: number, rules: CustomerRules = DEFAULT_RULES): number[] {
  const count = Math.floor(Math.max(completed, 0) / rules.loyaltyEvery);
  return Array.from({ length: count }, (_, i) => (i + 1) * rules.loyaltyEvery);
}

export function isRisky(counts: { completed: number; abandoned: number }, rules: CustomerRules = DEFAULT_RULES): boolean {
  const total = counts.completed + counts.abandoned;
  return total >= rules.riskMinOrders && counts.abandoned >= rules.riskRatio * total;
}
