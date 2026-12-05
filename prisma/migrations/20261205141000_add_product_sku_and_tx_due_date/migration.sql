-- AlterTable
ALTER TABLE "products" ADD COLUMN "sku" TEXT;

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN "due_date" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "transactions_due_date_idx" ON "transactions"("due_date");
