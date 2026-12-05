// app/dashboard/DashboardClient.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Product, Transaction } from "@/types";
import { OWNER_NAME } from "@/lib/constants";
import { formatRupiah } from "@/utils/currency";
import { formatDate, formatDateShort, formatDateTime, isExpired } from "@/utils/date";
import Modal from "@/components/ui/Modal";
import ReceiptDetailModal from "@/components/ui/ReceiptDetailModal";
import Toast from "@/components/ui/Toast";
import SalesBarChart, { SalesBarPoint } from "@/components/ui/SalesBarChart";
import {
  ArrowRightIcon,
  BellIcon,
  DebtIcon,
  LockIcon,
  PlusIcon,
  ReceiptIcon,
  WarningIcon,
} from "@/components/ui/Icons";

interface DashboardStats {
  today_sales: number;
  yesterday_sales: number;
  today_profit: number;
  today_tx_count: number;
  pay_breakdown: {
    tunai: number;
    qris: number;
    transfer: number;
    hutang: number;
  };
  active_debt_total: number;
  active_debt_count: number;
  active_debt_customers: number;
  overdue_debt_count: number;
  urgent_debt_sample: {
    id: string;
    total_amount: number;
    buyer_name: string | null;
    created_at: string;
    due_date: string | null;
  } | null;
}

interface DashboardClientProps {
  stats: DashboardStats;
  lowStockProducts: Product[];
  expiringProducts: Product[];
  recentTransactions: Transaction[];
  salesTrend14: SalesBarPoint[];
}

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

