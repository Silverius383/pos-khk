import { PrismaClient } from "@prisma/client";
import { generateNextSku } from "../lib/sku";

const prisma = new PrismaClient();

async function main() {
  const products = await prisma.product.findMany({
    where: { sku: null },
    orderBy: { created_at: "asc" },
  });

  if (products.length === 0) {
    console.log("Semua produk sudah memiliki SKU.");
    return;
  }

  let updated = 0;
  for (const p of products) {
    const sku = await generateNextSku(prisma, p.category);
    await prisma.product.update({
      where: { id: p.id },
      data: { sku },
    });
    updated++;
  }

  console.log(`Backfill SKU selesai: ${updated} produk diperbarui.`);
}

main()
  .catch((e) => {
    console.error("Backfill SKU gagal:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
