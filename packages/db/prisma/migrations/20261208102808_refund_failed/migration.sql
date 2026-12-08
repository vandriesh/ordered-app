-- AlterEnum
ALTER TYPE "payments"."RefundStatus" ADD VALUE 'failed';

-- AlterTable
ALTER TABLE "orders"."Order" ADD COLUMN     "refundFailedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "payments"."Refund" ADD COLUMN     "failedAt" TIMESTAMP(3);
