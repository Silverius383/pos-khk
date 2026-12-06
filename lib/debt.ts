// lib/debt.ts
// Helper perhitungan sisa dan pembayaran hutang

export interface DebtLike {
  total_amount: number;
  paid_amount?: number | null;
  payment_status: string;
}

export function getPaidAmount(tx: DebtLike): number {
  if (tx.payment_status === "paid") return tx.total_amount;
  return Math.min(tx.total_amount, Math.max(0, tx.paid_amount ?? 0));
}

export function getRemainingDebt(tx: DebtLike): number {
  if (tx.payment_status === "paid") return 0;
  return Math.max(0, tx.total_amount - Math.max(0, tx.paid_amount ?? 0));
}
