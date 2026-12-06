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

export interface BreakdownTx extends DebtLike {
  payment_method: string;
  debt_payments?: { amount: number; payment_method: string }[];
}

export function accumulatePaymentBreakdown(transactions: BreakdownTx[]) {
  const breakdown = { tunai: 0, qris: 0, transfer: 0, hutang: 0 };
  const addMethod = (method: string, amount: number) => {
    if (method === "qris") breakdown.qris += amount;
    else if (method === "transfer") breakdown.transfer += amount;
    else breakdown.tunai += amount;
  };
  for (const tx of transactions) {
    if (tx.payment_status === "pending") {
      const rem = getRemainingDebt(tx);
      const paid = getPaidAmount(tx);
      breakdown.hutang += rem;
      if (paid > 0) {
        if (tx.debt_payments && tx.debt_payments.length > 0) {
          for (const dp of tx.debt_payments) addMethod(dp.payment_method, dp.amount);
        } else {
          addMethod(tx.payment_method, paid);
        }
      }
    } else {
      addMethod(tx.payment_method, tx.total_amount);
    }
  }
  return breakdown;
}
