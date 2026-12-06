// utils/exportCsv.ts
import { Expense, Transaction } from "@/types";
import { STOCK_PURCHASE_CATEGORY } from "@/lib/constants";
import { getPaidAmount, getRemainingDebt } from "@/lib/debt";
import { formatDateTime } from "@/utils/date";

function escapeCsv(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function row(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsv).join(",");
}

export function buildReportCsv(
  transactions: Transaction[],
  expenses: Expense[],
  from: string,
  to: string
): string {
  const revenue = transactions.reduce((s, t) => s + t.total_amount, 0);
  const grossProfit = transactions.reduce((s, t) => s + t.total_profit, 0);
  const opexTotal = expenses
    .filter((e) => e.category !== STOCK_PURCHASE_CATEGORY)
    .reduce((s, e) => s + e.amount, 0);
  const stockPurchaseTotal = expenses
    .filter((e) => e.category === STOCK_PURCHASE_CATEGORY)
    .reduce((s, e) => s + e.amount, 0);

  const lines: string[] = [
    row(["Laporan KHK Frozen Food", `${from} s/d ${to}`]),
    row(["Total Penjualan", revenue]),
    row(["Laba Kotor", grossProfit]),
    row(["Biaya Operasional", opexTotal]),
    row(["Laba Bersih", grossProfit - opexTotal]),
    row(["Pembelian Stok", stockPurchaseTotal]),
    "",
    row([
      "Tanggal",
      "Pembeli",
      "Tipe",
      "Metode",
      "Status",
      "Total",
      "Sudah Bayar",
      "Sisa Hutang",
      "Diskon",
      "Laba",
      "Item",
    ]),
    ...transactions.map((t) =>
      row([
        formatDateTime(t.created_at),
        t.buyer_name || "Walk-in",
        t.buyer_type,
        t.payment_method,
        t.payment_status,
        t.total_amount,
        getPaidAmount(t),
        getRemainingDebt(t),
        t.total_discount,
        t.total_profit,
        t.items.map((i) => `${i.product_name} x${i.quantity}`).join("; "),
      ])
    ),
    "",
    row(["Tanggal Biaya", "Nama Biaya", "Kategori", "Nominal"]),
    ...expenses.map((e) =>
      row([formatDateTime(e.created_at), e.name, e.category, e.amount])
    ),
  ];

  return "\uFEFF" + lines.join("\r\n");
}

export function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
