# ADR-0008: Customer scoping without authentication

- **Status:** Accepted (grilling round 3, 2026-12-03)
- **Date:** 2026-12-03
- **Category:** architecture
- **Requirements:** R-03, R-04, R-18; G-13, G-17, G-18

## Context

Authentication is out of scope (§6), but orders belong to a customer: customer 1 must not see or act on customer 2's orders. The email is the only identity we have.

## Decision

- The UI asks for the email once, keeps it in `localStorage`, and sends it as an `X-Customer-Email` header on every request.
- The API resolves the email to a customer (unknown → `404 customer not found`, R-04) and **scopes every query** to that customer: the order list, order detail, the coupon list, pay, refund.
- An order that belongs to another customer returns **`404`, not `403`**, so its existence isn't revealed.
- Order IDs are UUIDs (ADR-0006), so they can't be guessed or enumerated.
- The scoping lives in one Fastify `preHandler` that puts `customerId` on the request. Handlers never read the email themselves.

## Known limitation

An email is not a secret. Anyone who types another customer's email acts as that customer. How authentication works is out of scope. In production the `preHandler` would read `customerId` from a verified token instead of the header, and **nothing else changes**. This is production blocker #1 in the readiness doc.
