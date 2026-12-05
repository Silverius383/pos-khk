// components/ui/LunasModal.tsx
"use client";

import { useMemo, useState } from "react";
import { PaymentMethod } from "@/types";
import { formatRupiah } from "@/utils/currency";
import Modal from "./Modal";
import { CashIcon, QrIcon, TransferIcon } from "./Icons";

interface LunasModalProps {
  subtitle: string;
  totalAmount: number;
  processing: boolean;
  error?: string;
  onConfirm: (method: PaymentMethod, cashReceived?: number) => void;
  onClose: () => void;
}

function buildPresets(total: number): number[] {
  const roundUp = (amt: number, step: number) => Math.ceil(amt / step) * step;
  const bases = [50000, 100000, 200000, 500000, 1000000];
  return [total, roundUp(total, 10000), ...bases.filter((b) => b > total)]
    .filter((v, idx, arr) => v >= total && arr.indexOf(v) === idx)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

export default function LunasModal({
  subtitle,
  totalAmount,
  processing,
  error,
  onConfirm,
  onClose,
}: LunasModalProps) {
  const [selected, setSelected] = useState<PaymentMethod>("tunai");
  const [cashInput, setCashInput] = useState("");
  const cashAmount = parseInt(cashInput.replace(/\D/g, ""), 10) || 0;
  const presets = useMemo(() => buildPresets(totalAmount), [totalAmount]);
  const isValid = selected !== "tunai" || cashAmount >= totalAmount;

  return (
    <Modal
      title="Tandai Lunas"
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="chip"
            onClick={onClose}
            disabled={processing}
          >
            Batal
          </button>
          <button
            type="button"
            className="btn-lime !min-h-[44px]"
            disabled={processing || !isValid}
            onClick={() =>
              onConfirm(
                selected,
                selected === "tunai" && cashAmount > 0 ? cashAmount : undefined
              )
            }
          >
            {processing ? "Memproses..." : "Konfirmasi lunas"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#F5F9FA] p-4 text-center">
          <p className="text-[11.5px] font-semibold text-mut">Total tagihan</p>
          <p className="money mt-1 font-display text-[28px] font-extrabold text-ink">
            {formatRupiah(totalAmount)}
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
            {error}
          </div>
        )}

        <div>
          <p className="text-[12px] font-semibold text-mut">Metode pelunasan</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                { id: "tunai", label: "Tunai", Icon: CashIcon },
                { id: "qris", label: "QRIS", Icon: QrIcon },
                { id: "transfer", label: "Transfer", Icon: TransferIcon },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                className={`pay-method justify-center ${
                  selected === id ? "active" : ""
                }`}
                onClick={() => {
                  setSelected(id);
                  setCashInput("");
                }}
              >
                <Icon size={17} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {selected === "tunai" && (
          <div className="space-y-2 rounded-2xl border border-line bg-[#F6FAFA] p-3">
            <label htmlFor="lunas-cash" className="block text-[11.5px] font-semibold text-mut">
              Uang diterima
            </label>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  className={`preset-chip ${cashAmount === amt ? "active" : ""}`}
                  onClick={() => setCashInput(amt.toLocaleString("id-ID"))}
                >
                  {amt === totalAmount ? "Pas" : formatRupiah(amt)}
                </button>
              ))}
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-mut">
                Rp
              </span>
              <input
                id="lunas-cash"
                type="text"
                inputMode="numeric"
                className="field-input money pl-9 text-right font-bold"
                placeholder="Masukkan nominal..."
                value={cashInput}
                onChange={(e) => {
                  const raw = e.target.value.replace(/\D/g, "");
                  setCashInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "");
                }}
              />
            </div>

            {cashAmount > 0 && (
              <div
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-[12.5px] font-bold ${
                  cashAmount >= totalAmount
                    ? "bg-[#EAF6EC] text-[#2F7A45]"
                    : "bg-[#FBE7E5] text-danger"
                }`}
              >
                <span>{cashAmount >= totalAmount ? "Kembalian" : "Kurang"}</span>
                <span className="money">
                  {formatRupiah(Math.abs(cashAmount - totalAmount))}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
