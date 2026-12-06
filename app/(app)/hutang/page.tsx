// app/hutang/page.tsx
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { wibMonthStart } from "@/utils/date";
import HutangClient from "./HutangClient";

export default async function HutangPage() {
  const session = await getSession();
  if (!session.isLoggedIn) redirect("/login");

  const monthStart = wibMonthStart();

  try {
    const [pendingTx, paidMonthCandidates] = await Promise.all([
      prisma.transaction.findMany({
        where: { payment_status: "pending" },
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
        orderBy: { created_at: "asc" },
      }),
      prisma.transaction.findMany({
        where: {
          payment_status: "paid",
          paid_at: { gte: monthStart },
        },
        include: {
          items: { orderBy: { product_name: "asc" } },
          debt_payments: { orderBy: { created_at: "asc" } },
        },
        orderBy: { paid_at: "desc" },
        take: 200,
      }),
    ]);

    const settledDebts = paidMonthCandidates.filter((tx) => {
      if (tx.due_date !== null) return true;
      if (!tx.paid_at) return false;
      return tx.paid_at.getTime() - tx.created_at.getTime() > 60_000;
    });

    return (
      <HutangClient
        initialPending={JSON.parse(JSON.stringify(pendingTx))}
        initialSettled={JSON.parse(JSON.stringify(settledDebts))}
      />
    );
  } catch (error) {
    console.error("Hutang DB error:", error);
    return (
      <div className="p-4 min-[900px]:p-6">
        <div className="panel border-danger/30 bg-[#FBE7E5] p-5 text-danger" role="alert">
          <h1 className="font-display text-[18px] font-bold">Gagal memuat Hutang</h1>
          <p className="mt-1 text-[13px]">
            Pastikan koneksi database aktif dan migrasi Prisma sudah diterapkan.
          </p>
          <Link href="/hutang" className="btn-ink mt-4 inline-flex !min-h-[44px] px-4 text-[13px]">
            Muat ulang
          </Link>
        </div>
      </div>
    );
  }
}
