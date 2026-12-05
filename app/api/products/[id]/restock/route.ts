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

    const updated = await prisma.product.update({
      where: { id },
      data: {
        stock: type === "increment"
          ? { increment: qty }
          : { decrement: qty },
        ...(type === "increment" && expired_date !== undefined
          ? { expired_date: expired_date ? new Date(expired_date) : null }
          : {}),
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/products");
    revalidatePath("/transactions");

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    console.error("PATCH restock error:", error);
    return NextResponse.json({ success: false, error: "Gagal update stok" }, { status: 500 });
  }
}