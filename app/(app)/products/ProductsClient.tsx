// app/products/ProductsClient.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Product, ProductFormData, StockLog } from "@/types";
import { calculateMarginPercent, formatRupiah } from "@/utils/currency";
import {
  formatDateForInput,
  formatDateShort,
  formatDateTime,
  isExpired,
  isNearExpiry,
} from "@/utils/date";
import Modal from "@/components/ui/Modal";
import CategoryDropdown from "@/components/ui/CategoryDropdown";
import Toast from "@/components/ui/Toast";
import {
  ChevronIcon,
  HistoryIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  WarningIcon,
} from "@/components/ui/Icons";

interface ProductsClientProps {
  initialProducts: Product[];
  initialStockLogs: StockLog[];
}

type StatusFilter = "all" | "critical" | "expiring";

const EMPTY_FORM: ProductFormData = {
  name: "",
  category: "",
  buy_price: 0,
  sell_price: 0,
  stock: 0,
  min_stock: 5,
  expired_date: "",
};

function CategoryManagerInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [newCat, setNewCat] = useState("");
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setCategories(d.data);
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(
    () =>
      categories.filter((c) =>
        c.name.toLowerCase().includes(search.toLowerCase())
      ),
    [categories, search]
  );

  const handleAdd = async () => {
    const name = newCat.trim();
    if (!name) return;
    setAdding(true);
    setErr("");
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!data.success) {
        setErr(data.error || "Gagal menambah kategori");
        return;
      }
      setCategories((prev) =>
        [...prev, data.data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewCat("");
      onChange(data.data.name);
      setOpen(false);
    } catch {
      setErr("Gagal menambah kategori");
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (
    e: React.MouseEvent,
    cat: { id: string; name: string }
  ) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/categories/${cat.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!data.success) {
        setErr(data.error || "Gagal menghapus kategori");
        return;
      }
      setCategories((prev) => prev.filter((c) => c.id !== cat.id));
      if (value === cat.name) onChange("");
    } catch {
      setErr("Gagal menghapus kategori");
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        className="cat-dd-btn"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setErr("");
        }}
      >
        <span className={value ? "text-ink" : "text-mut"}>
          {value || "Pilih atau tambah kategori"}
        </span>
        <ChevronIcon
          size={16}
          className={`text-mut transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="mt-2 rounded-2xl border border-line bg-white p-2.5 shadow-lg">
          <input
            type="search"
            className="field-input !min-h-[40px] !text-[14px]"
            placeholder="Cari kategori..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <div className="mt-2 max-h-40 overflow-y-auto divide-y divide-line/60">
            {filtered.length === 0 ? (
              <p className="py-3 text-center text-[12px] text-mut">
                Kategori tidak ditemukan
              </p>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 py-1"
                >
                  <button
                    type="button"
                    className={`cat-dd-opt flex-1 ${
                      value === c.name ? "active" : ""
                    }`}
                    onClick={() => {
                      onChange(c.name);
                      setOpen(false);
                      setSearch("");
                    }}
                  >
                    <span>{c.name}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn !size-9 !min-w-9 text-danger hover:bg-[#FBE7E5]"
                    aria-label={`Hapus kategori ${c.name}`}
                    onClick={(e) => handleDelete(e, c)}
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="mt-2 flex gap-1.5 border-t border-line pt-2">
            <input
              type="text"
              className="field-input !min-h-[40px] flex-1 !text-[14px]"
              placeholder="Kategori baru..."
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
            />
            <button
              type="button"
              className="btn-ink !min-h-[40px] !rounded-xl px-3 !text-[12px]"
              disabled={adding || !newCat.trim()}
              onClick={handleAdd}
            >
              {adding ? "..." : "Tambah"}
            </button>
          </div>
          {err && <p className="mt-1.5 text-[11.5px] font-semibold text-danger">{err}</p>}
        </div>
      )}
    </div>
  );
}

export default function ProductsClient({
  initialProducts,
  initialStockLogs,
}: ProductsClientProps) {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [stockLogs, setStockLogs] = useState<StockLog[]>(initialStockLogs);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logProductFilter, setLogProductFilter] = useState<string | null>(null);
  const [productLogs, setProductLogs] = useState<StockLog[]>([]);
  const [loadingProductLogs, setLoadingProductLogs] = useState(false);

  useEffect(() => {
    if (!logModalOpen || !logProductFilter) {
      setProductLogs([]);
      return;
    }
    let active = true;
    setLoadingProductLogs(true);
    fetch(`/api/products/stock-logs?product_id=${encodeURIComponent(logProductFilter)}&limit=100`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success) setProductLogs(data.data || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingProductLogs(false);
      });
    return () => {
      active = false;
    };
  }, [logModalOpen, logProductFilter]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [catFilter, setCatFilter] = useState("Semua");

  // Product Form Modal
  const [productModalMode, setProductModalMode] = useState<"add" | "edit" | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormData>(EMPTY_FORM);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [productErr, setProductErr] = useState("");

  // Quick Restock Modal
  const [restockProduct, setRestockProduct] = useState<Product | null>(null);
  const [restockMode, setRestockMode] = useState<"tambah" | "koreksi">("tambah");
  const [restockQty, setRestockQty] = useState("10");
  const [restockExp, setRestockExp] = useState("");
  const [koreksiReason, setKoreksiReason] = useState("");
  const [savingRestock, setSavingRestock] = useState(false);
  const [restockErr, setRestockErr] = useState("");

  const [toast, setToast] = useState<{ msg: string; variant?: "lime" | "error" } | null>(null);
  const showToast = (msg: string, variant: "lime" | "error" = "lime") => {
    setToast({ msg, variant });
    setTimeout(() => setToast(null), 3000);
  };

  const health = useMemo(() => {
    let safe = 0;
    let low = 0;
    let out = 0;
    let expSoon = 0;
    for (const p of products) {
      if (p.stock === 0) out++;
      else if (p.stock <= p.min_stock) low++;
      else safe++;

      if (p.stock > 0 && (isExpired(p.expired_date) || isNearExpiry(p.expired_date, 7))) {
        expSoon++;
      }
    }
    const total = Math.max(1, products.length);
    return {
      safe,
      low,
      out,
      expSoon,
      pctSafe: Math.round((safe / total) * 100),
      pctLow: Math.round((low / total) * 100),
      pctOut: Math.max(0, 100 - Math.round((safe / total) * 100) - Math.round((low / total) * 100)),
    };
  }, [products]);

  const categoryOptions = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      const cat = p.category.trim();
      if (!cat || cat.toLowerCase() === "lainnya") continue;
      map[cat] = (map[cat] || 0) + 1;
    }
    return Object.entries(map)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...products]
      .filter((p) => {
        const cat = p.category.trim();
        if (catFilter !== "Semua" && cat !== catFilter) return false;
        if (statusFilter === "critical" && p.stock > p.min_stock) return false;
        if (
          statusFilter === "expiring" &&
          !(isExpired(p.expired_date) || isNearExpiry(p.expired_date, 7))
        ) {
          return false;
        }
        if (!q) return true;
        return `${p.name} ${p.sku ?? ""} ${cat}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aExpUrgent = isExpired(a.expired_date) || isNearExpiry(a.expired_date, 7);
        const bExpUrgent = isExpired(b.expired_date) || isNearExpiry(b.expired_date, 7);
        if (aExpUrgent !== bExpUrgent) return aExpUrgent ? -1 : 1;
        if (aExpUrgent && bExpUrgent && a.expired_date && b.expired_date) {
          const diff = new Date(a.expired_date).getTime() - new Date(b.expired_date).getTime();
          if (diff !== 0) return diff;
        }
        return a.name.localeCompare(b.name, "id");
      });
  }, [products, search, statusFilter, catFilter]);

  const openAddModal = () => {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setConfirmDelete(false);
    setProductErr("");
    setProductModalMode("add");
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      category: p.category,
      buy_price: p.buy_price,
      sell_price: p.sell_price,
      stock: p.stock,
      min_stock: p.min_stock,
      expired_date: p.expired_date ? formatDateForInput(p.expired_date) : "",
    });
    setConfirmDelete(false);
    setProductErr("");
    setProductModalMode("edit");
  };

  const openRestockModal = (p: Product) => {
    setRestockProduct(p);
    setRestockMode("tambah");
    setRestockQty("10");
    setRestockExp(p.expired_date ? formatDateForInput(p.expired_date) : "");
    setKoreksiReason("");
    setRestockErr("");
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || form.sell_price <= 0) {
      setProductErr("Nama produk dan harga jual wajib diisi");
      return;
    }
    if (form.sell_price < form.buy_price) {
      setProductErr("Harga jual tidak boleh lebih rendah dari harga beli");
      return;
    }

    setSavingProduct(true);
    setProductErr("");
    try {
      const url =
        productModalMode === "edit" && editingProduct
          ? `/api/products/${editingProduct.id}`
          : "/api/products";
      const method = productModalMode === "edit" ? "PUT" : "POST";

      const payload =
        productModalMode === "edit"
          ? {
              name: form.name,
              category: form.category,
              buy_price: form.buy_price,
              sell_price: form.sell_price,
              min_stock: form.min_stock,
              expired_date: form.expired_date,
            }
          : form;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!data.success) {
        setProductErr(data.error || "Gagal menyimpan produk");
        return;
      }

      if (productModalMode === "edit" && editingProduct) {
        setProducts((prev) =>
          prev.map((p) => (p.id === editingProduct.id ? data.data : p))
        );
        showToast(`${data.data.name} diperbarui`);
      } else {
        setProducts((prev) => [...prev, data.data]);
        showToast(`${data.data.name} ditambahkan (${data.data.sku || "SKU"})`);
      }
      setProductModalMode(null);
      router.refresh();
    } catch {
      setProductErr("Gagal menghubungi server");
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async () => {
    if (!editingProduct) return;
    setSavingProduct(true);
    setProductErr("");
    try {
      const res = await fetch(`/api/products/${editingProduct.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!data.success) {
        setProductErr(data.error || "Gagal menghapus produk");
        return;
      }
      setProducts((prev) => prev.filter((p) => p.id !== editingProduct.id));
      showToast(`${editingProduct.name} dihapus`);
      setProductModalMode(null);
      router.refresh();
    } catch {
      setProductErr("Gagal menghubungi server");
    } finally {
      setSavingProduct(false);
    }
  };

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockProduct) return;
    const qty = parseInt(restockQty, 10) || 0;
    if (qty <= 0) {
      setRestockErr("Jumlah harus lebih dari 0");
      return;
    }
    if (restockMode === "koreksi" && !koreksiReason.trim()) {
      setRestockErr("Alasan koreksi wajib diisi");
      return;
    }
    if (restockMode === "koreksi" && qty > restockProduct.stock) {
      setRestockErr(`Stok tidak cukup. Stok saat ini: ${restockProduct.stock}`);
      return;
    }

    setSavingRestock(true);
    setRestockErr("");
    try {
      const res = await fetch(`/api/products/${restockProduct.id}/restock`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qty,
          type: restockMode === "koreksi" ? "decrement" : "increment",
          reason: restockMode === "koreksi" ? koreksiReason.trim() : undefined,
          expired_date:
            restockMode === "tambah" ? restockExp || null : undefined,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setRestockErr(data.error || "Gagal memperbarui stok");
        return;
      }

      setProducts((prev) =>
        prev.map((p) => (p.id === restockProduct.id ? data.data : p))
      );
      if (data.log) {
        setStockLogs((prev) => [data.log, ...prev].slice(0, 50));
      }
      showToast(
        restockMode === "koreksi"
          ? `${restockProduct.name} dikurangi ${qty} (sisa ${data.data.stock})`
          : `${restockProduct.name} +${qty} stok (total ${data.data.stock})`
      );
      setRestockProduct(null);
      router.refresh();
    } catch {
      setRestockErr("Gagal menghubungi server");
    } finally {
      setSavingRestock(false);
    }
  };

  const marginPreview = calculateMarginPercent(form.sell_price, form.buy_price);
  const restockDelta = parseInt(restockQty, 10) || 0;
  const restockResult = restockProduct
    ? restockMode === "tambah"
      ? restockProduct.stock + restockDelta
      : Math.max(0, restockProduct.stock - restockDelta)
    : 0;

  return (
    <div className="flex flex-col gap-4 p-4 min-[900px]:h-full min-[900px]:overflow-hidden min-[900px]:p-6">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} />

      {/* Header */}
      <header className="flex flex-none flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[27px] font-bold leading-none text-ink min-[900px]:text-[30px]">
            Produk &amp; Stok
          </h1>
          <p className="money mt-1.5 text-[12px] text-mut">
            {products.length} SKU · {health.low + health.out} perlu restock
          </p>
        </div>

        <div className="flex w-full items-center gap-2.5 min-[900px]:w-auto">
          <div className="input-shell flex-1 min-[900px]:w-[260px] min-[900px]:flex-none">
            <SearchIcon size={17} className="flex-none text-mut" />
            <input
              type="search"
              placeholder="Cari produk atau SKU"
              aria-label="Cari stok produk"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="chip !min-h-[50px]"
            onClick={() => {
              setLogProductFilter(null);
              setLogModalOpen(true);
            }}
            aria-label="Riwayat mutasi stok"
          >
            <HistoryIcon size={17} />
            <span className="hidden min-[900px]:inline">Riwayat stok</span>
          </button>

          <button
            type="button"
            className="btn-lime !min-h-[50px] px-4 !text-[13px]"
            onClick={openAddModal}
            aria-label="Tambah produk"
          >
            <PlusIcon size={17} />
            <span className="hidden min-[900px]:inline">Tambah produk</span>
          </button>
        </div>
      </header>

      {/* Main Responsive Split (12 cols on Tablet/Desktop) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 min-[900px]:grid-cols-12">
        {/* Left Column: Kesehatan Freezer + Filters */}
        <div className="space-y-3 min-[900px]:col-span-4">
          <section className="panel p-4" aria-label="Kesehatan freezer">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-[15px] font-bold text-ink">
                Kesehatan freezer
              </h2>
              <span className="money text-[11.5px] font-semibold text-mut">
                {products.length} SKU
              </span>
            </div>

            <div className="mt-3 flex h-2.5 gap-1 overflow-hidden rounded-full bg-ice" aria-hidden="true">
              {health.safe > 0 && (
                <span className="rounded-full bg-[#2F7A45]" style={{ width: `${health.pctSafe}%` }} />
              )}
              {health.low > 0 && (
                <span className="rounded-full bg-amber" style={{ width: `${health.pctLow}%` }} />
              )}
              {health.out > 0 && (
                <span className="rounded-full bg-danger" style={{ width: `${health.pctOut}%` }} />
              )}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#EAF6EC] px-2 py-2">
                <p className="money font-display text-[17px] font-extrabold text-[#2F7A45]">
                  {health.safe}
                </p>
                <p className="text-[11px] font-semibold text-[#2F7A45]">Aman</p>
              </div>
              <div className="rounded-xl bg-[#FDEFE4] px-2 py-2">
                <p className="money font-display text-[17px] font-extrabold text-amber">
                  {health.low}
                </p>
                <p className="text-[11px] font-semibold text-amber">Tipis</p>
              </div>
              <div className="rounded-xl bg-[#FBE7E5] px-2 py-2">
                <p className="money font-display text-[17px] font-extrabold text-danger">
                  {health.out}
                </p>
                <p className="text-[11px] font-semibold text-danger">Habis</p>
              </div>
            </div>

            {health.expSoon > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#FDEFE4] px-3 py-2 text-[12px] font-semibold text-amber">
                <WarningIcon size={15} className="flex-none" />
                <span>{health.expSoon} produk kedaluwarsa atau exp &le; 7 hari</span>
              </div>
            )}
          </section>

          <section className="panel p-4" aria-label="Filter produk">
            <h2 className="font-display text-[14px] font-bold text-ink">Filter stok</h2>
            <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-label="Filter status produk">
              {(
                [
                  { id: "all", label: "Semua" },
                  { id: "critical", label: "Stok kritis" },
                  { id: "expiring", label: "Kedaluwarsa" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={statusFilter === f.id}
                  className={`chip ${statusFilter === f.id ? "active" : ""}`}
                  onClick={() => setStatusFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <p className="mt-4 font-display text-[13px] font-bold text-ink">Kategori</p>
            <div className="mt-2">
              <CategoryDropdown
                value={catFilter}
                onChange={setCatFilter}
                options={categoryOptions}
                totalCount={products.length}
              />
            </div>
          </section>
        </div>

        {/* Right Column: Product Stock List */}
        <section
          className="panel flex min-h-0 flex-col overflow-hidden min-[900px]:col-span-8"
          aria-label="Daftar produk"
        >
          <div className="flex flex-none items-center justify-between border-b border-line px-4 py-3">
            <h2 className="font-display text-[15px] font-bold text-ink">Daftar stok</h2>
            <span className="text-[11.5px] text-mut">
              Ketuk nama untuk edit · + untuk restock
            </span>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="p-8 text-center">
                <p className="font-display text-[15px] font-bold text-ink">
                  Belum ada produk di filter ini
                </p>
                <p className="mt-1 text-[12.5px] text-mut">
                  Coba ubah filter atau tambah produk baru.
                </p>
                <button type="button" className="btn-lime mt-4 !min-h-[44px]" onClick={openAddModal}>
                  <PlusIcon size={16} /> Tambah produk
                </button>
              </div>
            ) : (
              filteredProducts.map((p) => {
                const expired = isExpired(p.expired_date);
                const nearExp = isNearExpiry(p.expired_date, 7);

                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ice/50"
                  >
                    <button
                      type="button"
                      onClick={() => openEditModal(p)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="font-display text-[14px] font-bold text-ink">
                          {p.name}
                        </span>
                        {p.sku && (
                          <span className="rounded-md bg-ice px-1.5 py-0.5 text-[10.5px] font-semibold text-mut">
                            {p.sku}
                          </span>
                        )}
                      </span>

                      <span className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-mut">
                        <span>{p.category || "Tanpa kategori"}</span>
                        <span>·</span>
                        <span className="money font-semibold text-ink">
                          {formatRupiah(p.sell_price)}
                        </span>
                        {p.expired_date && (
                          <>
                            <span>·</span>
                            <span
                              className={
                                expired
                                  ? "font-bold text-danger"
                                  : nearExp
                                  ? "font-bold text-amber"
                                  : "text-mut"
                              }
                            >
                              {expired ? "Exp lewat " : "Exp "}
                              {formatDateShort(p.expired_date)}
                            </span>
                          </>
                        )}
                      </span>
                    </button>

                    <div className="flex flex-none items-center gap-2.5">
                      {p.stock === 0 ? (
                        <span className="rounded-full bg-[#FBE7E5] px-2.5 py-1 text-[11px] font-bold text-danger">
                          Habis
                        </span>
                      ) : p.stock <= p.min_stock ? (
                        <span className="money rounded-full bg-[#FDEFE4] px-2.5 py-1 text-[11px] font-bold text-amber">
                          Sisa {p.stock}
                        </span>
                      ) : (
                        <span className="money rounded-full bg-[#EAF6EC] px-2.5 py-1 text-[11px] font-bold text-[#2F7A45]">
                          {p.stock}
                        </span>
                      )}

                      <button
                        type="button"
                        className="icon-btn !bg-lime text-ink hover:!bg-lime-hover"
                        onClick={() => openRestockModal(p)}
                        aria-label={`Restock ${p.name}`}
                      >
                        <PlusIcon size={18} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Add / Edit Product Modal */}
      {productModalMode && (
        <Modal
          title={productModalMode === "add" ? "Tambah Produk" : "Edit Produk"}
          subtitle={
            productModalMode === "edit" && editingProduct
              ? editingProduct.name
              : "Isi detail produk baru"
          }
          onClose={() => setProductModalMode(null)}
          large
          footer={
            <div className="flex w-full items-center justify-between gap-2">
              {productModalMode === "edit" && editingProduct ? (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-ink !min-h-[44px] !bg-danger px-3 !text-[12px]"
                      onClick={handleDeleteProduct}
                      disabled={savingProduct}
                    >
                      Ya, hapus
                    </button>
                    <button
                      type="button"
                      className="chip !min-h-[44px]"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Batal hapus
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="chip !border-danger/30 !text-danger"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <TrashIcon size={15} /> Hapus
                  </button>
                )
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="chip"
                  onClick={() => setProductModalMode(null)}
                  disabled={savingProduct}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form="product-form"
                  className="btn-lime !min-h-[44px]"
                  disabled={savingProduct}
                >
                  {savingProduct ? "Menyimpan..." : "Simpan produk"}
                </button>
              </div>
            </div>
          }
        >
          <form id="product-form" onSubmit={handleSaveProduct} className="space-y-3.5">
            {productErr && (
              <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
                {productErr}
              </div>
            )}

            <div>
              <label htmlFor="prod-name" className="block text-[12px] font-semibold text-mut">
                Nama produk *
              </label>
              <input
                id="prod-name"
                type="text"
                required
                className="field-input mt-1"
                placeholder="Contoh: Nugget Ayam Fiesta 500 g"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-2">
              <div>
                <p className="mb-1 text-[12px] font-semibold text-mut">Kategori</p>
                <CategoryManagerInput
                  value={form.category}
                  onChange={(category) => setForm((f) => ({ ...f, category }))}
                />
              </div>

              <div>
                <label htmlFor="prod-sku" className="block text-[12px] font-semibold text-mut">
                  Kode SKU (otomatis)
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  disabled
                  className="field-input mt-1"
                  value={
                    productModalMode === "edit" && editingProduct?.sku
                      ? editingProduct.sku
                      : "Otomatis saat disimpan"
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="prod-buy" className="block text-[12px] font-semibold text-mut">
                  Harga beli
                </label>
                <input
                  id="prod-buy"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className="field-input money mt-1 font-semibold"
                  value={form.buy_price || ""}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, buy_price: parseInt(e.target.value, 10) || 0 }))
                  }
                />
              </div>
              <div>
                <label htmlFor="prod-sell" className="block text-[12px] font-semibold text-mut">
                  Harga jual *
                </label>
                <input
                  id="prod-sell"
                  type="number"
                  min={1}
                  required
                  inputMode="numeric"
                  className="field-input money mt-1 font-semibold"
                  value={form.sell_price || ""}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, sell_price: parseInt(e.target.value, 10) || 0 }))
                  }
                />
              </div>
            </div>

            {form.sell_price > 0 && (
              <div className="flex items-center justify-between rounded-xl bg-ice px-3 py-2 text-[12px]">
                <span className="text-mut">Perkiraan margin</span>
                <span
                  className={`money font-bold ${
                    marginPreview >= 0 ? "text-[#2F7A45]" : "text-danger"
                  }`}
                >
                  {marginPreview}% ({formatRupiah(form.sell_price - form.buy_price)})
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="prod-stock" className="block text-[12px] font-semibold text-mut">
                  Stok
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  disabled={productModalMode === "edit"}
                  className="field-input money mt-1 font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                  value={form.stock}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, stock: parseInt(e.target.value, 10) || 0 }))
                  }
                />
                {productModalMode === "edit" && (
                  <p className="mt-1 text-[10.5px] text-mut">
                    Ubah lewat Restock/Koreksi
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="prod-min" className="block text-[12px] font-semibold text-mut">
                  Min stok
                </label>
                <input
                  id="prod-min"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  className="field-input money mt-1 font-semibold"
                  value={form.min_stock}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, min_stock: parseInt(e.target.value, 10) || 0 }))
                  }
                />
              </div>
              <div>
                <label htmlFor="prod-exp" className="block text-[12px] font-semibold text-mut">
                  Exp
                </label>
                <input
                  id="prod-exp"
                  type="date"
                  className="field-input mt-1 !px-2 !text-[14px]"
                  value={form.expired_date}
                  onChange={(e) => setForm((f) => ({ ...f, expired_date: e.target.value }))}
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {/* Quick Restock / Correction Modal */}
      {restockProduct && (
        <Modal
          title="Restock Cepat"
          subtitle={restockProduct.name}
          onClose={() => setRestockProduct(null)}
          footer={
            <>
              <button
                type="button"
                className="chip"
                onClick={() => setRestockProduct(null)}
                disabled={savingRestock}
              >
                Batal
              </button>
              <button
                type="submit"
                form="restock-form"
                className="btn-lime !min-h-[44px]"
                disabled={savingRestock}
              >
                {savingRestock ? "Menyimpan..." : "Simpan stok"}
              </button>
            </>
          }
        >
          <form id="restock-form" onSubmit={handleSubmitRestock} className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-ice px-3.5 py-2.5 text-[13px]">
              <span className="text-mut">Stok saat ini</span>
              <span className="money font-bold text-ink">{restockProduct.stock}</span>
            </div>

            <div className="seg-buyer !grid-cols-2" role="group" aria-label="Mode stok">
              <button
                type="button"
                className={restockMode === "tambah" ? "active" : ""}
                onClick={() => {
                  setRestockMode("tambah");
                  setRestockQty("10");
                  setRestockErr("");
                }}
              >
                Tambah stok
              </button>
              <button
                type="button"
                className={restockMode === "koreksi" ? "active" : ""}
                onClick={() => {
                  setRestockMode("koreksi");
                  setRestockQty("1");
                  setRestockErr("");
                }}
              >
                Koreksi stok
              </button>
            </div>

            {restockErr && (
              <div role="alert" className="rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12.5px] font-semibold text-danger">
                {restockErr}
              </div>
            )}

            {restockMode === "tambah" && (
              <div className="flex flex-wrap gap-2">
                {[1, 5, 10, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`preset-chip ${restockQty === String(n) ? "active" : ""}`}
                    onClick={() => setRestockQty(String(n))}
                  >
                    +{n}
                  </button>
                ))}
              </div>
            )}

            <div>
              <label htmlFor="restock-qty" className="block text-[12px] font-semibold text-mut">
                {restockMode === "tambah" ? "Jumlah masuk" : "Jumlah dikurangi"}
              </label>
              <input
                id="restock-qty"
                type="number"
                min={1}
                inputMode="numeric"
                className="field-input money mt-1 font-bold"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
              />
            </div>

            {restockMode === "tambah" ? (
              <div>
                <label htmlFor="restock-exp" className="block text-[12px] font-semibold text-mut">
                  Tanggal kedaluwarsa (opsional)
                </label>
                <input
                  id="restock-exp"
                  type="date"
                  className="field-input mt-1"
                  value={restockExp}
                  onChange={(e) => setRestockExp(e.target.value)}
                />
              </div>
            ) : (
              <div>
                <label htmlFor="koreksi-reason" className="block text-[12px] font-semibold text-mut">
                  Alasan koreksi *
                </label>
                <input
                  id="koreksi-reason"
                  type="text"
                  required
                  className="field-input mt-1"
                  placeholder="Contoh: Kemasan rusak / kadaluarsa / selisih hitung"
                  value={koreksiReason}
                  onChange={(e) => setKoreksiReason(e.target.value)}
                />
              </div>
            )}

            <div className="flex items-center justify-between rounded-2xl bg-[#EAF6EC] px-3.5 py-2.5 text-[13px] font-semibold text-[#2F7A45]">
              <span>Stok akhir</span>
              <span className="money font-bold">{restockResult}</span>
            </div>

            <button
              type="button"
              className="text-[12px] font-semibold text-blue hover:underline"
              onClick={() => {
                const pid = restockProduct.id;
                setRestockProduct(null);
                setLogProductFilter(pid);
                setLogModalOpen(true);
              }}
            >
              Lihat riwayat mutasi produk ini
            </button>
          </form>
        </Modal>
      )}

      {/* Modal Riwayat Mutasi Stok */}
      {logModalOpen && (
        <Modal
          title="Riwayat Mutasi Stok"
          subtitle={
            logProductFilter
              ? products.find((p) => p.id === logProductFilter)?.name || "Produk terpilih"
              : "50 mutasi restock & koreksi terbaru"
          }
          large
          onClose={() => setLogModalOpen(false)}
          footer={
            <button
              type="button"
              className="btn-lime !min-h-[44px]"
              onClick={() => setLogModalOpen(false)}
            >
              Tutup
            </button>
          }
        >
          <div className="space-y-3">
            {logProductFilter && (
              <div className="flex items-center justify-between rounded-xl bg-ice px-3 py-2 text-[12px]">
                <span className="font-semibold text-ink">
                  Filter:{" "}
                  {products.find((p) => p.id === logProductFilter)?.name || "Produk"}
                </span>
                <button
                  type="button"
                  className="font-bold text-blue hover:underline"
                  onClick={() => setLogProductFilter(null)}
                >
                  Tampilkan semua
                </button>
              </div>
            )}

            {(() => {
              if (logProductFilter && loadingProductLogs) {
                return (
                  <p className="py-8 text-center text-[12.5px] text-mut">
                    Memuat riwayat produk...
                  </p>
                );
              }
              const filteredLogs = logProductFilter ? productLogs : stockLogs;
              if (filteredLogs.length === 0) {
                return (
                  <p className="py-8 text-center text-[12.5px] text-mut">
                    Belum ada riwayat mutasi stok tercatat.
                  </p>
                );
              }
              return (
                <div className="max-h-[380px] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
                  {filteredLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[12.5px]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">
                          {log.product_name}
                        </p>
                        <p className="text-[11px] text-mut">
                          {log.reason} · {formatDateTime(log.created_at)}
                        </p>
                      </div>
                      <div className="flex-none text-right">
                        <span
                          className={`money block font-bold ${
                            log.delta >= 0 ? "text-[#2F7A45]" : "text-danger"
                          }`}
                        >
                          {log.delta >= 0 ? `+${log.delta}` : log.delta}
                        </span>
                        <span className="money text-[11px] text-mut">
                          Sisa {log.stock_after}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        </Modal>
      )}
    </div>
  );
}
