import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
  }
}

let container: StartedPostgreSqlContainer;

/**
 * Vitest globalSetup shared by every package with database tests: one throwaway Postgres per test
 * run, migrated with the real Prisma migrations (ADR-0009). Tests read the URL with inject("databaseUrl").
 */
export async function setup(project: TestProject) {
  container = await new PostgreSqlContainer("postgres:17-alpine").start();
  const databaseUrl = container.getConnectionUri();
  execFileSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "ignore",
  });
  project.provide("databaseUrl", databaseUrl);
}

export async function teardown() {
  await container?.stop();
}
