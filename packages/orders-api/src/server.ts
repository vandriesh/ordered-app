import { createPrismaClient } from "@fena/db";
import { buildApp } from "./app";

const db = createPrismaClient();
const app = buildApp({ db }, { logger: true });
const port = Number(process.env.PORT ?? 3000);

await app.listen({ port, host: "0.0.0.0" });

// Graceful shutdown: finish in-flight requests, then release DB connections.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    await db.$disconnect();
    process.exit(0);
  });
}
