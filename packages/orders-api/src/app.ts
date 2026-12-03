import Fastify, { type FastifyInstance } from "fastify";
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import type { PrismaClient } from "@fena/db";

export interface AppDeps {
  db: PrismaClient;
}

/**
 * Builds the stateless HTTP app (ADR-0001). No listening here, so tests drive it with app.inject().
 * All state lives in Postgres; any number of copies can run behind a load balancer.
 */
export function buildApp({ db }: AppDeps, opts: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({ logger: opts.logger ?? false }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Readiness probe: fails when the DB is unreachable, so a load balancer stops routing here.
  app.get("/health", async () => {
    await db.$queryRaw`SELECT 1`;
    return { status: "ok" };
  });

  return app;
}
