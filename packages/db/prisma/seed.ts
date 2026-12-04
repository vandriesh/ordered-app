/** `pnpm db:seed`: loads the demo data. Re-running resets stock and counters to the fixtures. */
import { createPrismaClient } from "../src/client";
import { seedDatabase } from "../src/seed";
import { customers, products } from "../src/seed-data";

const db = createPrismaClient();
await seedDatabase(db);
console.log(`Seeded ${customers.length} customers, ${products.length} products.`);
await db.$disconnect();
