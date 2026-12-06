// app/reports/ReportsClient.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BuyerType, DailyClosing, Expense, PaymentMethod, PaymentStatus, Transaction } from "@/types";
import { formatRupiah } from "@/utils/currency";
import { currentMonth, formatDateForInput, formatDateShort, formatDateTime, todayISO } from "@/utils/date";
import { printViaRawBT } from "@/utils/printReceipt";
import { buildReportCsv, downloadCsv } from "@/utils/exportCsv";
import { getPaidAmount, getRemainingDebt } from "@/lib/debt";
import {
  BUYER_TYPES,
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  STOCK_PURCHASE_CATEGORY,
} from "@/lib/constants";
import Modal from "@/components/ui/Modal";
import LunasModal from "@/components/ui/LunasModal";
import ReceiptDetailModal from "@/components/ui/ReceiptDetailModal";
import Toast from "@/components/ui/Toast";
import SalesBarChart, { SalesBarPoint } from "@/components/ui/SalesBarChart";
import {
  CashIcon,
  DownloadIcon,
  EditIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptIcon,
  RefreshIcon,
  TrashIcon,
} from "@/components/ui/Icons";

interface ReportsClientProps {
  initialTransactions: Transaction[];
  initialExpenses: Expense[];
  defaultFrom: string;
  defaultTo: string;
}

type PeriodPreset = "today" | "week" | "month" | "custom";

const PAY_LABEL: Record<string, string> = {
  tunai: "Tunai",
  qris: "QRIS",
  transfer: "Transfer",
};

const BUYER_LABEL: Record<string, string> = {
  walk_in: "Toko",
  cafe: "Kafe",
  individual: "Perorangan",
};

