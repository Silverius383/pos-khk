import type { PrismaClient, Prisma } from "@prisma/client";
import { DEFAULT_DEBT_DAYS } from "./constants";
import { todayISO, wibDayStart } from "@/utils/date";

type DbClient = PrismaClient | Prisma.TransactionClient;

/** Build a 3-letter uppercase SKU prefix from category name, falling back to PRD. */
export function buildSkuPrefix(category: string): string {
  const clean = (category || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (clean.length < 2) return "PRD";
  return clean.slice(0, 3);
}

/** Generate next unique SKU for a category (scans soft-deleted rows too). */
export async function generateNextSku(db: DbClient, category: string): Promise<string> {
  const prefix = buildSkuPrefix(category);
  const existing = await db.product.findMany({
    where: { sku: { startsWith: `${prefix}-` } },
    select: { sku: true },
  });

  let maxNum = 0;
  for (const row of existing) {
    if (!row.sku) continue;
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(row.sku);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }

  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

/** Default due date (+7 days from creation). */
export function defaultDueDate(from: Date = new Date()): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + DEFAULT_DEBT_DAYS);
  return d;
}

/** True when pending transaction's due date (or created_at + 7d) is before start of today (WIB). */
export function isOverdueDebt(
  tx: { payment_status: string; due_date?: string | Date | null; created_at: string | Date },
  now: Date = new Date()
): boolean {
  if (tx.payment_status !== "pending") return false;
  const due = tx.due_date ? new Date(tx.due_date) : defaultDueDate(new Date(tx.created_at));
  const startOfToday = wibDayStart(todayISO(now));
  return due < startOfToday;
}
