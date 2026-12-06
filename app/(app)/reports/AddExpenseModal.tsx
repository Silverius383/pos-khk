// app/(app)/reports/AddExpenseModal.tsx
"use client";

import { useState } from "react";
import { Expense } from "@/types";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import Modal from "@/components/ui/Modal";

export default function AddExpenseModal({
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
