// app/api/products/[id]/restock/route.ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const { qty, type = "increment", reason, expired_date } = body;

    if (!qty || typeof qty !== "number" || !Number.isInteger(qty) || qty <= 0) {
      return NextResponse.json({ success: false, error: "Jumlah restock harus berupa bilangan bulat lebih dari 0" }, { status: 400 });
    }

    if (type !== "increment" && type !== "decrement") {
      return NextResponse.json({ success: false, error: "Type harus increment atau decrement" }, { status: 400 });
    }

    if (type === "decrement" && (!reason || !reason.trim())) {
      return NextResponse.json({ success: false, error: "Alasan koreksi wajib diisi" }, { status: 400 });
    }

    const product = await prisma.product.findFirst({ where: { id, deleted_at: null } });
    if (!product) {
      return NextResponse.json({ success: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    if (type === "decrement" && product.stock < qty) {
      return NextResponse.json({ success: false, error: `Stok tidak cukup. Stok saat ini: ${product.stock}` }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      if (type === "decrement") {
        const res = await tx.product.updateMany({
          where: { id, deleted_at: null, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (res.count === 0) {
          throw new Error(`Stok tidak cukup. Stok saat ini: ${product.stock}`);
        }
      }

      const updated =
        type === "increment"
          ? await tx.product.update({
              where: { id },
              data: {
                stock: { increment: qty },
                ...(expired_date !== undefined
                  ? { expired_date: expired_date ? new Date(expired_date) : null }
                  : {}),
              },
            })
          : await tx.product.findUniqueOrThrow({ where: { id } });

      const delta = type === "increment" ? qty : -qty;
      const resolvedReason =
        type === "increment"
          ? typeof reason === "string" && reason.trim()
            ? reason.trim()
            : "Restock"
          : reason.trim();

      const log = await tx.stockLog.create({
        data: {
          product_id: updated.id,
          product_name: updated.name,
          delta,
          stock_after: updated.stock,
          reason: resolvedReason,
        },
      });

      return { updated, log };
    });

    revalidatePath("/dashboard");
    revalidatePath("/products");
    revalidatePath("/transactions");

    return NextResponse.json({ success: true, data: result.updated, log: result.log });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal update stok";
    console.error("PATCH restock error:", error);
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}