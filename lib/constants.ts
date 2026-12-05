// lib/constants.ts
// Konstanta bersama yang dipakai di beberapa halaman

export const PAYMENT_METHODS: { value: "tunai" | "transfer" | "qris"; label: string; color: string }[] = [
  { value: "tunai",    label: "Tunai",    color: "#0C1A20" },
  { value: "qris",     label: "QRIS",     color: "#0E7490" },
  { value: "transfer", label: "Transfer", color: "#FF8A5B" },
];

export const BUYER_TYPES: { value: "walk_in" | "cafe" | "individual"; label: string; shortLabel: string; desc: string }[] = [
  { value: "walk_in",    label: "Beli di Toko",    shortLabel: "Toko",       desc: "Pembeli datang langsung" },
  { value: "cafe",       label: "Cafe / Reseller", shortLabel: "Kafe",       desc: "Pemesanan dari cafe" },
  { value: "individual", label: "Perorangan",      shortLabel: "Perorangan", desc: "Order personal" },
];

/** Kategori pengeluaran — dipakai di ReportsClient dan filter laporan */
export const EXPENSE_CATEGORIES = [
  "Operasional",
  "Pembelian Stok",
  "Listrik",
  "Kemasan",
  "Transport",
  "Lainnya",
] as const;

/** Kategori pengeluaran untuk pembelian stok — dipakai di kalkulasi profit */
export const STOCK_PURCHASE_CATEGORY = "Pembelian Stok";

/** Durasi session login (detik) */
export const SESSION_TTL = 60 * 60 * 24 * 7; // 7 hari

/** Nama pemilik / kasir dari environment atau fallback */
export const OWNER_NAME = process.env.NEXT_PUBLIC_OWNER_NAME || "KHK POS";

/** Default jatuh tempo hutang dalam hari */
export const DEFAULT_DEBT_DAYS = 7;
