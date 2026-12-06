// app/transactions/page.tsx
export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import TransactionsClient from "./TransactionsClient";

export default async function TransactionsPage() {
  const session = await getSession();
  if (!session.isLoggedIn) redirect("/login");

  try {
    const [products, buyerRows] = await Promise.all([
      prisma.product.findMany({
        where: { deleted_at: null },
        orderBy: { name: "asc" },
      }),
      prisma.transaction.findMany({
        where: { buyer_name: { not: null } },
        select: { buyer_name: true },
        distinct: ["buyer_name"],
        orderBy: { created_at: "desc" },
        take: 100,
      }),
    ]);

    const seen = new Set<string>();
    const buyerNames: string[] = [];
    for (const row of buyerRows) {
      const clean = row.buyer_name?.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      buyerNames.push(clean);
    }
    buyerNames.sort((a, b) => a.localeCompare(b, "id"));

    return (
      <TransactionsClient
        initialProducts={JSON.parse(JSON.stringify(products))}
        initialBuyerNames={buyerNames}
      />
    );
  } catch (error) {
    console.error("Transactions DB error:", error);
    return (
      <div className="p-4 min-[900px]:p-6">
        <div className="panel border-danger/30 bg-[#FBE7E5] p-5 text-danger" role="alert">
          <h1 className="font-display text-[18px] font-bold">Gagal memuat Kasir</h1>
          <p className="mt-1 text-[13px]">
            Pastikan koneksi database aktif dan migrasi Prisma sudah diterapkan.
          </p>
          <Link href="/transactions" className="btn-ink mt-4 inline-flex !min-h-[44px] px-4 text-[13px]">
            Muat ulang
          </Link>
        </div>
      </div>
    );
  }
}
