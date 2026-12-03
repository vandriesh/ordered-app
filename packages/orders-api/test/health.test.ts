import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers";

const { app } = useTestApp();

describe("GET /health", () => {
  it("reports ok when the database is reachable", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });
});
