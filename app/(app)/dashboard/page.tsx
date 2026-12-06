// app/dashboard/page.tsx
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import DashboardClient from "./DashboardClient";
import { STOCK_PURCHASE_CATEGORY } from "@/lib/constants";
import { isOverdueDebt } from "@/lib/sku";
import { getRemainingDebt } from "@/lib/debt";
import { isExpired, isNearExpiry, wibDayStart } from "@/utils/date";
import Link from "next/link";

export default async function DashboardPage() {
  const session = await getSession();
  if (!session.isLoggedIn) redirect("/login");

  const now = new Date();
  const todayStart = wibDayStart();
  const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);

  try {
    const [
      todayTx,
      yesterdayTx,
      todayExp,
      recentTransactions,
      allProducts,
      pendingDebts,
      salesTrendRaw,
    ] = await Promise.all([
      prisma.transaction.findMany({ where: { created_at: { gte: todayStart } } }),
      prisma.transaction.findMany({
        where: { created_at: { gte: yesterdayStart, lt: todayStart } },
      }),
      prisma.expense.findMany({ where: { created_at: { gte: todayStart } } }),
      prisma.transaction.findMany({
        include: { items: { orderBy: { product_name: "asc" } } },
        orderBy: { created_at: "desc" },
        take: 6,
      }),
      prisma.product.findMany({
        where: { deleted_at: null },
        orderBy: [{ stock: "asc" }, { name: "asc" }],
      }),
      prisma.transaction.findMany({
        where: { payment_status: "pending" },
        select: {
          id: true,
          total_amount: true,
          paid_amount: true,
          buyer_name: true,
          created_at: true,
          due_date: true,
          payment_status: true,
        },
        orderBy: { created_at: "asc" },
      }),
      prisma.$queryRaw<{ date: string; total: bigint; count: number }[]>`
        SELECT
          TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS date,
          CAST(SUM(total_amount) AS BIGINT) AS total,
          CAST(COUNT(*) AS INTEGER) AS count
        FROM transactions
        WHERE created_at >= NOW() - INTERVAL '14 days'
        GROUP BY TO_CHAR(created_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')
        ORDER BY date ASC
      `,
    ]);

    const lowStockProducts = allProducts.filter((p) => p.stock <= p.min_stock);
    const expiringProducts = allProducts.filter(
      (p) => p.stock > 0 && (isExpired(p.expired_date) || isNearExpiry(p.expired_date, 7))
    );

    const todayOpex = todayExp
      .filter((e) => e.category !== STOCK_PURCHASE_CATEGORY)
      .reduce((s, e) => s + e.amount, 0);
    const todayGross = todayTx.reduce((s, t) => s + t.total_profit, 0);
    const todaySales = todayTx.reduce((s, t) => s + t.total_amount, 0);
    const yesterdaySales = yesterdayTx.reduce((s, t) => s + t.total_amount, 0);

    // Breakdown metode bayar hari ini
    const payBreakdown = { tunai: 0, qris: 0, transfer: 0, hutang: 0 };
    for (const tx of todayTx) {
      if (tx.payment_status === "pending") {
        payBreakdown.hutang += tx.total_amount;
      } else if (tx.payment_method === "qris") {
        payBreakdown.qris += tx.total_amount;
      } else if (tx.payment_method === "transfer") {
        payBreakdown.transfer += tx.total_amount;
      } else {
        payBreakdown.tunai += tx.total_amount;
      }
    }

    const overdueDebts = pendingDebts.filter((d) => isOverdueDebt(d, now));
    const debtCustomerSet = new Set(
      pendingDebts.map((d) => (d.buyer_name?.trim() || `Nota ${d.id.slice(0, 6)}`).toLowerCase())
    );

    // Build complete 14-day series
    const trendMap = new Map(
      salesTrendRaw.map((r) => [r.date, { total: Number(r.total), count: Number(r.count) }])
    );
    const salesTrend14 = Array.from({ length: 14 }, (_, idx) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (13 - idx));
      const iso = d.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
      const label = d.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        timeZone: "Asia/Jakarta",
      });
      const found = trendMap.get(iso);
      return {
        date: iso,
        label,
        total: found?.total ?? 0,
        count: found?.count ?? 0,
        isToday: idx === 13,
      };
    });

    const stats = {
      today_sales: todaySales,
      yesterday_sales: yesterdaySales,
      today_profit: todayGross - todayOpex,
      today_tx_count: todayTx.length,
      pay_breakdown: payBreakdown,
      active_debt_total: pendingDebts.reduce((s, d) => s + getRemainingDebt(d), 0),
      active_debt_count: pendingDebts.length,
      active_debt_customers: debtCustomerSet.size,
      overdue_debt_count: overdueDebts.length,
      urgent_debt_sample: overdueDebts[0] ?? pendingDebts[0] ?? null,
    };

    return (
      <DashboardClient
        stats={JSON.parse(JSON.stringify(stats))}
        lowStockProducts={JSON.parse(JSON.stringify(lowStockProducts))}
        expiringProducts={JSON.parse(JSON.stringify(expiringProducts))}
        recentTransactions={JSON.parse(JSON.stringify(recentTransactions))}
        salesTrend14={salesTrend14}
      />
    );
  } catch (error) {
    console.error("Dashboard DB error:", error);
    return (
      <div className="p-4 min-[900px]:p-6">
        <div className="panel border-danger/30 bg-[#FBE7E5] p-5 text-danger" role="alert">
          <h1 className="font-display text-[18px] font-bold">Gagal memuat Beranda</h1>
          <p className="mt-1 text-[13px]">
            Pastikan koneksi database aktif dan migrasi Prisma sudah diterapkan.
          </p>
          <Link href="/dashboard" className="btn-ink mt-4 inline-flex !min-h-[44px] px-4 text-[13px]">
            Muat ulang
          </Link>
        </div>
      </div>
    );
  }
}
