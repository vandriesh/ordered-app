-- AlterEnum
ALTER TYPE "orders"."PaymentStatus" ADD VALUE 'cancelled';

-- AlterTable
ALTER TABLE "orders"."Order" ADD COLUMN     "cancelledAt" TIMESTAMP(3);
