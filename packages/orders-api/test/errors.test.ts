import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@fena/db";
import { buildApp } from "../src/app";

// Nothing listens on port 1, so every query fails, as it would with Postgres down.
const deadDb = createPrismaClient("postgresql://orders:orders@127.0.0.1:1/orders");
const app = buildApp({ db: deadDb });
afterAll(async () => {
  await app.close();
  await deadDb.$disconnect();
});

describe("unexpected errors (Postgres down)", () => {
  it.each([
    ["GET /products", { method: "GET" as const, url: "/products" }],
    ["GET /me", { method: "GET" as const, url: "/me", headers: { "x-customer-email": "alice@example.com" } }],
  ])("%s answers a plain 500, without internal details", async (_, request) => {
    const res = await app.inject(request);

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: { code: "INTERNAL", message: "Something went wrong. Please try again." } });
    expect(res.body).not.toMatch(/prisma|ECONNREFUSED|\/Users\/|node_modules/i);
  });

  it("keeps the explanation for a client error: a bad query is still a 400 that says what's wrong", async () => {
    const res = await app.inject({ method: "GET", url: "/orders?limit=0", headers: { "x-customer-email": "alice@example.com" } });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/limit/);
  });
});
