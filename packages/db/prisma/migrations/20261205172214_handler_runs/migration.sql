-- CreateEnum
CREATE TYPE "infra"."HandlerRunOutcome" AS ENUM ('ok', 'failed');

-- CreateTable
CREATE TABLE "infra"."HandlerRun" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "orderId" TEXT,
    "handler" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "outcome" "infra"."HandlerRunOutcome" NOT NULL,
    "error" TEXT,
    "retryAt" TIMESTAMP(3),
    "gaveUp" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HandlerRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HandlerRun_orderId_at_idx" ON "infra"."HandlerRun"("orderId", "at");
