// app/reports/page.tsx
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import ReportsClient from "./ReportsClient";
import { todayISO, currentMonth, wibDayStart, wibDayEnd } from "@/utils/date";

export default async function ReportsPage() {
  const session = await getSession();
  if (!session.isLoggedIn) redirect("/login");

  const from = currentMonth() + "-01";
  const to = todayISO();

  try {
    const dateFilter = {
      gte: wibDayStart(from),
      lte: wibDayEnd(to),
    };

    const [transactions, expenses] = await Promise.all([
      prisma.transaction.findMany({
        where: { created_at: dateFilter },
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
        orderBy: { created_at: "desc" },
        take: 500,
      }),
      prisma.expense.findMany({
        where: { created_at: dateFilter },
        orderBy: { created_at: "desc" },
      }),
    ]);

    return (
      <ReportsClient
        initialTransactions={JSON.parse(JSON.stringify(transactions))}
        initialExpenses={JSON.parse(JSON.stringify(expenses))}
        defaultFrom={from}
        defaultTo={to}
      />
    );
  } catch (error) {
    console.error("Reports DB error:", error);
    return (
      <div className="p-4 min-[900px]:p-6">
        <div className="panel border-danger/30 bg-[#FBE7E5] p-5 text-danger" role="alert">
          <h1 className="font-display text-[18px] font-bold">Gagal memuat Laporan</h1>
          <p className="mt-1 text-[13px]">
            Pastikan koneksi database aktif dan migrasi Prisma sudah diterapkan.
          </p>
          <Link href="/reports" className="btn-ink mt-4 inline-flex !min-h-[44px] px-4 text-[13px]">
            Muat ulang
          </Link>
        </div>
      </div>
    );
  }
}
