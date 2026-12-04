export { createPrismaClient, type PrismaClient } from "./client";
export * from "./generated/prisma/enums";
export { Prisma } from "./generated/prisma/client";
export type * from "./generated/prisma/models";
export { seedDatabase } from "./seed";

import type { Prisma as P } from "./generated/prisma/client";
/** A Prisma client or an open interactive transaction; module functions accept either. */
export type Tx = P.TransactionClient;
export * from "./outbox";
