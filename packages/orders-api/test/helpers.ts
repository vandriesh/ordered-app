import { afterAll, beforeEach, inject } from "vitest";
import { createPrismaClient } from "@fena/db";
import { resetDatabase } from "@fena/db/testing";
import { buildApp } from "../src/app";

/** Call at the top of a test file: a fresh app + freshly seeded database for every test. */
export function useTestApp() {
  const db = createPrismaClient(inject("databaseUrl"));
  const app = buildApp({ db });

  beforeEach(async () => {
    await resetDatabase(db);
  });
  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  return { app, db };
}
