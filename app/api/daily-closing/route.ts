// app/api/daily-closing/route.ts
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { STOCK_PURCHASE_CATEGORY } from "@/lib/constants";
import { todayISO, wibDayEnd, wibDayStart } from "@/utils/date";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function computeDailyCashSummary(dateIso: string) {
  const start = wibDayStart(dateIso);
  const end = wibDayEnd(dateIso);
  const range = { gte: start, lte: end };

  const [directCashTxs, cashDebtPayments, opexList] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        created_at: range,
        payment_status: "paid",
        payment_method: "tunai",
        debt_payments: { none: {} },
      },
      select: { total_amount: true },
    }),
    prisma.debtPayment.findMany({
      where: {
        created_at: range,
        payment_method: "tunai",
      },
      select: { amount: true },
    }),
    prisma.expense.findMany({
      where: {
        created_at: range,
        category: { not: STOCK_PURCHASE_CATEGORY },
      },
      select: { amount: true },
    }),
  ]);

  const cash_sales = directCashTxs.reduce((s, t) => s + t.total_amount, 0);
  const debt_cash = cashDebtPayments.reduce((s, d) => s + d.amount, 0);
  const cash_expenses = opexList.reduce((s, e) => s + e.amount, 0);

  return { cash_sales, debt_cash, cash_expenses };
}

export async function GET(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get("date") || todayISO();
    if (!DATE_RE.test(date)) {
      return NextResponse.json(
        { success: false, error: "Format tanggal tidak valid (YYYY-MM-DD)" },
        { status: 400 }
      );
    }

    const [summary, existing, recent] = await Promise.all([
      computeDailyCashSummary(date),
      prisma.dailyClosing.findUnique({ where: { date } }),
      prisma.dailyClosing.findMany({
        orderBy: { date: "desc" },
        take: 7,
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: { date, summary, existing, recent },
    });
  } catch (error) {
    console.error("GET /api/daily-closing error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat data tutup kasir" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { date = todayISO(), opening_cash = 0, actual_cash, note } = body;

    if (typeof date !== "string" || !DATE_RE.test(date)) {
      return NextResponse.json(
        { success: false, error: "Format tanggal tidak valid" },
        { status: 400 }
      );
    }

    if (typeof opening_cash !== "number" || !Number.isInteger(opening_cash) || opening_cash < 0) {
      return NextResponse.json(
        { success: false, error: "Modal awal harus bilangan bulat >= 0" },
        { status: 400 }
      );
    }

    if (typeof actual_cash !== "number" || !Number.isInteger(actual_cash) || actual_cash < 0) {
      return NextResponse.json(
        { success: false, error: "Uang fisik di laci harus bilangan bulat >= 0" },
        { status: 400 }
      );
    }

    const summary = await computeDailyCashSummary(date);
    const expected_cash =
      opening_cash + summary.cash_sales + summary.debt_cash - summary.cash_expenses;
    const difference = actual_cash - expected_cash;
    const cleanNote = typeof note === "string" && note.trim() ? note.trim() : null;

    const saved = await prisma.dailyClosing.upsert({
      where: { date },
      create: {
        date,
        opening_cash,
        cash_sales: summary.cash_sales,
        debt_cash: summary.debt_cash,
        cash_expenses: summary.cash_expenses,
        expected_cash,
        actual_cash,
        difference,
        note: cleanNote,
      },
      update: {
        opening_cash,
        cash_sales: summary.cash_sales,
        debt_cash: summary.debt_cash,
        cash_expenses: summary.cash_expenses,
        expected_cash,
        actual_cash,
        difference,
        note: cleanNote,
      },
    });

    revalidatePath("/reports");
    revalidatePath("/dashboard");

    return NextResponse.json({ success: true, data: saved });
  } catch (error) {
    console.error("POST /api/daily-closing error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menyimpan tutup kasir" },
      { status: 500 }
    );
  }
}
