import assert from "node:assert/strict";
import { buildSkuPrefix, defaultDueDate, isOverdueDebt } from "../lib/sku";
import { accumulatePaymentBreakdown, getPaidAmount, getRemainingDebt } from "../lib/debt";
import { formatReceiptForWhatsApp } from "../utils/whatsappReceipt";
import { buildReceiptString } from "../utils/printReceipt";
import { formatRupiah } from "../utils/currency";
import { buildReportCsv } from "../utils/exportCsv";
import { todayISO, wibDayStart, wibDayEnd, wibMonthStart } from "../utils/date";
import { Transaction } from "../types";

assert.equal(buildSkuPrefix("Nugget"), "NUG");
assert.equal(buildSkuPrefix("Sosis & Bakso"), "SOS");
assert.equal(buildSkuPrefix("A"), "PRD");
assert.equal(buildSkuPrefix(""), "PRD");
assert.equal(buildSkuPrefix("   "), "PRD");

const base = new Date("2026-12-05T10:00:00.000Z");
const due = defaultDueDate(base);
assert.equal(due.toISOString().slice(0, 10), "2026-12-12");

// WIB boundary tests: 2026-12-05 01:00 WIB == 2026-12-04 18:00 UTC
const earlyMorningWib = new Date("2026-12-04T18:00:00.000Z");
assert.equal(todayISO(earlyMorningWib), "2026-12-05");
assert.equal(wibDayStart("2026-12-05").toISOString(), "2026-12-04T17:00:00.000Z");
assert.equal(wibDayEnd("2026-12-05").toISOString(), "2026-12-05T16:59:59.999Z");
assert.equal(wibMonthStart("2026-12").toISOString(), "2026-11-30T17:00:00.000Z");

const now = new Date("2026-12-10T12:00:00+07:00");
assert.equal(
  isOverdueDebt({ payment_status: "paid", due_date: "2026-12-01T00:00:00.000Z", created_at: "2026-11-20T00:00:00.000Z" }, now),
  false
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: "2026-12-09T00:00:00+07:00", created_at: "2026-12-01T00:00:00+07:00" }, now),
  true
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: "2026-12-10T15:00:00+07:00", created_at: "2026-12-01T00:00:00+07:00" }, now),
  false
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: null, created_at: "2026-12-01T00:00:00+07:00" }, now),
  true
);
assert.equal(
  isOverdueDebt({ payment_status: "pending", due_date: null, created_at: "2026-12-05T00:00:00+07:00" }, now),
  false
);

// Debt helpers
assert.equal(getRemainingDebt({ total_amount: 100000, paid_amount: 40000, payment_status: "pending" }), 60000);
assert.equal(getRemainingDebt({ total_amount: 100000, paid_amount: 0, payment_status: "paid" }), 0);
assert.equal(getPaidAmount({ total_amount: 100000, paid_amount: 40000, payment_status: "pending" }), 40000);
assert.equal(getPaidAmount({ total_amount: 100000, paid_amount: 0, payment_status: "paid" }), 100000);

// WhatsApp receipt & CSV export
const sampleTx: Transaction = {
  id: "tx-1",
  total_amount: 90000,
  total_discount: 0,
  total_profit: 20000,
  payment_method: "tunai",
  cash_received: null,
  payment_status: "pending",
  paid_amount: 30000,
  paid_at: null,
  buyer_type: "cafe",
  buyer_name: 'Kafe "Senja"',
  due_date: "2026-12-12T00:00:00.000Z",
  created_at: "2026-12-06T03:00:00.000Z",
  items: [
    {
      id: "it-1",
      transaction_id: "tx-1",
      product_id: "p-1",
      product_name: "Nugget Fiesta",
      quantity: 2,
      sell_price: 45000,
      buy_price: 35000,
      discount_type: "none",
      discount_value: 0,
      discount_amount: 0,
      final_price: 45000,
      subtotal: 90000,
      profit: 20000,
    },
  ],
};

const waText = formatReceiptForWhatsApp(sampleTx);
assert.ok(waText.includes("*KHK FROZEN FOOD*"));
assert.ok(waText.includes("Status: HUTANG (Cicil)"));
assert.ok(waText.includes(`Sisa: ${formatRupiah(60000)}`));

const csvText = buildReportCsv([sampleTx], [], "2026-12-01", "2026-12-06");
assert.ok(csvText.startsWith("\uFEFF"));
assert.ok(csvText.includes('"Kafe ""Senja"""'));
assert.ok(csvText.includes("30000,60000"));

// Payment breakdown with partial debt payments
const bd = accumulatePaymentBreakdown([
  {
    total_amount: 90000,
    paid_amount: 30000,
    payment_status: "pending",
    payment_method: "qris",
    debt_payments: [
      { amount: 10000, payment_method: "tunai" },
      { amount: 20000, payment_method: "qris" },
    ],
  },
  {
    total_amount: 50000,
    paid_amount: 50000,
    payment_status: "paid",
    payment_method: "transfer",
  },
]);
assert.deepEqual(bd, { tunai: 10000, qris: 20000, transfer: 50000, hutang: 60000 });

// Thermal receipt string for partial debt, full debt & paid tunai
const pendingReceipt = buildReceiptString(sampleTx);
assert.ok(!pendingReceipt.includes("BELUM LUNAS"));
assert.ok(pendingReceipt.includes("Sudah Bayar"));
assert.ok(pendingReceipt.includes("Sisa"));

const unpaidReceipt = buildReceiptString({
  ...sampleTx,
  paid_amount: 0,
});
assert.ok(!unpaidReceipt.includes("BELUM LUNAS"));
assert.ok(!unpaidReceipt.includes("Status"));
assert.ok(!unpaidReceipt.includes("--------------------------------\n--------------------------------\n"));

const paidReceipt = buildReceiptString({
  ...sampleTx,
  payment_status: "paid",
  payment_method: "tunai",
  cash_received: 100000,
});
assert.ok(paidReceipt.includes("Tunai"));
assert.ok(paidReceipt.includes("Kembalian"));

console.log("verify-v2-helpers: all assertions passed");
