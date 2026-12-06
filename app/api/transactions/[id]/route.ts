// app/api/transactions/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { getRemainingDebt } from "@/lib/debt";

// ── PATCH: Catat pembayaran / pelunasan hutang (penuh atau cicilan) ───────────
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const existing = await prisma.transaction.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Transaksi tidak ditemukan" }, { status: 404 });
    }

    const remaining = getRemainingDebt(existing);
    if (remaining <= 0) {
      return NextResponse.json({ success: false, error: "Transaksi sudah lunas" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const { payment_method, cash_received, amount } = body;

    let payAmount = remaining;
    if (amount !== undefined && amount !== null) {
      if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0) {
        return NextResponse.json(
          { success: false, error: "Nominal pembayaran harus bilangan bulat positif" },
          { status: 400 }
        );
      }
      if (amount > remaining) {
        return NextResponse.json(
          { success: false, error: `Nominal melebihi sisa hutang (${remaining})` },
          { status: 400 }
        );
      }
      payAmount = amount;
    }

    const validMethods = ["tunai", "transfer", "qris"];
    const resolvedMethod = validMethods.includes(payment_method) ? payment_method : "tunai";

    if (
      resolvedMethod === "tunai" &&
      typeof cash_received === "number" &&
      cash_received > 0 &&
      cash_received < payAmount
    ) {
      return NextResponse.json(
        { success: false, error: "Uang diterima kurang dari nominal bayar" },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const newPaidAmount = Math.min(existing.total_amount, (existing.paid_amount ?? 0) + payAmount);
      const isFullyPaid = newPaidAmount >= existing.total_amount;

      const lock = await tx.transaction.updateMany({
        where: { id, payment_status: "pending", paid_amount: existing.paid_amount },
        data: {
          paid_amount: newPaidAmount,
          payment_status: isFullyPaid ? "paid" : "pending",
          paid_at: isFullyPaid ? new Date() : existing.paid_at,
          payment_method: resolvedMethod,
          ...(isFullyPaid && resolvedMethod === "tunai" && cash_received
            ? { cash_received }
            : {}),
        },
      });
      if (lock.count === 0) {
        throw new Error("CONFLICT");
      }

      await tx.debtPayment.create({
        data: {
          transaction_id: id,
          amount: payAmount,
          payment_method: resolvedMethod,
          cash_received:
            resolvedMethod === "tunai" && typeof cash_received === "number" && cash_received > 0
              ? cash_received
              : null,
        },
      });

      return tx.transaction.findUniqueOrThrow({
        where: { id },
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
      });
    });

    revalidatePath("/dashboard");
    revalidatePath("/hutang");
    revalidatePath("/reports");

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof Error && error.message === "CONFLICT") {
      return NextResponse.json(
        { success: false, error: "Data hutang berubah, silakan muat ulang dan coba lagi" },
        { status: 409 }
      );
    }
    console.error("PATCH /api/transactions/[id] error:", error);
    return NextResponse.json({ success: false, error: "Gagal update transaksi" }, { status: 500 });
  }
}

// ── PUT: Edit transaksi (buyer info, payment method, status) ──────────────────
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const existing = await prisma.transaction.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Transaksi tidak ditemukan" }, { status: 404 });
    }

    const body = await request.json();
    const {
      payment_method,
      payment_status,
      cash_received,
      buyer_type,
      buyer_name,
      due_date,
    } = body;

    const validMethods  = ["tunai", "transfer", "qris"];
    const validStatuses = ["paid", "pending"];
    const validBuyers   = ["walk_in", "cafe", "individual"];

    const updateData: Record<string, unknown> = {};

    if (payment_method && validMethods.includes(payment_method)) {
      updateData.payment_method = payment_method;
    }
    if (buyer_type && validBuyers.includes(buyer_type)) {
      updateData.buyer_type = buyer_type;
    }
    const resolvedBuyerType = (buyer_type && validBuyers.includes(buyer_type))
      ? buyer_type
      : existing.buyer_type;
    const resolvedPayStatus = (payment_status && validStatuses.includes(payment_status))
      ? payment_status
      : existing.payment_status;
    updateData.buyer_name =
      (resolvedBuyerType !== "walk_in" || resolvedPayStatus === "pending") && buyer_name
        ? buyer_name.trim() || null
        : null;

    // Handle status change: pending → paid
    const settlingPending = payment_status === "paid" && existing.payment_status === "pending";
    const resolvedMethod =
      payment_method && validMethods.includes(payment_method)
        ? payment_method
        : existing.payment_method;
    if (settlingPending) {
      updateData.payment_status = "paid";
      updateData.paid_amount = existing.total_amount;
      updateData.paid_at = new Date();
    }
    // Handle status change: paid → pending (revert)
    const revertingToPending = payment_status === "pending" && existing.payment_status === "paid";
    if (revertingToPending) {
      updateData.payment_status = "pending";
      updateData.paid_amount = 0;
      updateData.paid_at = null;
    }

    if (cash_received !== undefined) {
      updateData.cash_received = cash_received || null;
    }
    if (due_date !== undefined) {
      updateData.due_date = due_date ? new Date(due_date) : null;
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (settlingPending) {
        const rem = getRemainingDebt(existing);
        if (rem > 0) {
          await tx.debtPayment.create({
            data: {
              transaction_id: id,
              amount: rem,
              payment_method: resolvedMethod,
              cash_received:
                resolvedMethod === "tunai" && typeof cash_received === "number" && cash_received > 0
                  ? cash_received
                  : null,
            },
          });
        }
      }
      if (revertingToPending) {
        await tx.debtPayment.deleteMany({ where: { transaction_id: id } });
      }
      return tx.transaction.update({
        where: { id },
        data: updateData,
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
      });
    });

    revalidatePath("/reports");
    revalidatePath("/dashboard");
    revalidatePath("/hutang");

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error("PUT /api/transactions/[id] error:", error);
    return NextResponse.json({ success: false, error: "Gagal mengedit transaksi" }, { status: 500 });
  }
}

// ── DELETE: Hapus transaksi + kembalikan stok ─────────────────────────────────
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;

    const existing = await prisma.transaction.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Transaksi tidak ditemukan" }, { status: 404 });
    }

    // Kembalikan stok untuk setiap item + catat ke StockLog
    await prisma.$transaction(async (tx) => {
      for (const item of existing.items) {
        if (!item.product_id) continue;
        try {
          const updatedProd = await tx.product.update({
            where: { id: item.product_id },
            data: { stock: { increment: item.quantity } },
          });
          await tx.stockLog.create({
            data: {
              product_id: updatedProd.id,
              product_name: updatedProd.name,
              delta: item.quantity,
              stock_after: updatedProd.stock,
              reason: "Hapus nota",
            },
          });
        } catch {
          console.warn(`Produk ${item.product_id} tidak ditemukan saat restock, skip.`);
        }
      }

      // Hapus transaksi (items terhapus otomatis via CASCADE)
      await tx.transaction.delete({ where: { id } });
    });

    revalidatePath("/reports");
    revalidatePath("/dashboard");
    revalidatePath("/products");
    revalidatePath("/transactions");
    revalidatePath("/hutang");

    return NextResponse.json({
      success: true,
      message: `Transaksi berhasil dihapus. Stok ${existing.items.length} produk telah dikembalikan.`,
      restocked: existing.items.map((i) => ({
        product_name: i.product_name,
        qty: i.quantity,
      })),
    });
  } catch (error) {
    console.error("DELETE /api/transactions/[id] error:", error);
    return NextResponse.json({ success: false, error: "Gagal menghapus transaksi" }, { status: 500 });
  }
}