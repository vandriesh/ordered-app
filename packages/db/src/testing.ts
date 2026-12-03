import type { PrismaClient } from "./generated/prisma/client";
import { seedDatabase } from "./seed";

const MODULE_SCHEMAS = ["catalog", "orders", "payments", "notifications", "infra"];

/** Test helper: empty every module table, then load the seed. Use only against a throwaway database. */
export async function resetDatabase(db: PrismaClient): Promise<void> {
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT format('%I.%I', table_schema, table_name) AS name
    FROM information_schema.tables
    WHERE table_schema = ANY(${MODULE_SCHEMAS}) AND table_type = 'BASE TABLE'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(", ")} CASCADE`);
  await seedDatabase(db);
}
