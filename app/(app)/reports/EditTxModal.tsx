// app/(app)/reports/EditTxModal.tsx
"use client";

import { useState } from "react";
import { BuyerType, PaymentMethod, PaymentStatus, Transaction } from "@/types";
import { formatDateTime } from "@/utils/date";
import { BUYER_TYPES, PAYMENT_METHODS } from "@/lib/constants";
import Modal from "@/components/ui/Modal";

export default function EditTxModal({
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
