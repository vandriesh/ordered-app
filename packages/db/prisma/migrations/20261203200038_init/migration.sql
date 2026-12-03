-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "catalog";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "infra";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "notifications";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "orders";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "payments";

-- CreateEnum
CREATE TYPE "catalog"."Country" AS ENUM ('GB', 'IE');

-- CreateEnum
CREATE TYPE "catalog"."Currency" AS ENUM ('GBP', 'EUR');

-- CreateEnum
CREATE TYPE "catalog"."ProductCategory" AS ENUM ('furniture', 'electronics');

-- CreateEnum
CREATE TYPE "catalog"."CouponSource" AS ENUM ('seed', 'loyalty');

-- CreateEnum
CREATE TYPE "infra"."OutboxStatus" AS ENUM ('pending', 'done', 'dead');

-- CreateEnum
CREATE TYPE "notifications"."EmailKind" AS ENUM ('order_confirmation', 'refund_confirmation');

-- CreateEnum
CREATE TYPE "notifications"."EmailStatus" AS ENUM ('pending', 'sent', 'dead');

-- CreateEnum
CREATE TYPE "orders"."OrderStatus" AS ENUM ('awaiting_payment', 'confirmed', 'cancelled');

-- CreateEnum
CREATE TYPE "orders"."PaymentStatus" AS ENUM ('pending', 'paid', 'expired', 'refund_pending', 'refunded');

-- CreateEnum
CREATE TYPE "payments"."PaymentOutcome" AS ENUM ('succeeded', 'failed');

-- CreateEnum
CREATE TYPE "payments"."RefundStatus" AS ENUM ('pending', 'completed');

-- CreateTable
CREATE TABLE "catalog"."Customer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "deliveryCountry" "catalog"."Country" NOT NULL,
    "orderCurrency" "catalog"."Currency" NOT NULL,
    "completedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    "abandonedOrdersCount" INTEGER NOT NULL DEFAULT 0,
    "riskFlagged" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."DiscountCoupon" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expired" BOOLEAN NOT NULL DEFAULT false,
    "discountPercentage" INTEGER NOT NULL,
    "category" "catalog"."ProductCategory",
    "source" "catalog"."CouponSource" NOT NULL DEFAULT 'seed',
    "loyaltyKey" TEXT,
    "reservedByOrderId" TEXT,
    "usedByOrderId" TEXT,

    CONSTRAINT "DiscountCoupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortDescription" TEXT NOT NULL,
    "inStock" INTEGER NOT NULL,
    "allowSellingWhenOutOfStock" BOOLEAN NOT NULL DEFAULT false,
    "category" "catalog"."ProductCategory",
    "priceGbpMinor" INTEGER,
    "priceEurMinor" INTEGER,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infra"."OutboxEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "infra"."OutboxStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "infra"."ProcessedEvent" (
    "eventId" TEXT NOT NULL,
    "handler" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedEvent_pkey" PRIMARY KEY ("eventId","handler")
);

-- CreateTable
CREATE TABLE "notifications"."Email" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "kind" "notifications"."EmailKind" NOT NULL,
    "orderId" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" "notifications"."EmailStatus" NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Email_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."Order" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "currency" "catalog"."Currency" NOT NULL,
    "deliveryCountry" "catalog"."Country" NOT NULL,
    "couponCode" TEXT,
    "orderStatus" "orders"."OrderStatus" NOT NULL DEFAULT 'awaiting_payment',
    "paymentStatus" "orders"."PaymentStatus" NOT NULL DEFAULT 'pending',
    "subtotalMinor" INTEGER NOT NULL,
    "discountTotalMinor" INTEGER NOT NULL,
    "vatTotalMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3),
    "refundRequestedAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."OrderLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "productName" TEXT NOT NULL,
    "unitPriceMinor" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "netMinor" INTEGER NOT NULL,
    "discountPct" INTEGER NOT NULL,
    "discountMinor" INTEGER NOT NULL,
    "vatRateBp" INTEGER NOT NULL,
    "vatMinor" INTEGER NOT NULL,
    "grossMinor" INTEGER NOT NULL,

    CONSTRAINT "OrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."PaymentAttempt" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "outcome" "payments"."PaymentOutcome" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" "catalog"."Currency" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."Refund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" "catalog"."Currency" NOT NULL,
    "status" "payments"."RefundStatus" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_email_key" ON "catalog"."Customer"("email");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountCoupon_loyaltyKey_key" ON "catalog"."DiscountCoupon"("loyaltyKey");

-- CreateIndex
CREATE UNIQUE INDEX "DiscountCoupon_customerId_code_key" ON "catalog"."DiscountCoupon"("customerId", "code");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_nextRunAt_idx" ON "infra"."OutboxEvent"("status", "nextRunAt");

-- CreateIndex
CREATE UNIQUE INDEX "Email_dedupeKey_key" ON "notifications"."Email"("dedupeKey");

-- CreateIndex
CREATE INDEX "Email_orderId_idx" ON "notifications"."Email"("orderId");

-- CreateIndex
CREATE INDEX "Order_paymentStatus_expiresAt_idx" ON "orders"."Order"("paymentStatus", "expiresAt");

-- CreateIndex
CREATE INDEX "Order_customerId_createdAt_idx" ON "orders"."Order"("customerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderLine_orderId_productId_key" ON "orders"."OrderLine"("orderId", "productId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_idx" ON "payments"."PaymentAttempt"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_orderId_key" ON "payments"."Refund"("orderId");

-- AddForeignKey
ALTER TABLE "catalog"."DiscountCoupon" ADD CONSTRAINT "DiscountCoupon_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "catalog"."Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders"."OrderLine" ADD CONSTRAINT "OrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Business rules Prisma's schema language can't express:
-- ADR-0005: a product must have at least one price.
ALTER TABLE "catalog"."Product" ADD CONSTRAINT "product_has_a_price"
  CHECK ("priceGbpMinor" IS NOT NULL OR "priceEurMinor" IS NOT NULL);
ALTER TABLE "catalog"."Product" ADD CONSTRAINT "product_prices_positive"
  CHECK (("priceGbpMinor" IS NULL OR "priceGbpMinor" > 0) AND ("priceEurMinor" IS NULL OR "priceEurMinor" > 0));
-- G-15/G-16: last line of defence against overselling; stock may go negative only for backorders.
ALTER TABLE "catalog"."Product" ADD CONSTRAINT "stock_non_negative_unless_backorder"
  CHECK ("inStock" >= 0 OR "allowSellingWhenOutOfStock");
ALTER TABLE "catalog"."DiscountCoupon" ADD CONSTRAINT "discount_percentage_range"
  CHECK ("discountPercentage" BETWEEN 1 AND 100);
-- ADR-0011: quantity 1..99.
ALTER TABLE "orders"."OrderLine" ADD CONSTRAINT "quantity_range"
  CHECK ("quantity" BETWEEN 1 AND 99);
