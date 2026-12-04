/** `pnpm db:seed` (second half): loads the demo order history after the catalog seed. Re-running rewrites the fixture orders. */
import { createPrismaClient } from "@fena/db";
import { seedOrderHistory } from "./seed-history";

const db = createPrismaClient();
const n = await seedOrderHistory(db);
console.log(`Seeded ${n} past orders (dates relative to now).`);
await db.$disconnect();
