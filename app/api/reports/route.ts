// app/api/reports/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { wibDayStart, wibDayEnd } from "@/utils/date";

const MAX_TX_LIMIT = 500;

export async function GET(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");

    if (!from || !to) {
      return NextResponse.json({ success: false, error: "Parameter from dan to wajib diisi" }, { status: 400 });
    }

    const fromDate = wibDayStart(from);
    const toDate = wibDayEnd(to);
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      return NextResponse.json({ success: false, error: "Format tanggal tidak valid" }, { status: 400 });
    }

    const dateFilter = { gte: fromDate, lte: toDate };

    const [transactions, expenses] = await Promise.all([
      prisma.transaction.findMany({
        where: { created_at: dateFilter },
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
        orderBy: { created_at: "desc" },
        take: MAX_TX_LIMIT,
      }),
      prisma.expense.findMany({
        where: { created_at: dateFilter },
        orderBy: { created_at: "desc" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        transactions,
        expenses,
      },
    });
  } catch (error) {
    console.error("GET /api/reports error:", error);
    return NextResponse.json({ success: false, error: "Gagal mengambil data laporan" }, { status: 500 });
  }
}
