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
    const products = await prisma.product.findMany({
      where: { deleted_at: null },
      orderBy: { name: "asc" },
    });

    return (
      <TransactionsClient initialProducts={JSON.parse(JSON.stringify(products))} />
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
