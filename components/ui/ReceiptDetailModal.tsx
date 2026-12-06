// components/ui/ReceiptDetailModal.tsx
"use client";

import { useState } from "react";
import { Transaction } from "@/types";
import { formatRupiah } from "@/utils/currency";
import { formatDateTime } from "@/utils/date";
import { printViaRawBT } from "@/utils/printReceipt";
import { buildWhatsAppUrl, formatReceiptForWhatsApp } from "@/utils/whatsappReceipt";
import { getPaidAmount, getRemainingDebt } from "@/lib/debt";
import Modal from "./Modal";
import { CheckIcon, CopyIcon, PrinterIcon, ShareIcon } from "./Icons";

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

interface ReceiptDetailModalProps {
  tx: Transaction;
  onClose: () => void;
  footer?: React.ReactNode;
  large?: boolean;
}

export default function ReceiptDetailModal({
  tx,
  onClose,
  footer,
  large,
}: ReceiptDetailModalProps) {
  const [copied, setCopied] = useState(false);

  const handleCopyWa = async () => {
    try {
      await navigator.clipboard.writeText(formatReceiptForWhatsApp(tx));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const waUrl = buildWhatsAppUrl(formatReceiptForWhatsApp(tx));
  const paidAmount = getPaidAmount(tx);
  const remainingDebt = getRemainingDebt(tx);

  const defaultFooter = (
    <>
      <button type="button" className="chip" onClick={() => printViaRawBT(tx)}>
        <PrinterIcon size={16} /> Cetak struk
      </button>
      <button type="button" className="btn-lime !min-h-[44px]" onClick={onClose}>
        Tutup
      </button>
    </>
  );

  return (
    <Modal
      title="Detail Struk"
      subtitle={formatDateTime(tx.created_at)}
      onClose={onClose}
      large={large}
      footer={footer ?? defaultFooter}
    >
      <div className="space-y-3 text-[13px]">
        <div className="flex items-center justify-between rounded-2xl bg-ice px-3.5 py-2.5">
          <span className="text-mut">Pembeli</span>
          <span className="font-bold text-ink">
            {BUYER_LABEL[tx.buyer_type] ?? "Toko"}
            {tx.buyer_name ? ` · ${tx.buyer_name}` : ""}
          </span>
        </div>

        <div className="divide-y divide-dashed divide-line border-y border-dashed border-line py-2">
          {tx.items.map((item) => (
            <div key={item.id} className="py-2">
              <div className="flex justify-between gap-2 font-semibold text-ink">
                <span>{item.product_name}</span>
                <span className="money">{formatRupiah(item.subtotal)}</span>
              </div>
              <div className="mt-0.5 text-[11.5px] text-mut">
                {item.quantity} x {formatRupiah(item.sell_price)}
                {item.discount_type !== "none" && item.discount_amount > 0 && (
                  <span className="ml-2 font-semibold text-danger">
                    (Diskon {formatRupiah(item.discount_amount)})
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          {tx.total_discount > 0 && (
            <div className="flex justify-between text-danger">
              <span>Total diskon</span>
              <span className="money font-semibold">- {formatRupiah(tx.total_discount)}</span>
            </div>
          )}
          <div className="flex justify-between font-display text-[17px] font-extrabold text-ink">
            <span>Total</span>
            <span className="money">{formatRupiah(tx.total_amount)}</span>
          </div>
          <div className="flex justify-between text-[12px] text-mut">
            <span>Status</span>
            <span className="font-semibold text-ink">
              {tx.payment_status === "pending"
                ? "Hutang"
                : `Lunas · ${PAY_LABEL[tx.payment_method] ?? "Tunai"}`}
            </span>
          </div>
          {tx.payment_status === "pending" && paidAmount > 0 && (
            <>
              <div className="flex justify-between text-[12px] text-[#2F7A45]">
                <span>Sudah dibayar</span>
                <span className="money font-semibold">{formatRupiah(paidAmount)}</span>
              </div>
              <div className="flex justify-between text-[12px] font-bold text-amber">
                <span>Sisa hutang</span>
                <span className="money">{formatRupiah(remainingDebt)}</span>
              </div>
            </>
          )}
          {tx.payment_status === "paid" &&
            tx.payment_method === "tunai" &&
            tx.cash_received && (
              <>
                <div className="flex justify-between text-[12px] text-mut">
                  <span>Uang diterima</span>
                  <span className="money font-semibold text-ink">
                    {formatRupiah(tx.cash_received)}
                  </span>
                </div>
                <div className="flex justify-between text-[12px] font-semibold text-[#2F7A45]">
                  <span>Kembalian</span>
                  <span className="money">
                    {formatRupiah(Math.max(0, tx.cash_received - tx.total_amount))}
                  </span>
                </div>
              </>
            )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            className="chip !min-h-[42px] justify-center !text-[12px]"
            onClick={handleCopyWa}
          >
            {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
            <span>{copied ? "Tersalin" : "Salin struk WA"}</span>
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="chip !min-h-[42px] justify-center !text-[12px]"
          >
            <ShareIcon size={15} />
            <span>Kirim WA</span>
          </a>
        </div>
      </div>
    </Modal>
  );
}
