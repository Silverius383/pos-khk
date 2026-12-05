// app/api/products/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { generateNextSku } from "@/lib/sku";

// Revalidate every page that shows the lowStockCount badge
const revalidateAll = () => {
  revalidatePath("/dashboard");
  revalidatePath("/products");
  revalidatePath("/transactions");
  revalidatePath("/reports");
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const product = await prisma.product.findFirst({
      where: { id, deleted_at: null },
    });
    if (!product) {
      return NextResponse.json({ success: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: product });
  } catch (error) {
    return NextResponse.json({ success: false, error: "Gagal mengambil data" }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const { name, category, buy_price, sell_price, stock, min_stock, expired_date } = body;

    const buyPriceNum = Number(buy_price ?? 0);
    const sellPriceNum = Number(sell_price ?? 0);

    if (!name || !String(name).trim() || sellPriceNum <= 0 || Number.isNaN(buyPriceNum) || buyPriceNum < 0) {
      return NextResponse.json({ success: false, error: "Nama produk dan harga jual wajib diisi" }, { status: 400 });
    }

    if (sellPriceNum < buyPriceNum) {
      return NextResponse.json({ success: false, error: "Harga jual tidak boleh lebih rendah dari harga beli" }, { status: 400 });
    }

    const existing = await prisma.product.findFirst({ where: { id, deleted_at: null } });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    const resolvedCategory = (category || "").trim();
    const resolvedSku = existing.sku || (await generateNextSku(prisma, resolvedCategory));

    const product = await prisma.product.update({
      where: { id },
      data: {
        sku: resolvedSku,
        name: String(name).trim(),
        category: resolvedCategory,
        buy_price: Math.round(buyPriceNum),
        sell_price: Math.round(sellPriceNum),
        stock: parseInt(stock) || 0,
        min_stock: parseInt(min_stock) || 5,
        expired_date: expired_date ? new Date(expired_date) : null,
      },
    });

    revalidateAll(); // 👈 bust cache on every page

    return NextResponse.json({ success: true, data: product });
  } catch (error) {
    console.error("PUT /api/products error:", error);
    return NextResponse.json({ success: false, error: "Gagal mengupdate produk" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const product = await prisma.product.findFirst({ where: { id, deleted_at: null } });
    if (!product) {
      return NextResponse.json({ success: false, error: "Produk tidak ditemukan" }, { status: 404 });
    }

    await prisma.product.update({
      where: { id },
      data: { deleted_at: new Date() },
    });

    revalidateAll(); // 👈 bust cache on every page

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/products error:", error);
    return NextResponse.json({ success: false, error: "Gagal menghapus produk" }, { status: 500 });
  }
}