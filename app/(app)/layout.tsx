// app/(app)/layout.tsx
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AppLayout from "@/components/layout/AppLayout";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session.isLoggedIn) redirect("/login");

  let lowStockCount = 0;
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT CAST(COUNT(*) AS INTEGER) AS count
      FROM products
      WHERE deleted_at IS NULL AND stock <= min_stock
    `;
    lowStockCount = Number(rows[0]?.count ?? 0);
  } catch {
    lowStockCount = 0;
  }

  return <AppLayout lowStockCount={lowStockCount}>{children}</AppLayout>;
}
