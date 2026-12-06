// app/(app)/reports/DailyClosingModal.tsx
"use client";

import { useEffect, useState } from "react";
import { DailyClosing } from "@/types";
import { formatRupiah } from "@/utils/currency";
import { formatDateShort, todayISO } from "@/utils/date";
import Modal from "@/components/ui/Modal";

export default function DailyClosingModal({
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
