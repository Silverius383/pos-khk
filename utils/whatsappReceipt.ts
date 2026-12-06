// utils/whatsappReceipt.ts
import { Transaction } from "@/types";
import { formatRupiah } from "@/utils/currency";
import { formatDateTime } from "@/utils/date";
import { getPaidAmount, getRemainingDebt } from "@/lib/debt";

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

export function formatReceiptForWhatsApp(tx: Transaction): string {
  const buyerLabel = BUYER_LABEL[tx.buyer_type] ?? "Toko";
  const buyerLine = tx.buyer_name ? `${buyerLabel} - ${tx.buyer_name}` : buyerLabel;

  const itemLines = tx.items.map((item) => {
    const discNote =
      item.discount_type !== "none" && item.discount_amount > 0
        ? ` (Diskon ${formatRupiah(item.discount_amount)})`
        : "";
    return `- ${item.product_name} x${item.quantity} : ${formatRupiah(item.subtotal)}${discNote}`;
  });

  const lines: string[] = [
    "*KHK FROZEN FOOD*",
    `Tanggal: ${formatDateTime(tx.created_at)}`,
    `Pembeli: ${buyerLine}`,
    "----------------------",
    ...itemLines,
    "----------------------",
  ];

  if (tx.total_discount > 0) {
    lines.push(`Total Diskon: -${formatRupiah(tx.total_discount)}`);
  }

  lines.push(`*Total: ${formatRupiah(tx.total_amount)}*`);

  if (tx.payment_status === "pending") {
    const paid = getPaidAmount(tx);
    const remaining = getRemainingDebt(tx);
    if (paid > 0) {
      lines.push("Status: HUTANG (Cicil)");
      lines.push(`Sudah bayar: ${formatRupiah(paid)}`);
      lines.push(`Sisa: ${formatRupiah(remaining)}`);
    } else {
      lines.push("Status: HUTANG");
    }
  } else {
    const methodLabel = PAY_LABEL[tx.payment_method] ?? "Tunai";
    lines.push(`Status: LUNAS (${methodLabel})`);
    if (tx.payment_method === "tunai" && tx.cash_received) {
      lines.push(`Diterima: ${formatRupiah(tx.cash_received)}`);
      lines.push(
        `Kembali: ${formatRupiah(Math.max(0, tx.cash_received - tx.total_amount))}`
      );
    }
  }

  lines.push("Terima kasih sudah berbelanja!");
  return lines.join("\n");
}

export function buildWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
