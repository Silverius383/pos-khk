// app/api/transactions/settle-batch/route.ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getRemainingDebt } from "@/lib/debt";

export async function PATCH(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { ids, payment_method = "tunai", cash_received } = body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ success: false, error: "Daftar nota wajib diisi" }, { status: 400 });
    }

    const validMethods = ["tunai", "transfer", "qris"];
    if (!validMethods.includes(payment_method)) {
      return NextResponse.json({ success: false, error: "Metode pembayaran tidak valid" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const pendingList = await tx.transaction.findMany({
        where: { id: { in: ids }, payment_status: "pending" },
        orderBy: { created_at: "asc" },
      });

      if (pendingList.length !== ids.length) {
        throw new Error("Sebagian nota tidak ditemukan atau sudah lunas");
      }

      const sumTotal = pendingList.reduce((sum, item) => sum + getRemainingDebt(item), 0);
      const cashNum = typeof cash_received === "number" ? cash_received : 0;

      if (payment_method === "tunai" && cashNum > 0 && cashNum < sumTotal) {
        throw new Error("Uang diterima kurang dari total tagihan");
      }

      const paidAt = new Date();
      const updatedRows = [];
      for (let i = 0; i < pendingList.length; i++) {
        const item = pendingList[i];
        const rem = getRemainingDebt(item);
        let resolvedCash: number | null = null;
        if (payment_method === "tunai" && cashNum > 0) {
          resolvedCash =
            i === pendingList.length - 1
              ? rem + (cashNum - sumTotal)
              : rem;
        }

        await tx.debtPayment.create({
          data: {
            transaction_id: item.id,
            amount: rem,
            payment_method,
            cash_received: resolvedCash,
          },
        });

        const updated = await tx.transaction.update({
          where: { id: item.id },
          data: {
            payment_status: "paid",
            paid_amount: item.total_amount,
            paid_at: paidAt,
            payment_method,
            cash_received: resolvedCash,
          },
          include: {
            items: { orderBy: { product_name: "asc" } },
            debt_payments: { orderBy: { created_at: "asc" } },
          },
        });
        updatedRows.push(updated);
      }

      return updatedRows;
    });

    revalidatePath("/dashboard");
    revalidatePath("/hutang");
    revalidatePath("/reports");

    return NextResponse.json({ success: true, data: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal melunasi nota";
    console.error("PATCH /api/transactions/settle-batch error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
