// app/api/expenses/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

// POST /api/expenses
export async function POST(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const { name, amount, category } = body;

    const amountNum = Number(amount);
    if (!name || !String(name).trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
      return NextResponse.json(
        { success: false, error: "Keterangan dan nominal biaya (> 0) wajib diisi" },
        { status: 400 }
      );
    }

    const expense = await prisma.expense.create({
      data: {
        name: String(name).trim(),
        amount: Math.round(amountNum),
        category: category || "Operasional",
      },
    });

    return NextResponse.json({ success: true, data: expense }, { status: 201 });
  } catch (error) {
    console.error("POST /api/expenses error:", error);
    return NextResponse.json({ success: false, error: "Gagal menambah pengeluaran" }, { status: 500 });
  }
}
