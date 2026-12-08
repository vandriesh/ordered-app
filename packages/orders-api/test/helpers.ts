import { afterAll, beforeEach, inject } from "vitest";
import { createPrismaClient, type PrismaClient } from "@fena/db";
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

/**
 * Waits until another connection is blocked on a row lock in an UPDATE. A test holds the lock in its
 * own transaction, so it can change the row between the request's read and its conditional UPDATE.
 */
export async function untilAnUpdateWaitsOnALock(db: PrismaClient): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const [row] = await db.$queryRaw<{ waiting: number }[]>`
      SELECT count(*)::int AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE 'UPDATE%'`;
    if ((row?.waiting ?? 0) > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("No request reached its UPDATE");
}
