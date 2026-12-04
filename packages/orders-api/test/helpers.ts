import { afterAll, beforeEach, inject } from "vitest";
import { createPrismaClient } from "@fena/db";
import { resetDatabase } from "@fena/db/testing";
import type {} from "@fena/db/test-global-setup"; // types inject("databaseUrl")
import { buildApp } from "../src/app";

/** A clock tests can move forward, so the 10-minute payment window passes instantly. */
export function testClock() {
  let offsetMs = 0;
  return {
    now: () => new Date(Date.now() + offsetMs),
    advance: (ms: number) => void (offsetMs += ms),
    reset: () => void (offsetMs = 0),
  };
}

/** Call at the top of a test file: a fresh app + freshly seeded database for every test. */
export function useTestApp(options: { demoStaffViews?: boolean } = {}) {
  const db = createPrismaClient(inject("databaseUrl"));
  const clock = testClock();
  const app = buildApp({ db, now: clock.now, ...options });

  beforeEach(async () => {
    clock.reset();
    await resetDatabase(db);
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  return { app, db, clock };
}