export default function ReportsClient({
  initialTransactions,
  initialExpenses,
  defaultFrom,
  defaultTo,
}: ReportsClientProps) {
  const router = useRouter();
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions);
  const [expenses, setExpenses] = useState<Expense[]>(initialExpenses);
  const [period, setPeriod] = useState<PeriodPreset>("month");
  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(defaultTo);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  // Modals
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [editTx, setEditTx] = useState<Transaction | null>(null);
  const [deleteTx, setDeleteTx] = useState<Transaction | null>(null);
  const [lunasTx, setLunasTx] = useState<Transaction | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [toast, setToast] = useState<{ msg: string; variant?: "lime" | "error" } | null>(null);
  const showToast = (msg: string, variant: "lime" | "error" = "lime") => {
    setToast({ msg, variant });
    setTimeout(() => setToast(null), 3000);
  };

  const fetchPeriodData = async (from: string, to: string) => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch(
        `/api/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      const data = await res.json();
      if (!data.success) {
        setLoadError(data.error || "Gagal memuat laporan");
        return;
      }
      setTransactions(data.data.transactions || []);
      setExpenses(data.data.expenses || []);
    } catch {
      setLoadError("Gagal menghubungi server");
    } finally {
      setLoading(false);
    }
  };

  const selectPreset = (preset: PeriodPreset) => {
    setPeriod(preset);
    if (preset === "custom") return;

    const today = todayISO();
    let from = today;
    if (preset === "week") {
      const d = new Date();
      d.setDate(d.getDate() - 6);
      from = formatDateForInput(d);
    } else if (preset === "month") {
      from = currentMonth() + "-01";
    }
    setDateFrom(from);
    setDateTo(today);
    fetchPeriodData(from, today);
  };

  const summary = useMemo(() => {
    const revenue = transactions.reduce((s, t) => s + t.total_amount, 0);
    const totalDiscount = transactions.reduce((s, t) => s + t.total_discount, 0);
    const grossProfit = transactions.reduce((s, t) => s + t.total_profit, 0);

    const opexList = expenses.filter((e) => e.category !== STOCK_PURCHASE_CATEGORY);
    const opex = opexList.reduce((s, e) => s + e.amount, 0);
    const stockPurchase = expenses
      .filter((e) => e.category === STOCK_PURCHASE_CATEGORY)
      .reduce((s, e) => s + e.amount, 0);

    const netProfit = grossProfit - opex;
    const netAfterStock = netProfit - stockPurchase;
    const margin = revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0;

    // Payment method breakdown
    const methods = { tunai: 0, qris: 0, transfer: 0, hutang: 0 };
    for (const tx of transactions) {
      if (tx.payment_status === "pending") {
        methods.hutang += tx.total_amount;
      } else if (tx.payment_method === "qris") {
        methods.qris += tx.total_amount;
      } else if (tx.payment_method === "transfer") {
        methods.transfer += tx.total_amount;
      } else {
        methods.tunai += tx.total_amount;
      }
    }

    // Top 10 Products
    const prodMap = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const tx of transactions) {
      for (const item of tx.items) {
        const cur = prodMap.get(item.product_name);
        if (cur) {
          cur.qty += item.quantity;
          cur.revenue += item.subtotal;
        } else {
          prodMap.set(item.product_name, {
            name: item.product_name,
            qty: item.quantity,
            revenue: item.subtotal,
          });
        }
      }
    }
    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);

    return {
      revenue,
      totalDiscount,
      grossProfit,
      opex,
      opexCount: opexList.length,
      stockPurchase,
      netProfit,
      netAfterStock,
      margin,
      methods,
      topProducts,
    };
  }, [transactions, expenses]);

  // Build up to 7-day / period bar chart data
  const chartData = useMemo<SalesBarPoint[]>(() => {
    const dayMap = new Map<string, { total: number; count: number }>();
    for (const tx of transactions) {
      const iso = new Date(tx.created_at).toLocaleDateString("en-CA", {
        timeZone: "Asia/Jakarta",
      });
      const cur = dayMap.get(iso);
      if (cur) {
        cur.total += tx.total_amount;
        cur.count += 1;
      } else {
        dayMap.set(iso, { total: tx.total_amount, count: 1 });
      }
    }

    const end = new Date(dateTo + "T12:00:00");
    const todayIso = todayISO();
    const daysToShow = period === "today" ? 1 : 7;
    return Array.from({ length: daysToShow }, (_, i) => {
      const d = new Date(end);
      d.setDate(d.getDate() - (daysToShow - 1 - i));
      const iso = d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
      const label = d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Jakarta",
      });
      const found = dayMap.get(iso);
      return {
        date: iso,
        label,
        total: found?.total ?? 0,
        count: found?.count ?? 0,
        isToday: iso === todayIso,
      };
    });
  }, [transactions, dateTo, period]);

  const handleDeleteExpense = async (exp: Expense) => {
    try {
      const res = await fetch(`/api/expenses/${exp.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || "Gagal menghapus biaya", "error");
        return;
      }
      setExpenses((prev) => prev.filter((e) => e.id !== exp.id));
      showToast(`${exp.name} dihapus`);
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server", "error");
    }
  };

  const handleConfirmLunas = async (
    method: PaymentMethod,
    cashReceived?: number,
    payAmount?: number
  ) => {
    if (!lunasTx) return;
    setProcessing(true);
    try {
      const res = await fetch(`/api/transactions/${lunasTx.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payment_method: method,
          cash_received: cashReceived,
          ...(payAmount ? { amount: payAmount } : {}),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || "Gagal melunasi nota", "error");
        return;
      }
      setTransactions((prev) =>
        prev.map((t) => (t.id === lunasTx.id ? { ...t, ...data.data } : t))
      );
      if (detailTx?.id === lunasTx.id) setDetailTx(data.data);
      setLunasTx(null);
      showToast(
        data.data.payment_status === "paid"
          ? "Nota berhasil ditandai lunas"
          : `Cicilan dicatat (sisa ${formatRupiah(getRemainingDebt(data.data))})`
      );
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setProcessing(false);
    }
  };

  const handleSaveEditTx = async (payload: {
    payment_method: PaymentMethod;
    payment_status: PaymentStatus;
    buyer_type: BuyerType;
    buyer_name: string;
    cash_received: number | null;
  }) => {
    if (!editTx) return;
    setProcessing(true);
    try {
      const res = await fetch(`/api/transactions/${editTx.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || "Gagal menyimpan perubahan", "error");
        return;
      }
      setTransactions((prev) =>
        prev.map((t) => (t.id === editTx.id ? data.data : t))
      );
      if (detailTx?.id === editTx.id) setDetailTx(data.data);
      setEditTx(null);
      showToast("Transaksi diperbarui");
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setProcessing(false);
    }
  };

  const handleDeleteTx = async () => {
    if (!deleteTx) return;
    setProcessing(true);
    try {
      const res = await fetch(`/api/transactions/${deleteTx.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) {
        showToast(data.error || "Gagal menghapus transaksi", "error");
        return;
      }
      setTransactions((prev) => prev.filter((t) => t.id !== deleteTx.id));
      if (detailTx?.id === deleteTx.id) setDetailTx(null);
      setDeleteTx(null);
      showToast(data.message || "Transaksi dihapus dan stok dikembalikan");
      router.refresh();
    } catch {
      showToast("Gagal menghubungi server", "error");
    } finally {
      setProcessing(false);
    }
  };

  const methodTotal = Math.max(1, summary.revenue);
  const methodRows = [
    { label: "Tunai", amount: summary.methods.tunai, color: "bg-ink" },
    { label: "QRIS", amount: summary.methods.qris, color: "bg-frost" },
    { label: "Transfer", amount: summary.methods.transfer, color: "bg-coral" },
    { label: "Hutang", amount: summary.methods.hutang, color: "bg-amber/50" },
  ];

  return (
    <div className="space-y-4 p-4 min-[900px]:p-6">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} />

      {/* Header + Period Controls */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[27px] font-bold leading-none text-ink min-[900px]:text-[30px]">
            Laporan &amp; Biaya
          </h1>
          <p className="money mt-1.5 text-[12px] text-mut">
            {dateFrom} s/d {dateTo} · {transactions.length} struk
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Periode laporan">
            {(
              [
                { id: "today", label: "Hari ini" },
                { id: "week", label: "7 hari" },
                { id: "month", label: "Bulan ini" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={period === p.id}
                className={`chip ${period === p.id ? "active" : ""}`}
                onClick={() => selectPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="chip !min-h-[44px]"
            onClick={() => {
              const csv = buildReportCsv(transactions, expenses, dateFrom, dateTo);
              downloadCsv(`laporan-khk-${dateFrom}-sd-${dateTo}.csv`, csv);
              showToast("Laporan CSV diunduh");
            }}
          >
            <DownloadIcon size={16} /> Export CSV
          </button>

          <button
            type="button"
            className="chip !min-h-[44px]"
            onClick={() => setClosingModalOpen(true)}
          >
            <CashIcon size={16} /> Tutup kasir
          </button>

          <button
            type="button"
            className="btn-ink !min-h-[44px] px-4 !text-[12.5px]"
            onClick={() => setExpenseModalOpen(true)}
          >
            <PlusIcon size={16} /> Catat biaya
          </button>
        </div>
      </header>

      {/* Custom Date Range Bar */}
      {period === "custom" && (
        <div className="panel flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[140px] flex-1">
            <label htmlFor="rep-from" className="block text-[11.5px] font-semibold text-mut">
              Dari tanggal
            </label>
            <input
              id="rep-from"
              type="date"
              className="field-input mt-1"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
          </div>
          <div className="min-w-[140px] flex-1">
            <label htmlFor="rep-to" className="block text-[11.5px] font-semibold text-mut">
              Sampai tanggal
            </label>
            <input
              id="rep-to"
              type="date"
              className="field-input mt-1"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn-lime !min-h-[44px] px-5"
            disabled={loading}
            onClick={() => fetchPeriodData(dateFrom, dateTo)}
          >
            {loading ? "Memuat..." : "Terapkan"}
          </button>
        </div>
      )}

      {loadError && (
        <div role="alert" className="panel flex items-center justify-between gap-3 bg-[#FBE7E5] p-4 text-danger">
          <span className="text-[13px] font-semibold">{loadError}</span>
          <button
            type="button"
            className="btn-ink !min-h-[40px] px-3 !text-[12px]"
            onClick={() => fetchPeriodData(dateFrom, dateTo)}
          >
            <RefreshIcon size={14} /> Muat ulang
          </button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-3">
        <section className="rounded-[22px] bg-lime p-4 text-ink" aria-label="Laba bersih">
          <p className="text-[11px] font-semibold text-ink/75">Laba bersih</p>
          <p className="money mt-1 font-display text-[19px] font-extrabold leading-tight text-ink whitespace-nowrap min-[900px]:text-[26px]">
            {formatRupiah(summary.netProfit)}
          </p>
          <p className="money mt-1 text-[11px] font-semibold text-ink/75">
            Margin {summary.margin}%
            {summary.stockPurchase > 0
              ? ` · setelah beli stok ${formatRupiah(summary.netAfterStock)}`
              : ""}
          </p>
        </section>

        <section className="panel p-4" aria-label="Omzet">
          <p className="text-[11px] font-semibold text-mut">Omzet</p>
          <p className="money mt-1 font-display text-[19px] font-extrabold leading-tight text-ink whitespace-nowrap min-[900px]:text-[26px]">
            {formatRupiah(summary.revenue)}
          </p>
          <p className="money mt-1 text-[11px] font-semibold text-[#2F7A45]">
            {transactions.length} struk
            {summary.totalDiscount > 0 ? ` · diskon ${formatRupiah(summary.totalDiscount)}` : ""}
          </p>
        </section>

        <section className="panel col-span-2 p-4 min-[900px]:col-span-1" aria-label="Biaya operasional">
          <p className="text-[11px] font-semibold text-mut">Biaya operasional</p>
          <p className="money mt-1 font-display text-[22px] font-extrabold leading-tight text-ink min-[900px]:text-[26px]">
            {formatRupiah(summary.opex)}
          </p>
          <p className="money mt-1 text-[11px] text-mut">
            {summary.opexCount} catatan
            {summary.stockPurchase > 0
              ? ` · beli stok ${formatRupiah(summary.stockPurchase)}`
              : ""}
          </p>
        </section>
      </div>

      {/* Charts & Payment Methods */}
      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-12">
        <div className="min-[900px]:col-span-6">
          <SalesBarChart
            title={period === "today" ? "Penjualan hari ini" : "Penjualan 7 hari terakhir"}
            data={chartData}
            heightClass="h-36"
          />
        </div>

        <section className="panel p-4 min-[900px]:col-span-6" aria-label="Rekap metode bayar">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[15px] font-bold text-ink">Rekap metode bayar</h2>
            <span className="money text-[11.5px] text-mut">{transactions.length} struk</span>
          </div>

          <div className="mt-3 flex h-2.5 gap-1 overflow-hidden rounded-full bg-ice" aria-hidden="true">
            {methodRows.map(
              (m) =>
                m.amount > 0 && (
                  <span
                    key={m.label}
                    className={`rounded-full ${m.color}`}
                    style={{ width: `${Math.round((m.amount / methodTotal) * 100)}%` }}
                  />
                )
            )}
          </div>

          <div className="mt-4 divide-y divide-line">
            {methodRows.map((m) => {
              const pct = summary.revenue > 0 ? Math.round((m.amount / summary.revenue) * 100) : 0;
              return (
                <div key={m.label} className="flex items-center justify-between py-2.5 text-[13px]">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <span className={`size-2.5 rounded-full ${m.color}`} />
                    {m.label}
                  </span>
                  <span className="money font-bold text-ink">
                    {formatRupiah(m.amount)}{" "}
                    <span className="text-[11px] font-normal text-mut">({pct}%)</span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Top 10 Products + Biaya + Struk Terbaru */}
      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-12">
        {/* Struk Terbaru */}
        <section className="panel flex flex-col overflow-hidden min-[900px]:col-span-6" aria-label="Riwayat transaksi">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-[15px] font-bold text-ink">Struk terbaru</h2>
            <span className="money text-[11.5px] text-mut">{transactions.length} nota</span>
          </div>

          {transactions.length === 0 ? (
            <p className="p-6 text-center text-[12.5px] text-mut">
              Belum ada transaksi pada periode ini.
            </p>
          ) : (
            <div className="max-h-[360px] divide-y divide-line overflow-y-auto">
              {transactions.slice(0, 40).map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setDetailTx(tx)}
                  className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-ice/60"
                >
                  <span className="grid size-9 flex-none place-items-center rounded-xl bg-ice text-ink">
                    <ReceiptIcon size={17} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">
                      {tx.buyer_name?.trim() || BUYER_LABEL[tx.buyer_type] || "Toko"} ·{" "}
                      {tx.items.length} item
                    </span>
                    <span className="block text-[11px] text-mut">
                      {formatDateTime(tx.created_at)} ·{" "}
                      {tx.payment_status === "pending"
                        ? "Hutang"
                        : PAY_LABEL[tx.payment_method] ?? "Tunai"}
                    </span>
                  </span>
                  <span className="block text-right">
                    <span className="money block text-[13px] font-bold text-ink">
                      {formatRupiah(tx.total_amount)}
                    </span>
                    {tx.payment_status === "pending" && (
                      <span className="text-[10.5px] font-bold text-amber">
                        {getPaidAmount(tx) > 0
                          ? `Sisa ${formatRupiah(getRemainingDebt(tx))}`
                          : "Belum lunas"}
                      </span>
                    )}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Biaya Operasional */}
        <section className="panel flex flex-col overflow-hidden min-[900px]:col-span-6" aria-label="Biaya operasional">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-[15px] font-bold text-ink">Catatan biaya</h2>
            <button
              type="button"
              className="min-h-[38px] text-[12px] font-bold text-ink hover:underline"
              onClick={() => setExpenseModalOpen(true)}
            >
              + Tambah
            </button>
          </div>

          {expenses.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[13px] font-semibold text-ink">Belum ada biaya tercatat</p>
              <p className="mt-1 text-[12px] text-mut">
                Catat biaya listrik, kemasan, transport, atau pembelian stok.
              </p>
            </div>
          ) : (
            <div className="max-h-[360px] divide-y divide-line overflow-y-auto">
              {expenses.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink">{exp.name}</p>
                    <p className="text-[11px] text-mut">
                      {exp.category} · {formatDateTime(exp.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    <span className="money text-[13px] font-bold text-ink">
                      {formatRupiah(exp.amount)}
                    </span>
                    <button
                      type="button"
                      className="icon-btn soft !size-9 !min-w-9 !text-danger"
                      onClick={() => handleDeleteExpense(exp)}
                      aria-label={`Hapus biaya ${exp.name}`}
                    >
                      <TrashIcon size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Top 10 Produk */}
        <section className="panel overflow-hidden min-[900px]:col-span-12" aria-label="Top 10 produk terlaris">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-[15px] font-bold text-ink">
              Top 10 produk terlaris
            </h2>
            <span className="text-[11.5px] text-mut">Urut jumlah terjual</span>
          </div>

          {summary.topProducts.length === 0 ? (
            <p className="p-6 text-center text-[12.5px] text-mut">
              Belum ada data produk terjual.
            </p>
          ) : (
            <div className="grid grid-cols-1 divide-y divide-line min-[900px]:grid-cols-2 min-[900px]:divide-y-0">
              {summary.topProducts.map((p, idx) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 text-[13px]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="money grid size-6 flex-none place-items-center rounded-lg bg-ice text-[11px] font-bold text-mut">
                      {idx + 1}
                    </span>
                    <span className="truncate font-semibold text-ink">{p.name}</span>
                  </div>
                  <div className="flex flex-none items-center gap-3">
                    <span className="money rounded-full bg-ice px-2.5 py-0.5 text-[11px] font-bold text-ink">
                      {p.qty} pcs
                    </span>
                    <span className="money font-bold text-ink">
                      {formatRupiah(p.revenue)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modal Detail Struk */}
      {detailTx && (
        <ReceiptDetailModal
          tx={detailTx}
          onClose={() => setDetailTx(null)}
          large
          footer={
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="chip !border-danger/30 !text-danger"
                  onClick={() => setDeleteTx(detailTx)}
                >
                  <TrashIcon size={15} /> Hapus
                </button>
                <button
                  type="button"
                  className="chip"
                  onClick={() => setEditTx(detailTx)}
                >
                  <EditIcon size={15} /> Edit
                </button>
              </div>
              <div className="flex items-center gap-2">
                {detailTx.payment_status === "pending" && (
                  <button
                    type="button"
                    className="btn-ink !min-h-[44px] px-3.5 !text-[12.5px]"
                    onClick={() => setLunasTx(detailTx)}
                  >
                    Tandai Lunas
                  </button>
                )}
                <button
                  type="button"
                  className="chip"
                  onClick={() => printViaRawBT(detailTx)}
                >
                  <PrinterIcon size={16} /> Cetak
                </button>
              </div>
            </div>
          }
        />
      )}

      {/* Modal Edit Transaksi */}
      {editTx && (
        <EditTxModal
          tx={editTx}
          processing={processing}
          onSave={handleSaveEditTx}
          onClose={() => setEditTx(null)}
        />
      )}

      {/* Modal Delete Transaksi */}
      {deleteTx && (
        <Modal
          title="Hapus Transaksi"
          subtitle="Stok produk pada nota ini akan dikembalikan otomatis"
          onClose={() => setDeleteTx(null)}
          footer={
            <>
              <button
                type="button"
                className="chip"
                onClick={() => setDeleteTx(null)}
                disabled={processing}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-ink !min-h-[44px] !bg-danger"
                onClick={handleDeleteTx}
                disabled={processing}
              >
                {processing ? "Menghapus..." : "Hapus & kembalikan stok"}
              </button>
            </>
          }
        >
          <p className="text-[13.5px] text-ink">
            Yakin menghapus transaksi senilai{" "}
            <b className="money">{formatRupiah(deleteTx.total_amount)}</b>?
          </p>
        </Modal>
      )}

      {/* Modal Tandai Lunas / Cicilan from Report */}
      {lunasTx && (
        <LunasModal
          subtitle={lunasTx.buyer_name || "Pelanggan"}
          totalAmount={getRemainingDebt(lunasTx)}
          allowPartial
          processing={processing}
          onConfirm={handleConfirmLunas}
          onClose={() => setLunasTx(null)}
        />
      )}

      {/* Modal Tutup Kasir Harian */}
      {closingModalOpen && (
        <DailyClosingModal
          onSaved={(msg) => showToast(msg)}
          onClose={() => setClosingModalOpen(false)}
        />
      )}

      {/* Modal Catat Biaya */}
      {expenseModalOpen && (
        <AddExpenseModal
          onAdded={(exp) => {
            setExpenses((prev) => [exp, ...prev]);
            setExpenseModalOpen(false);
            showToast(`${exp.name} dicatat`);
            router.refresh();
          }}
          onClose={() => setExpenseModalOpen(false)}
        />
      )}
    </div>
  );
}

function AddExpenseModal({
  onAdded,
  onClose,
}: {
  onAdded: (exp: Expense) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Operasional");
  const [amountInput, setAmountInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const numericAmount = parseInt(amountInput.replace(/\D/g, ""), 10) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || numericAmount <= 0) {
      setErr("Keterangan dan nominal biaya wajib diisi");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          amount: numericAmount,
          category,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setErr(data.error || "Gagal menyimpan biaya");
        return;
      }
      onAdded(data.data);
    } catch {
      setErr("Gagal menghubungi server");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Catat Biaya Operasional"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="chip" onClick={onClose} disabled={saving}>
            Batal
          </button>
          <button
            type="submit"
            form="expense-form"
            className="btn-lime !min-h-[44px]"
            disabled={saving}
          >
            {saving ? "Menyimpan..." : "Simpan biaya"}
          </button>
        </>
      }
    >
      <form id="expense-form" onSubmit={submit} className="space-y-3.5">
        {err && (
          <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
            {err}
          </div>
        )}

        <div>
          <label htmlFor="exp-name" className="block text-[12px] font-semibold text-mut">
            Keterangan *
          </label>
          <input
            id="exp-name"
            type="text"
            required
            className="field-input mt-1"
            placeholder="Contoh: Listrik freezer bulan ini"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>

        <div>
          <label htmlFor="exp-cat" className="block text-[12px] font-semibold text-mut">
            Kategori
          </label>
          <select
            id="exp-cat"
            className="field-input mt-1"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="exp-amt" className="block text-[12px] font-semibold text-mut">
            Nominal (Rp) *
          </label>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-mut">
              Rp
            </span>
            <input
              id="exp-amt"
              type="text"
              inputMode="numeric"
              className="field-input money pl-9 text-right font-bold"
              placeholder="0"
              value={amountInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, "");
                setAmountInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "");
              }}
            />
          </div>
        </div>
      </form>
    </Modal>
  );
}

function EditTxModal({
  tx,
  processing,
  onSave,
  onClose,
}: {
  tx: Transaction;
  processing: boolean;
  onSave: (payload: {
    payment_method: PaymentMethod;
    payment_status: PaymentStatus;
    buyer_type: BuyerType;
    buyer_name: string;
    cash_received: number | null;
  }) => void;
  onClose: () => void;
}) {
  const [buyerType, setBuyerType] = useState<BuyerType>(tx.buyer_type);
  const [buyerName, setBuyerName] = useState(tx.buyer_name || "");
  const [payMethod, setPayMethod] = useState<PaymentMethod>(tx.payment_method);
  const [payStatus, setPayStatus] = useState<PaymentStatus>(tx.payment_status);

  return (
    <Modal
      title="Edit Transaksi"
      subtitle={formatDateTime(tx.created_at)}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="chip" onClick={onClose} disabled={processing}>
            Batal
          </button>
          <button
            type="button"
            className="btn-lime !min-h-[44px]"
            disabled={processing}
            onClick={() =>
              onSave({
                payment_method: payMethod,
                payment_status: payStatus,
                buyer_type: buyerType,
                buyer_name: buyerName,
                cash_received: payMethod === "tunai" ? tx.cash_received : null,
              })
            }
          >
            {processing ? "Menyimpan..." : "Simpan perubahan"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="text-[12px] font-semibold text-mut">Tipe pembeli</p>
          <div className="seg-buyer mt-1.5">
            {BUYER_TYPES.map((b) => (
              <button
                key={b.value}
                type="button"
                className={buyerType === b.value ? "active" : ""}
                onClick={() => setBuyerType(b.value)}
              >
                {b.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {(buyerType !== "walk_in" || payStatus === "pending") && (
          <div>
            <label htmlFor="edit-buyer-name" className="block text-[12px] font-semibold text-mut">
              Nama pembeli
            </label>
            <input
              id="edit-buyer-name"
              type="text"
              className="field-input mt-1"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
            />
          </div>
        )}

        <div>
          <p className="text-[12px] font-semibold text-mut">Status pembayaran</p>
          <div className="seg-buyer mt-1.5 !grid-cols-2">
            <button
              type="button"
              className={payStatus === "paid" ? "active" : ""}
              onClick={() => setPayStatus("paid")}
            >
              Lunas
            </button>
            <button
              type="button"
              className={payStatus === "pending" ? "active" : ""}
              onClick={() => setPayStatus("pending")}
            >
              Hutang
            </button>
          </div>
        </div>

        {payStatus === "paid" && (
          <div>
            <p className="text-[12px] font-semibold text-mut">Metode bayar</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  className={`pay-method justify-center ${
                    payMethod === m.value ? "active" : ""
                  }`}
                  onClick={() => setPayMethod(m.value)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function DailyClosingModal({
  onSaved,
  onClose,
}: {
  onSaved: (message: string) => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(todayISO);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState({ cash_sales: 0, debt_cash: 0, cash_expenses: 0 });
  const [recent, setRecent] = useState<DailyClosing[]>([]);
  const [openingInput, setOpeningInput] = useState("0");
  const [actualInput, setActualInput] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`/api/daily-closing?date=${encodeURIComponent(date)}`);
        const data = await res.json();
        if (!active) return;
        if (!data.success) {
          setError(data.error || "Gagal memuat data tutup kasir");
          return;
        }
        setSummary(data.data.summary);
        setRecent(data.data.recent || []);
        const existing: DailyClosing | null = data.data.existing;
        if (existing) {
          setOpeningInput(existing.opening_cash.toLocaleString("id-ID"));
          setActualInput(existing.actual_cash.toLocaleString("id-ID"));
          setNote(existing.note || "");
        } else {
          setOpeningInput("0");
          setActualInput("");
          setNote("");
        }
      } catch {
        if (active) setError("Gagal menghubungi server");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [date]);

  const openingCash = parseInt(openingInput.replace(/\D/g, ""), 10) || 0;
  const actualCash = parseInt(actualInput.replace(/\D/g, ""), 10) || 0;
  const expectedCash =
    openingCash + summary.cash_sales + summary.debt_cash - summary.cash_expenses;
  const difference = actualCash - expectedCash;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actualInput.trim()) {
      setError("Masukkan jumlah uang fisik di laci");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/daily-closing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          opening_cash: openingCash,
          actual_cash: actualCash,
          note: note.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setError(data.error || "Gagal menyimpan tutup kasir");
        return;
      }
      const saved: DailyClosing = data.data;
      setRecent((prev) => [saved, ...prev.filter((r) => r.date !== saved.date)].slice(0, 7));
      onSaved(`Tutup kasir ${date} disimpan`);
    } catch {
      setError("Gagal menghubungi server");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Tutup Kasir Harian"
      subtitle="Cocokkan uang tunai fisik di laci dengan catatan sistem"
      large
      onClose={onClose}
      footer={
        <>
          <button type="button" className="chip" onClick={onClose} disabled={saving}>
            Tutup
          </button>
          <button
            type="submit"
            form="daily-closing-form"
            className="btn-lime !min-h-[44px]"
            disabled={saving || loading}
          >
            {saving ? "Menyimpan..." : "Simpan tutup kasir"}
          </button>
        </>
      }
    >
      <form id="daily-closing-form" onSubmit={handleSave} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
          <div>
            <label htmlFor="closing-date" className="block text-[12px] font-semibold text-mut">
              Tanggal tutup kasir
            </label>
            <input
              id="closing-date"
              type="date"
              className="field-input mt-1"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="closing-opening" className="block text-[12px] font-semibold text-mut">
              Modal awal laci (opsional)
            </label>
            <div className="relative mt-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-mut">
                Rp
              </span>
              <input
                id="closing-opening"
                type="text"
                inputMode="numeric"
                className="field-input money pl-9 text-right font-bold"
                value={openingInput}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, "");
                  setOpeningInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "0");
                }}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-2xl bg-[#F5F9FA] p-4 text-[12.5px]">
          <div className="flex justify-between">
            <span className="text-mut">Penjualan tunai langsung</span>
            <span className="money font-bold text-ink">{formatRupiah(summary.cash_sales)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-mut">Pelunasan / cicilan hutang tunai</span>
            <span className="money font-bold text-ink">{formatRupiah(summary.debt_cash)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-mut">Biaya operasional</span>
            <span className="money font-bold text-danger">
              - {formatRupiah(summary.cash_expenses)}
            </span>
          </div>
          <div className="flex justify-between border-t border-line pt-2 font-display text-[15px] font-extrabold text-ink">
            <span>Uang tunai seharusnya</span>
            <span className="money">{formatRupiah(expectedCash)}</span>
          </div>
        </div>

        <div>
          <label htmlFor="closing-actual" className="block text-[12px] font-semibold text-mut">
            Uang fisik di laci *
          </label>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-mut">
              Rp
            </span>
            <input
              id="closing-actual"
              type="text"
              inputMode="numeric"
              className="field-input money pl-9 text-right text-[16px] font-bold"
              placeholder="Hitung uang tunai di laci..."
              value={actualInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, "");
                setActualInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "");
              }}
            />
          </div>
        </div>

        {actualInput.trim() !== "" && (
          <div
            className={`flex items-center justify-between rounded-2xl px-4 py-3 text-[13px] font-bold ${
              difference === 0
                ? "bg-[#EAF6EC] text-[#2F7A45]"
                : difference > 0
                ? "bg-[#E9F2F4] text-blue"
                : "bg-[#FBE7E5] text-danger"
            }`}
          >
            <span>
              {difference === 0
                ? "Uang laci pas"
                : difference > 0
                ? "Selisih lebih"
                : "Selisih kurang"}
            </span>
            <span className="money">
              {difference === 0 ? formatRupiah(0) : formatRupiah(Math.abs(difference))}
            </span>
          </div>
        )}

        <div>
          <label htmlFor="closing-note" className="block text-[12px] font-semibold text-mut">
            Catatan (opsional)
          </label>
          <input
            id="closing-note"
            type="text"
            className="field-input mt-1"
            placeholder="Contoh: Selisih kembalian / uang receh"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {recent.length > 0 && (
          <div className="space-y-1.5 border-t border-line pt-3">
            <p className="text-[12px] font-bold text-ink">Riwayat tutup kasir terakhir</p>
            <div className="max-h-[160px] divide-y divide-line overflow-y-auto rounded-2xl border border-line text-[12px]">
              {recent.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2">
                  <div>
                    <p className="font-semibold text-ink">{formatDateShort(r.date)}</p>
                    <p className="money text-[11px] text-mut">
                      Sistem {formatRupiah(r.expected_cash)} · Fisik {formatRupiah(r.actual_cash)}
                    </p>
                  </div>
                  <span
                    className={`money font-bold ${
                      r.difference === 0
                        ? "text-[#2F7A45]"
                        : r.difference > 0
                        ? "text-blue"
                        : "text-danger"
                    }`}
                  >
                    {r.difference === 0
                      ? "Pas"
                      : r.difference > 0
                      ? `+${formatRupiah(r.difference)}`
                      : `-${formatRupiah(Math.abs(r.difference))}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