export default function DashboardClient({
  stats,
  lowStockProducts: initialLowStock,
  expiringProducts,
  recentTransactions,
  salesTrend14,
}: DashboardClientProps) {
  const router = useRouter();
  const [lowStock, setLowStock] = useState<Product[]>(initialLowStock);
  const [notifOpen, setNotifOpen] = useState(false);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState("10");
  const [savingRestock, setSavingRestock] = useState(false);
  const [restockErr, setRestockErr] = useState("");
  const [toast, setToast] = useState<{ msg: string; variant?: "lime" | "error" } | null>(null);

  const showToast = (msg: string, variant: "lime" | "error" = "lime") => {
    setToast({ msg, variant });
    setTimeout(() => setToast(null), 3000);
  };

  const handleLock = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const todayFormatted = formatDate(new Date());
  const profitMargin =
    stats.today_sales > 0 ? Math.round((stats.today_profit / stats.today_sales) * 1000) / 10 : 0;

  const deltaPct =
    stats.yesterday_sales > 0
      ? Math.round(((stats.today_sales - stats.yesterday_sales) / stats.yesterday_sales) * 1000) / 10
      : null;

  const avgTicket =
    stats.today_tx_count > 0 ? Math.round(stats.today_sales / stats.today_tx_count) : 0;

  // Payment bar percentages
  const bd = stats.pay_breakdown;
  const bdTotal = Math.max(1, bd.tunai + bd.qris + bd.transfer + bd.hutang);
  const pctTunai = Math.round((bd.tunai / bdTotal) * 100);
  const pctQris = Math.round((bd.qris / bdTotal) * 100);
  const pctTransfer = Math.round((bd.transfer / bdTotal) * 100);
  const pctHutang = Math.max(0, 100 - pctTunai - pctQris - pctTransfer);

  // Urgent action items
  const urgentAlerts = [
    ...lowStock.slice(0, 3).map((p) => ({
      id: `stk-${p.id}`,
      kind: "product" as const,
      title: p.stock === 0 ? `${p.name} habis` : `${p.name} sisa ${p.stock}`,
      meta: `Batas minimal ${p.min_stock}`,
      href: "/products",
    })),
    ...expiringProducts.slice(0, 2).map((p) => ({
      id: `exp-${p.id}`,
      kind: "product" as const,
      title: isExpired(p.expired_date) ? `${p.name} kedaluwarsa` : `${p.name} mendekati exp`,
      meta: p.expired_date ? `Exp ${formatDateShort(p.expired_date)}` : "Periksa freezer",
      href: "/products",
    })),
    ...(stats.active_debt_count > 0
      ? [
          {
            id: "debt-summary",
            kind: "debt" as const,
            title:
              stats.overdue_debt_count > 0
                ? `${stats.overdue_debt_count} hutang jatuh tempo`
                : `${stats.active_debt_count} nota hutang aktif`,
            meta: `${formatRupiah(stats.active_debt_total)} · ${stats.active_debt_customers} pelanggan`,
            href: "/hutang",
          },
        ]
      : []),
  ];

  const totalAlertsCount = lowStock.length + expiringProducts.length + stats.overdue_debt_count;

  const submitQuickRestock = async () => {
    if (!restockTarget) return;
    const qty = parseInt(restockQty, 10) || 0;
    if (qty <= 0) {
      setRestockErr("Jumlah harus lebih dari 0");
      return;
    }

    setSavingRestock(true);
    setRestockErr("");
    try {
      const res = await fetch(`/api/products/${restockTarget.id}/restock`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qty, type: "increment" }),
      });
      const data = await res.json();
      if (!data.success) {
        setRestockErr(data.error || "Gagal menambah stok");
        return;
      }

      const nextStock: number = data.data.stock;
      setLowStock((prev) =>
        prev
          .map((p) => (p.id === restockTarget.id ? { ...p, stock: nextStock } : p))
          .filter((p) => p.stock <= p.min_stock)
      );
      showToast(`${restockTarget.name} +${qty} (stok: ${nextStock})`);
      setRestockTarget(null);
      router.refresh();
    } catch {
      setRestockErr("Gagal menghubungi server");
    } finally {
      setSavingRestock(false);
    }
  };

  return (
    <div className="space-y-4 p-4 min-[900px]:p-6">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} />

      {/* Header */}
      <header className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-[11.5px] font-medium text-mut">{todayFormatted}</p>
          <h1 className="mt-1 font-display text-[27px] font-bold leading-none text-ink min-[900px]:text-[30px]">
            Halo, {OWNER_NAME}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-3 text-[11.5px] font-semibold text-mut min-[900px]:inline-flex">
            <span className="size-2 rounded-full bg-lime" /> Toko buka
          </span>

          <button
            type="button"
            className="icon-btn soft relative"
            onClick={() => setNotifOpen((v) => !v)}
            aria-expanded={notifOpen}
            aria-label="Notifikasi peringatan toko"
          >
            <BellIcon size={20} />
            {totalAlertsCount > 0 && (
              <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-coral ring-2 ring-white" />
            )}
          </button>

          <button
            type="button"
            className="icon-btn soft min-[900px]:hidden"
            onClick={handleLock}
            aria-label="Kunci sesi"
          >
            <LockIcon size={19} />
          </button>
        </div>

        {notifOpen && (
          <div
            className="panel absolute right-0 top-14 z-30 w-80 max-w-[calc(100vw-2rem)] p-4 shadow-xl"
            role="region"
            aria-label="Ringkasan peringatan"
          >
            <div className="flex items-center justify-between">
              <p className="font-display text-[14px] font-bold text-ink">Peringatan toko</p>
              <button
                type="button"
                className="min-h-[36px] px-2 text-[11.5px] font-semibold text-mut hover:text-ink"
                onClick={() => setNotifOpen(false)}
              >
                Tutup
              </button>
            </div>
            {urgentAlerts.length === 0 ? (
              <p className="mt-3 text-[12.5px] text-mut">
                Semua stok aman dan tidak ada hutang jatuh tempo.
              </p>
            ) : (
              <div className="mt-2 divide-y divide-line">
                {urgentAlerts.slice(0, 5).map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    onClick={() => setNotifOpen(false)}
                    className="block py-2.5 hover:opacity-80"
                  >
                    <p className="text-[12.5px] font-semibold text-ink">{item.title}</p>
                    <p className="text-[11px] text-mut">{item.meta}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Top Grid: Hero + Laba & Piutang (Tablet) */}
      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-3">
        <section
          className="relative overflow-hidden rounded-[26px] bg-ink p-5 text-ice min-[900px]:col-span-2"
          aria-label="Ringkasan penjualan hari ini"
        >
          <div className="pointer-events-none absolute -right-12 -top-16 size-44 rounded-full bg-lime/20 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-12 size-40 rounded-full bg-frost/10 blur-2xl" />

          <div className="relative flex items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-ice/70 min-[900px]:hidden">
                <span className="size-2 rounded-full bg-lime" /> Toko buka
              </span>
              <p className="mt-3 text-[11px] font-medium text-ice/70 min-[900px]:mt-0">
                Masuk hari ini
              </p>
              <p className="money mt-1 font-display text-[36px] font-extrabold leading-none text-white min-[900px]:text-[40px]">
                {formatRupiah(stats.today_sales)}
              </p>
              <p className="mt-2 text-[12px] text-ice/75">
                {deltaPct !== null && (
                  <>
                    <span className={`font-bold ${deltaPct >= 0 ? "text-lime" : "text-coral"}`}>
                      {deltaPct >= 0 ? `+${deltaPct}%` : `${deltaPct}%`}
                    </span>{" "}
                    dari kemarin ·{" "}
                  </>
                )}
                {stats.today_tx_count} struk
              </p>
            </div>

            <div className="hidden text-right min-[900px]:block">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10.5px] text-ice/75">
                <span className="size-1.5 rounded-full bg-lime" /> Live hari ini
              </span>
              <p className="money mt-2 text-[11px] text-ice/70">
                Rata-rata {formatRupiah(avgTicket)}
              </p>
            </div>
          </div>

          <div className="relative mt-5 flex items-center justify-between text-[10.5px] text-ice/70">
            <span>Metode bayar</span>
            <span className="money">
              {stats.today_sales > 0
                ? `Tunai ${pctTunai}% · QRIS ${pctQris}% · Transfer ${pctTransfer}% · Hutang ${pctHutang}%`
                : "Tunai · QRIS · Transfer · Hutang"}
            </span>
          </div>
          <div className="relative mt-2 flex h-1.5 gap-[3px] overflow-hidden rounded-full bg-white/10" aria-hidden="true">
            {stats.today_sales > 0 && (
              <>
                {pctTunai > 0 && <span className="rounded-full bg-lime" style={{ width: `${pctTunai}%` }} />}
                {pctQris > 0 && <span className="rounded-full bg-frost" style={{ width: `${pctQris}%` }} />}
                {pctTransfer > 0 && <span className="rounded-full bg-coral" style={{ width: `${pctTransfer}%` }} />}
                {pctHutang > 0 && <span className="rounded-full bg-white/35" style={{ width: `${pctHutang}%` }} />}
              </>
            )}
          </div>

          <Link
            href="/transactions"
            className="btn-lime relative mt-5 w-full min-[900px]:w-auto min-[900px]:!min-h-[44px] min-[900px]:px-5"
          >
            Buka kasir
            <ArrowRightIcon size={17} />
          </Link>
        </section>

        {/* Tablet right stack: Laba hari ini + Piutang aktif */}
        <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-1">
          <section className="flex flex-col justify-between rounded-[22px] bg-lime p-4 text-ink" aria-label="Laba hari ini">
            <p className="text-[11px] font-semibold text-ink/75">Laba hari ini</p>
            <p className="money mt-1 font-display text-[19px] font-extrabold leading-tight text-ink whitespace-nowrap min-[900px]:text-[24px]">
              {formatRupiah(stats.today_profit)}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-ink/75">
              {profitMargin}% dari omzet
            </p>
          </section>

          <section className="panel flex flex-col justify-between p-4" aria-label="Piutang aktif">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-mut">Piutang aktif</p>
              {stats.overdue_debt_count > 0 && (
                <span className="rounded-full bg-[#FDEFE4] px-2 py-0.5 text-[10px] font-bold text-amber">
                  {stats.overdue_debt_count} tempo
                </span>
              )}
            </div>
            <p className="money mt-1 font-display text-[19px] font-extrabold leading-tight text-ink whitespace-nowrap min-[900px]:text-[24px]">
              {formatRupiah(stats.active_debt_total)}
            </p>
            <Link
              href="/hutang"
              className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-mut hover:text-ink"
            >
              Lihat hutang ({stats.active_debt_count})
            </Link>
          </section>
        </div>
      </div>

      {/* Phone quick chips */}
      <div className="flex gap-2 min-[900px]:hidden">
        <Link href="/products" className="chip flex-1 justify-between !text-ink">
          <span className="flex items-center gap-2">
            <WarningIcon size={16} className="text-amber" />
            Stok kritis
          </span>
          <span className="money rounded-full bg-[#FDEFE4] px-2 py-0.5 text-[11px] font-bold text-amber">
            {lowStock.length}
          </span>
        </Link>
        <Link href="/hutang" className="chip flex-1 justify-between !text-ink">
          <span className="flex items-center gap-2">
            <DebtIcon size={16} className="text-mut" />
            Hutang
          </span>
          <span className="money rounded-full bg-ink/5 px-2 py-0.5 text-[11px] font-bold text-ink">
            {stats.active_debt_count}
          </span>
        </Link>
      </div>

      {/* Middle Grid: Chart 14 Hari + Antrian Restock */}
      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-3">
        <div className="min-[900px]:col-span-2">
          <SalesBarChart title="Penjualan 14 hari" data={salesTrend14} heightClass="h-40" />
        </div>

        <section className="panel flex flex-col p-4" aria-label="Antrian restock">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[15px] font-bold text-ink">Restock</h2>
            <span className="money rounded-full bg-[#FDEFE4] px-2.5 py-0.5 text-[11px] font-bold text-amber">
              {lowStock.length}
            </span>
          </div>

          {lowStock.length === 0 ? (
            <p className="my-6 text-center text-[12.5px] text-mut">
              Semua stok produk di atas batas minimal.
            </p>
          ) : (
            <div className="mt-2 flex-1 divide-y divide-line">
              {lowStock.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-ink">{p.name}</p>
                    <p className="money text-[11px] text-mut">
                      {p.stock === 0 ? (
                        <span className="font-bold text-danger">Habis</span>
                      ) : (
                        <span className="font-bold text-amber">Sisa {p.stock}</span>
                      )}{" "}
                      · min {p.min_stock}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-lime !min-h-[38px] !rounded-xl px-3 !text-[12px]"
                    onClick={() => {
                      setRestockTarget(p);
                      setRestockQty("10");
                      setRestockErr("");
                    }}
                  >
                    <PlusIcon size={14} /> Stok
                  </button>
                </div>
              ))}
            </div>
          )}

          <Link
            href="/products"
            className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-ice text-[12px] font-bold text-ink hover:bg-line/50"
          >
            Kelola stok
          </Link>
        </section>
      </div>

      {/* Bottom Grid: Perlu Tindakan + Struk Terakhir */}
      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
        <section className="panel overflow-hidden" aria-label="Perlu tindakan">
          <div className="flex items-center justify-between px-4 pb-1 pt-4">
            <h2 className="font-display text-[15px] font-bold text-ink">Perlu tindakan</h2>
            <span className="rounded-full bg-[#FDEFE4] px-2.5 py-1 text-[11px] font-bold text-amber">
              {urgentAlerts.length} item
            </span>
          </div>

          {urgentAlerts.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-mut">
              Tidak ada hal mendesak saat ini.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {urgentAlerts.slice(0, 5).map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="flex min-h-[60px] items-center gap-3 px-4 hover:bg-ice/60"
                >
                  <span
                    className={`grid size-9 flex-none place-items-center rounded-xl ${
                      item.kind === "debt"
                        ? "bg-[#E9F2F4] text-blue"
                        : "bg-[#FDEFE4] text-amber"
                    }`}
                  >
                    {item.kind === "debt" ? <DebtIcon size={17} /> : <WarningIcon size={17} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">
                      {item.title}
                    </span>
                    <span className="block text-[11px] text-mut">{item.meta}</span>
                  </span>
                  <ArrowRightIcon size={15} className="flex-none text-mut" />
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="panel overflow-hidden" aria-label="Struk terakhir">
          <div className="flex items-center justify-between px-4 pb-1 pt-4">
            <h2 className="font-display text-[15px] font-bold text-ink">Struk terakhir</h2>
            <Link href="/reports" className="flex min-h-[44px] items-center text-[12px] font-semibold text-mut hover:text-ink">
              Semua nota
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12.5px] text-mut">
              Belum ada transaksi tercatat.
            </p>
          ) : (
            <div className="divide-y divide-line">
              {recentTransactions.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  onClick={() => setDetailTx(tx)}
                  className="flex min-h-[60px] w-full items-center gap-3 px-4 text-left hover:bg-ice/60"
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
                  <span className="money flex-none text-[13px] font-bold text-ink">
                    {formatRupiah(tx.total_amount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Modal Detail Struk */}
      {detailTx && (
        <ReceiptDetailModal tx={detailTx} onClose={() => setDetailTx(null)} />
      )}

      {/* Modal Quick Restock from Beranda */}
      {restockTarget && (
        <Modal
          title="Restock Cepat"
          subtitle={restockTarget.name}
          onClose={() => setRestockTarget(null)}
          footer={
            <>
              <button
                type="button"
                className="chip"
                onClick={() => setRestockTarget(null)}
                disabled={savingRestock}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-lime !min-h-[44px]"
                onClick={submitQuickRestock}
                disabled={savingRestock}
              >
                {savingRestock ? "Menyimpan..." : "Simpan stok"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-ice px-3.5 py-2.5 text-[13px]">
              <span className="text-mut">Stok saat ini</span>
              <span className="money font-bold text-ink">{restockTarget.stock}</span>
            </div>

            {restockErr && (
              <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
                {restockErr}
              </div>
            )}

            <div>
              <p className="text-[12px] font-semibold text-mut">Tambah jumlah</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[1, 5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`preset-chip ${restockQty === String(n) ? "active" : ""}`}
                    onClick={() => setRestockQty(String(n))}
                  >
                    +{n}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                inputMode="numeric"
                className="field-input money mt-2 font-bold"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl bg-[#EAF6EC] px-3.5 py-2.5 text-[13px] font-semibold text-[#2F7A45]">
              <span>Stok setelah simpan</span>
              <span className="money font-bold">
                {restockTarget.stock + (parseInt(restockQty, 10) || 0)}
              </span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
