-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "paid_amount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "stock_logs" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "product_name" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "stock_after" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debt_payments" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "payment_method" TEXT NOT NULL DEFAULT 'tunai',
    "cash_received" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debt_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_closings" (
    "id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "opening_cash" INTEGER NOT NULL DEFAULT 0,
    "cash_sales" INTEGER NOT NULL,
    "debt_cash" INTEGER NOT NULL,
    "cash_expenses" INTEGER NOT NULL,
    "expected_cash" INTEGER NOT NULL,
    "actual_cash" INTEGER NOT NULL,
    "difference" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_closings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_logs_product_id_idx" ON "stock_logs"("product_id");

-- CreateIndex
CREATE INDEX "stock_logs_created_at_idx" ON "stock_logs"("created_at");

-- CreateIndex
CREATE INDEX "debt_payments_transaction_id_idx" ON "debt_payments"("transaction_id");

-- CreateIndex
CREATE INDEX "debt_payments_created_at_idx" ON "debt_payments"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "daily_closings_date_key" ON "daily_closings"("date");

-- AddForeignKey
ALTER TABLE "stock_logs" ADD CONSTRAINT "stock_logs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
