// app/hutang/HutangClient.tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PaymentMethod, Transaction } from "@/types";
import { formatRupiah } from "@/utils/currency";
import { formatDateShort } from "@/utils/date";
import { defaultDueDate, isOverdueDebt } from "@/lib/sku";
import { getPaidAmount, getRemainingDebt } from "@/lib/debt";
import LunasModal from "@/components/ui/LunasModal";
import Toast from "@/components/ui/Toast";
import { ClockIcon, CopyIcon } from "@/components/ui/Icons";

interface HutangClientProps {
  initialPending: Transaction[];
  initialSettled: Transaction[];
}

type DebtFilter = "aktif" | "tempo" | "lunas";

interface CustomerGroup {
  key: string;
  name: string;
  notes: Transaction[];
  total: number;
  hasOverdue: boolean;
}

interface SettleTarget {
  customerName: string;
  txs: Transaction[];
  totalAmount: number;
}

function groupByCustomer(list: Transaction[], useRemaining = true): CustomerGroup[] {
  const map = new Map<string, CustomerGroup>();
  for (const tx of list) {
    const displayName = tx.buyer_name?.trim() || "Tanpa Nama";
    const key = displayName.toLowerCase();
    const existing = map.get(key);
    const overdue = isOverdueDebt(tx);
    const noteAmount = useRemaining ? getRemainingDebt(tx) : tx.total_amount;
    if (existing) {
      existing.notes.push(tx);
      existing.total += noteAmount;
      existing.hasOverdue = existing.hasOverdue || overdue;
    } else {
      map.set(key, {
        key,
        name: displayName,
        notes: [tx],
        total: noteAmount,
        hasOverdue: overdue,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
    return b.total - a.total;
  });
}

export default function HutangClient({
  initialPending,
  initialSettled,
}: HutangClientProps) {
  const router = useRouter();
  const [pending, setPending] = useState<Transaction[]>(initialPending);
  const [settled, setSettled] = useState<Transaction[]>(initialSettled);
  const [filter, setFilter] = useState<DebtFilter>("aktif");
  const [settleTarget, setSettleTarget] = useState<SettleTarget | null>(null);
  const [processing, setProcessing] = useState(false);
  const [modalError, setModalError] = useState("");
  const [toast, setToast] = useState<{ msg: string; variant?: "lime" | "error" } | null>(null);

  const showToast = (msg: string, variant: "lime" | "error" = "lime") => {
    setToast({ msg, variant });
    setTimeout(() => setToast(null), 3000);
  };

  const activeTotal = useMemo(
    () => pending.reduce((s, t) => s + getRemainingDebt(t), 0),
    [pending]
  );

  const overdueTxs = useMemo(
    () => pending.filter((t) => isOverdueDebt(t)),
    [pending]
  );

  const settledTotal = useMemo(
    () => settled.reduce((s, t) => s + t.total_amount, 0),
    [settled]
  );

  const activeCustomerCount = useMemo(() => {
    const set = new Set(
      pending.map((t) => (t.buyer_name?.trim() || "Tanpa Nama").toLowerCase())
    );
    return set.size;
  }, [pending]);

  const activeGroups = useMemo(() => groupByCustomer(pending, true), [pending]);

  const groups = useMemo<CustomerGroup[]>(() => {
    if (filter === "aktif") return activeGroups;
    if (filter === "tempo") return groupByCustomer(overdueTxs, true);
    return groupByCustomer(settled, false);
  }, [filter, activeGroups, overdueTxs, settled]);

  const urgentGroup = activeGroups[0] ?? null;

  const copyReminder = async (group: CustomerGroup) => {
    const lines = group.notes.map((n) => {
      const due = n.due_date ? new Date(n.due_date) : defaultDueDate(new Date(n.created_at));
      return `- ${formatDateShort(n.created_at)} (${formatRupiah(getRemainingDebt(n))}, tempo ${formatDateShort(due)})`;
    });
    const text = [
      `Halo ${group.name}, pengingat tagihan KHK Frozen Food sebesar ${formatRupiah(group.total)} untuk ${group.notes.length} nota:`,
      ...lines,
      "Terima kasih.",
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      showToast(`Teks tagihan ${group.name} disalin`);
    } catch {
      showToast("Gagal menyalin ke clipboard", "error");
    }
  };

  const handleConfirmSettle = async (
    method: PaymentMethod,
    cashReceived?: number,
    payAmount?: number
  ) => {
    if (!settleTarget) return;
    setProcessing(true);
    setModalError("");

    try {
      const isBatch = settleTarget.txs.length > 1;
      const res = isBatch
        ? await fetch("/api/transactions/settle-batch", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ids: settleTarget.txs.map((t) => t.id),
              payment_method: method,
              cash_received: cashReceived,
            }),
          })
        : await fetch(`/api/transactions/${settleTarget.txs[0].id}`, {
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
        setModalError(data.error || "Gagal mencatat pelunasan");
        return;
      }

      if (isBatch) {
        const settledRows: Transaction[] = Array.isArray(data.data)
          ? data.data
          : [data.data];
        const settledIds = new Set(settledRows.map((r) => r.id));

        setPending((prev) => prev.filter((t) => !settledIds.has(t.id)));
        setSettled((prev) => [...settledRows, ...prev]);
        showToast(
          `${settleTarget.customerName} lunas (${formatRupiah(settleTarget.totalAmount)})`
        );
      } else {
        const updatedTx: Transaction = data.data;
        if (updatedTx.payment_status === "paid") {
          setPending((prev) => prev.filter((t) => t.id !== updatedTx.id));
          setSettled((prev) => [updatedTx, ...prev]);
          showToast(
            `${settleTarget.customerName} lunas (${formatRupiah(settleTarget.totalAmount)})`
          );
        } else {
          setPending((prev) =>
            prev.map((t) => (t.id === updatedTx.id ? updatedTx : t))
          );
          showToast(
            `Cicilan ${settleTarget.customerName} dicatat (sisa ${formatRupiah(
              getRemainingDebt(updatedTx)
            )})`
          );
        }
      }
      setSettleTarget(null);
      router.refresh();
    } catch {
      setModalError("Gagal menghubungi server");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 p-4 min-[900px]:h-full min-[900px]:overflow-hidden min-[900px]:p-6">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} />

      {/* Header + Filter */}
      <header className="flex flex-none flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[27px] font-bold leading-none text-ink min-[900px]:text-[30px]">
            Hutang Pelanggan
          </h1>
          <p className="mt-1.5 text-[12px] text-mut">
            Catat pelunasan piutang dari pelanggan
          </p>
        </div>

        <div className="flex gap-2" role="group" aria-label="Filter status hutang">
          {(
            [
              { id: "aktif", label: `Aktif (${pending.length})` },
              { id: "tempo", label: `Jatuh tempo (${overdueTxs.length})` },
              { id: "lunas", label: `Lunas (${settled.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              className={`chip ${filter === tab.id ? "active" : ""}`}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Split (12 cols on Tablet/Desktop) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 min-[900px]:grid-cols-12">
        {/* Left: Hero Piutang Aktif + Guide */}
        <div className="space-y-3 min-[900px]:col-span-4">
          <section
            className="relative overflow-hidden rounded-[24px] bg-lime p-5 text-ink"
            aria-label="Ringkasan piutang aktif"
          >
            <p className="text-[11.5px] font-semibold text-ink/75">Piutang aktif</p>
            <p className="money mt-1 font-display text-[32px] font-extrabold leading-none text-ink">
              {formatRupiah(activeTotal)}
            </p>
            <p className="money mt-2 text-[12px] font-semibold text-ink/80">
              {activeCustomerCount} pelanggan · {pending.length} nota · {overdueTxs.length} jatuh tempo
            </p>

            {urgentGroup ? (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-ink/10 px-3 py-2 text-[11.5px] font-semibold text-ink">
                <ClockIcon size={15} className="flex-none" />
                <span className="truncate">
                  {urgentGroup.name} ·{" "}
                  <span className="money">{formatRupiah(urgentGroup.total)}</span>
                  {urgentGroup.notes.length > 1 ? ` (${urgentGroup.notes.length} nota)` : ""}
                </span>
              </div>
            ) : (
              <div className="mt-3 rounded-xl bg-ink/10 px-3 py-2 text-[11.5px] font-semibold text-ink">
                Tidak ada tagihan jatuh tempo
              </div>
            )}
          </section>

          <section className="panel hidden p-4 text-[12.5px] text-mut min-[900px]:block">
            <h2 className="font-display text-[14px] font-bold text-ink">Alur pelunasan</h2>
            <p className="mt-1.5 leading-relaxed">
              Pilih <b>Catat bayar</b> per nota atau <b>Lunasi semua</b> untuk pelanggan dengan banyak nota. Saldo piutang dan kas hari ini langsung ter-update.
            </p>
          </section>

          <div className="flex items-center justify-between rounded-2xl border border-line bg-white px-4 py-3 text-[12px]">
            <span className="text-mut">Lunas bulan ini</span>
            <span className="money font-bold text-ink">
              {formatRupiah(settledTotal)} · {settled.length} nota
            </span>
          </div>
        </div>

        {/* Right: Customer Cards */}
        <div className="min-h-0 space-y-3 min-[900px]:col-span-8 min-[900px]:overflow-y-auto min-[900px]:pr-1">
          {groups.length === 0 ? (
            <section className="panel p-8 text-center">
              <p className="font-display text-[15px] font-bold text-ink">
                Tidak ada catatan hutang
              </p>
              <p className="mt-1 text-[12.5px] text-mut">
                Semua tagihan di filter ini sudah beres.
              </p>
            </section>
          ) : (
            groups.map((group) => {
              const initial = group.name.charAt(0).toUpperCase();
              const isLunasView = filter === "lunas";

              return (
                <section key={group.key} className="panel overflow-hidden">
                  {/* Card Header */}
                  <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-10 flex-none place-items-center rounded-xl bg-[#E9F2F4] font-display text-[15px] font-bold text-blue">
                        {initial}
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-display text-[15px] font-bold text-ink">
                          {group.name}
                        </h2>
                        <p className="money text-[11.5px] text-mut">
                          {group.notes.length} nota · {formatRupiah(group.total)}
                        </p>
                      </div>
                    </div>

                    {isLunasView ? (
                      <span className="rounded-full bg-[#EAF6EC] px-2.5 py-1 text-[11px] font-bold text-[#2F7A45]">
                        Lunas
                      </span>
                    ) : group.hasOverdue ? (
                      <span className="rounded-full bg-[#FBE7E5] px-2.5 py-1 text-[11px] font-bold text-danger">
                        Jatuh tempo
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#FDEFE4] px-2.5 py-1 text-[11px] font-bold text-amber">
                        Aman
                      </span>
                    )}
                  </div>

                  {/* Notes list */}
                  <div className="divide-y divide-line border-t border-line bg-ice/40">
                    {group.notes.map((tx) => {
                      const due = tx.due_date
                        ? new Date(tx.due_date)
                        : defaultDueDate(new Date(tx.created_at));
                      const overdue = isOverdueDebt(tx);
                      const itemsPreview = tx.items
                        .slice(0, 2)
                        .map((i) => `${i.product_name} (${i.quantity})`)
                        .join(", ");
                      const moreCount = Math.max(0, tx.items.length - 2);

                      return (
                        <div
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12.5px] font-semibold text-ink">
                              {itemsPreview}
                              {moreCount > 0 ? ` +${moreCount} lagi` : ""}
                            </p>
                            <p className="text-[11px] text-mut">
                              Order {formatDateShort(tx.created_at)} ·{" "}
                              {isLunasView && tx.paid_at ? (
                                <span className="text-[#2F7A45]">
                                  Lunas {formatDateShort(tx.paid_at)}
                                </span>
                              ) : (
                                <span className={overdue ? "font-bold text-danger" : ""}>
                                  Tempo {formatDateShort(due)}
                                </span>
                              )}
                              {!isLunasView && getPaidAmount(tx) > 0 && (
                                <span className="ml-1.5 font-semibold text-[#2F7A45]">
                                  · Dibayar {formatRupiah(getPaidAmount(tx))} dari{" "}
                                  {formatRupiah(tx.total_amount)}
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="money text-[13px] font-bold text-ink">
                              {formatRupiah(isLunasView ? tx.total_amount : getRemainingDebt(tx))}
                            </span>
                            {!isLunasView && (
                              <button
                                type="button"
                                className="btn-ink !min-h-[40px] !rounded-xl px-3 !text-[12px]"
                                onClick={() => {
                                  setModalError("");
                                  setSettleTarget({
                                    customerName: group.name,
                                    txs: [tx],
                                    totalAmount: getRemainingDebt(tx),
                                  });
                                }}
                              >
                                Catat bayar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Card Footer Actions */}
                  {!isLunasView && (
                    <div className="flex items-center gap-2 border-t border-line px-4 py-3">
                      {group.notes.length > 1 && (
                        <button
                          type="button"
                          className="btn-lime !min-h-[44px] flex-1 !text-[12.5px]"
                          onClick={() => {
                            setModalError("");
                            setSettleTarget({
                              customerName: group.name,
                              txs: group.notes,
                              totalAmount: group.total,
                            });
                          }}
                        >
                          Lunasi semua ({formatRupiah(group.total)})
                        </button>
                      )}
                      <button
                        type="button"
                        className="chip !min-h-[44px]"
                        onClick={() => copyReminder(group)}
                        aria-label={`Salin teks tagihan ${group.name}`}
                      >
                        <CopyIcon size={15} /> Salin tagihan
                      </button>
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      </div>

      {/* Modal Tandai Lunas / Cicilan */}
      {settleTarget && (
        <LunasModal
          subtitle={`${settleTarget.customerName} · ${settleTarget.txs.length} nota`}
          totalAmount={settleTarget.totalAmount}
          allowPartial={settleTarget.txs.length === 1}
          processing={processing}
          error={modalError}
          onConfirm={handleConfirmSettle}
          onClose={() => setSettleTarget(null)}
        />
      )}
    </div>
  );
}
