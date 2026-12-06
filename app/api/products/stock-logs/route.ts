// app/api/products/stock-logs/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("product_id");
    const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "50", 10) || 50, 1), 100);

    const logs = await prisma.stockLog.findMany({
      where: productId ? { product_id: productId } : undefined,
      orderBy: { created_at: "desc" },
      take: limit,
    });

    return NextResponse.json({ success: true, data: logs });
  } catch (error) {
    console.error("GET /api/products/stock-logs error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal mengambil riwayat stok" },
      { status: 500 }
    );
  }
}
