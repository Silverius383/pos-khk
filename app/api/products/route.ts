// app/api/products/route.ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { generateNextSku } from "@/lib/sku";

// POST /api/products - Tambah produk baru
export async function POST(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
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

    const resolvedCategory = (category || "").trim();
    const sku = await generateNextSku(prisma, resolvedCategory);

    const parsedStock = Number(stock);
    const resolvedStock = Number.isInteger(parsedStock) && parsedStock >= 0 ? parsedStock : 0;
    const parsedMinStock = Number(min_stock);
    const resolvedMinStock =
      min_stock !== "" &&
      min_stock !== null &&
      min_stock !== undefined &&
      Number.isInteger(parsedMinStock) &&
      parsedMinStock >= 0
        ? parsedMinStock
        : 5;

    const product = await prisma.product.create({
      data: {
        sku,
        name: String(name).trim(),
        category: resolvedCategory,
        buy_price: Math.round(buyPriceNum),
        sell_price: Math.round(sellPriceNum),
        stock: resolvedStock,
        min_stock: resolvedMinStock,
        expired_date: expired_date ? new Date(expired_date) : null,
      },
    });

    revalidatePath("/dashboard");
    revalidatePath("/products");
    revalidatePath("/transactions");

    return NextResponse.json({ success: true, data: product }, { status: 201 });
  } catch (error) {
    console.error("POST /api/products error:", error);
    return NextResponse.json({ success: false, error: "Gagal menambah produk" }, { status: 500 });
  }
}
