import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: new URL("../../.env", import.meta.url).pathname });

export default defineConfig({
  // Multi-file schema: one .prisma file per module (ADR-0001, ADR-0002)
  schema: "prisma/schema",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: { url: env("DATABASE_URL") },
});
