import type { FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@fena/db";
import { findCustomerByEmail, type CatalogCustomer } from "@fena/catalog";

declare module "fastify" {
  interface FastifyRequest {
    customer: CatalogCustomer;
  }
}

/**
 * ADR-0008: the only place that turns the caller into a customer. Handlers read request.customer
 * and scope every query to it. In production this reads a verified token instead of a header.
 */
export function customerScope(db: PrismaClient) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const email = request.headers["x-customer-email"];
    if (typeof email !== "string" || email.trim() === "") {
      return reply.code(400).send({ error: { code: "MISSING_CUSTOMER_EMAIL", message: "X-Customer-Email header is required" } });
    }
    const customer = await findCustomerByEmail(db, email);
    if (!customer) {
      return reply.code(404).send({ error: { code: "CUSTOMER_NOT_FOUND", message: "No customer with this email" } });
    }
    request.customer = customer;
  };
}
