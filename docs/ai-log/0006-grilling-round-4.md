# 0006 — Grilling round 4: loyalty, risk, demo failures, cart rules

- **Date:** 2026-12-03
- **Stage (§4):** Plan

## Prompt (verbatim)

```
q25: agree
q26: agree with the scenario
q27: accept
q28: agree, and - coupon is applied entered before checking out - user must see the coupon "effect"
q29: yes init
q30: agree
```

## Engineer decisions

| Q | Decision | Record |
|---|---|---|
| Q25 | Loyalty coupon every 5th completed order; unused coupon revoked after a refund | ADR-0010 |
| Q26 | Risk flag on abandon ratio, no blocking | ADR-0010 |
| Q27 | Deterministic demo failures + dead-letter customer | ADR-0003 |
| Q28 | Cart limits; **engineer added**: coupon entered before checkout with a visible effect → price preview endpoint | ADR-0011 |
| Q29 | Local git repo now | — |
| Q30 | Vertical slices, test-first | analysis.md §3 |
