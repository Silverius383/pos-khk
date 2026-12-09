// app/transactions/TransactionsClient.tsx
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BuyerType,
  CartItem,
  DiscountType,
  PaymentMethod,
  Product,
  Transaction,
} from "@/types";
import {
  calculateDiscountAmount,
  calculateFinalPrice,
  formatRupiah,
} from "@/utils/currency";
import { formatDateForInput } from "@/utils/date";
import { generateQrisString } from "@/utils/qris";
import { printViaRawBT } from "@/utils/printReceipt";
import { buildWhatsAppUrl, formatReceiptForWhatsApp } from "@/utils/whatsappReceipt";
import { BUYER_TYPES, DEFAULT_DEBT_DAYS } from "@/lib/constants";
import Modal from "@/components/ui/Modal";
import CategoryDropdown from "@/components/ui/CategoryDropdown";
import Toast from "@/components/ui/Toast";
import {
  ArrowRightIcon,
  CashIcon,
  CheckIcon,
  CopyIcon,
  DebtIcon,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  QrIcon,
  SearchIcon,
  ShareIcon,
  TagIcon,
  TransferIcon,
  TrashIcon,
  TruckIcon,
} from "@/components/ui/Icons";

interface TransactionsClientProps {
  initialProducts: Product[];
  initialBuyerNames: string[];
}

type CheckoutMode = PaymentMethod | "hutang";

const GOSEND_ID = "__gosend__";

function getDefaultDueDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + DEFAULT_DEBT_DAYS);
  return formatDateForInput(d);
}

function buildCashPresets(total: number): number[] {
  if (total <= 0) return [];
  const roundUp = (amt: number, step: number) => Math.ceil(amt / step) * step;
  const bases = [10000, 20000, 50000, 100000, 200000, 500000];
  return [
    total,
    roundUp(total, 5000),
    roundUp(total, 10000),
    ...bases.filter((b) => b > total),
  ]
    .filter((v, idx, arr) => v >= total && arr.indexOf(v) === idx)
    .sort((a, b) => a - b)
    .slice(0, 4);
}

export default function TransactionsClient({
  initialProducts,
  initialBuyerNames,
}: TransactionsClientProps) {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [buyerNames, setBuyerNames] = useState<string[]>(initialBuyerNames);
  const [buyerFocused, setBuyerFocused] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Semua");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [buyerType, setBuyerType] = useState<BuyerType>("walk_in");
  const [buyerName, setBuyerName] = useState("");
  const [checkoutMode, setCheckoutMode] = useState<CheckoutMode>("tunai");
  const [cashInput, setCashInput] = useState("");
  const [dueDateInput, setDueDateInput] = useState(getDefaultDueDateStr);

  // Mobile sheet & modals
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [gosendModalOpen, setGosendModalOpen] = useState(false);
  const [discountItemId, setDiscountItemId] = useState<string | null>(null);

  // QRIS live state
  const [qrisDataUrl, setQrisDataUrl] = useState<string | null>(null);
  const [qrisNotified, setQrisNotified] = useState(false);
  const [qrisPollingStart, setQrisPollingStart] = useState<string | null>(null);

  // Checkout state
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [successTx, setSuccessTx] = useState<Transaction | null>(null);
  const [toast, setToast] = useState<{ msg: string; variant?: "lime" | "error" } | null>(null);
  const doneBtnRef = useRef<HTMLButtonElement>(null);

  const showToast = useCallback((msg: string, variant: "lime" | "error" = "lime") => {
    setToast({ msg, variant });
    setTimeout(() => setToast(null), 3000);
  }, []);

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
    return products
      .filter((p) => {
        const cat = p.category.trim();
        const matchCat = category === "Semua" || cat === category;
        if (!matchCat) return false;
        if (!q) return true;
        return `${p.name} ${p.sku ?? ""} ${cat}`.toLowerCase().includes(q);
      })
      .sort((a, b) => a.name.localeCompare(b.name, "id"));
  }, [products, search, category]);

  const cartStats = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    let discountTotal = 0;
    let totalFinal = 0;
    for (const item of cart) {
      count += item.quantity;
      subtotal += item.sell_price * item.quantity;
      discountTotal += item.discount_amount * item.quantity;
      totalFinal += item.final_price * item.quantity;
    }
    return { count, subtotal, discountTotal, totalFinal };
  }, [cart]);

  const cashAmount = parseInt(cashInput.replace(/\D/g, ""), 10) || 0;
  const cashPresets = useMemo(
    () => buildCashPresets(cartStats.totalFinal),
    [cartStats.totalFinal]
  );

  const isPayReady =
    cart.length > 0 &&
    cartStats.totalFinal > 0 &&
    (checkoutMode !== "tunai" || cashAmount >= cartStats.totalFinal);

  // Dynamic QRIS generation + webhook polling
  useEffect(() => {
    if (checkoutMode !== "qris" || cartStats.totalFinal <= 0) {
      setQrisDataUrl(null);
      setQrisNotified(false);
      setQrisPollingStart(null);
      return;
    }

    const startTime = new Date().toISOString();
    setQrisPollingStart(startTime);
    setQrisNotified(false);

    const base = process.env.NEXT_PUBLIC_QRIS_BASE_STRING;
    if (base) {
      import("qrcode")
        .then((QRCode) => {
          const dynamicStr = generateQrisString(base, cartStats.totalFinal);
          return QRCode.toDataURL(dynamicStr, {
            errorCorrectionLevel: "M",
            width: 240,
            margin: 2,
          });
        })
        .then((url) => setQrisDataUrl(url))
        .catch(() => setQrisDataUrl(null));
    } else {
      setQrisDataUrl(null);
    }
  }, [checkoutMode, cartStats.totalFinal]);

  useEffect(() => {
    if (checkoutMode !== "qris" || !qrisPollingStart || qrisNotified || cart.length === 0) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/qris-notify?after=${encodeURIComponent(qrisPollingStart)}`
        );
        const data = await res.json();
        if (data.found) {
          setQrisNotified(true);
          showToast("Notifikasi QRIS masuk diterima");
        }
      } catch {
        // Silent retry on next poll
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [checkoutMode, qrisPollingStart, qrisNotified, cart.length, showToast]);

  // Defer focus on success overlay button so Enter key doesn't immediately dismiss it
  useEffect(() => {
    if (!successTx) return;
    const t = setTimeout(() => {
      doneBtnRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [successTx]);

  // Cart manipulation
  const addProductToCart = (p: Product) => {
    if (p.stock <= 0) return;
    setCheckoutError("");
    setCart((prev) => {
      const existing = prev.find((i) => i.product_id === p.id);
      if (existing) {
        if (existing.quantity >= p.stock) {
          showToast(`Stok ${p.name} maksimal ${p.stock}`, "error");
          return prev;
        }
        return prev.map((i) =>
          i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          product_id: p.id,
          product_name: p.name,
          sell_price: p.sell_price,
          buy_price: p.buy_price,
          quantity: 1,
          max_qty: p.stock,
          discount_type: "none",
          discount_value: 0,
          discount_amount: 0,
          final_price: p.sell_price,
        },
      ];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product_id !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (item.product_id !== GOSEND_ID && nextQty > item.max_qty) {
            showToast(`Stok ${item.product_name} maksimal ${item.max_qty}`, "error");
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const upsertGoSend = (fee: number) => {
    setCart((prev) => {
      const rest = prev.filter((i) => i.product_id !== GOSEND_ID);
      return [
        ...rest,
        {
          product_id: GOSEND_ID,
          product_name: "GoSend",
          sell_price: fee,
          buy_price: 0,
          quantity: 1,
          max_qty: 1,
          discount_type: "none",
          discount_value: 0,
          discount_amount: 0,
          final_price: fee,
        },
      ];
    });
    setGosendModalOpen(false);
    showToast(`GoSend ${formatRupiah(fee)} ditambahkan`);
  };

  const applyItemDiscount = (
    productId: string,
    type: DiscountType,
    value: number
  ) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.product_id !== productId) return item;
        const discountAmount = calculateDiscountAmount(item.sell_price, type, value);
        const finalPrice = calculateFinalPrice(item.sell_price, type, value);
        return {
          ...item,
          discount_type: type,
          discount_value: type === "none" ? 0 : value,
          discount_amount: discountAmount,
          final_price: finalPrice,
        };
      })
    );
    setDiscountItemId(null);
  };

  const clearCart = () => {
    setCart([]);
    setCashInput("");
    setBuyerName("");
    setBuyerType("walk_in");
    setCheckoutMode("tunai");
    setDueDateInput(getDefaultDueDateStr());
    setCheckoutError("");
    setMobileSheetOpen(false);
  };

  const submitCheckout = useCallback(
    async (forceExactCash = false) => {
      if (submitting || cart.length === 0) return;

      const isDebt = checkoutMode === "hutang";
      const resolvedMethod: PaymentMethod = isDebt ? "tunai" : checkoutMode;
      const resolvedCash =
        resolvedMethod === "tunai" && !isDebt
          ? forceExactCash && cashAmount === 0
            ? cartStats.totalFinal
            : cashAmount
          : undefined;

      if (!isDebt && resolvedMethod === "tunai" && (resolvedCash ?? 0) < cartStats.totalFinal) {
        setCheckoutError("Uang diterima masih kurang dari total tagihan");
        return;
      }

      if ((isDebt || buyerType !== "walk_in") && !buyerName.trim()) {
        setCheckoutError("Isi nama pembeli untuk pencatatan transaksi");
        return;
      }

      setSubmitting(true);
      setCheckoutError("");

      try {
        const res = await fetch("/api/transactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: cart.map((i) => ({
              product_id: i.product_id,
              quantity: i.quantity,
              sell_price: i.sell_price,
              discount_type: i.discount_type,
              discount_value: i.discount_value,
            })),
            payment_method: resolvedMethod,
            cash_received: !isDebt && resolvedMethod === "tunai" ? resolvedCash : undefined,
            payment_status: isDebt ? "pending" : "paid",
            buyer_type: buyerType,
            buyer_name: buyerName.trim() || undefined,
            due_date: isDebt && dueDateInput ? dueDateInput : undefined,
          }),
        });

        const data = await res.json();
        if (!data.success) {
          setCheckoutError(data.error || "Gagal menyimpan transaksi");
          return;
        }

        const soldMap = new Map(
          cart
            .filter((i) => i.product_id !== GOSEND_ID)
            .map((i) => [i.product_id, i.quantity])
        );
        setProducts((prev) =>
          prev.map((p) => {
            const sold = soldMap.get(p.id);
            return sold ? { ...p, stock: Math.max(0, p.stock - sold) } : p;
          })
        );

        const savedBuyer = buyerName.trim();
        if (savedBuyer) {
          setBuyerNames((prev) => {
            if (prev.some((n) => n.toLowerCase() === savedBuyer.toLowerCase())) return prev;
            return [...prev, savedBuyer].sort((a, b) => a.localeCompare(b, "id"));
          });
        }

        setSuccessTx(data.data);
        setCart([]);
        setCashInput("");
        setBuyerName("");
        setBuyerType("walk_in");
        setCheckoutMode("tunai");
        setDueDateInput(getDefaultDueDateStr());
        setMobileSheetOpen(false);
        router.refresh();
      } catch {
        setCheckoutError("Gagal menghubungi server");
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitting,
      cart,
      checkoutMode,
      cashAmount,
      cartStats.totalFinal,
      buyerType,
      buyerName,
      dueDateInput,
      router,
    ]
  );

  // Global keyboard shortcuts (Escape & Desktop neutral Enter)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (gosendModalOpen || discountItemId) return; // handled by Modal
        if (successTx) {
          setSuccessTx(null);
          return;
        }
        if (mobileSheetOpen) {
          setMobileSheetOpen(false);
        }
        return;
      }

      if (e.key === "Enter" && window.innerWidth >= 900) {
        if (gosendModalOpen || discountItemId || successTx) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag && ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(tag)) return;
        if (cart.length === 0) return;
        if (checkoutMode === "tunai" || isPayReady) {
          e.preventDefault();
          submitCheckout(true);
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [
    gosendModalOpen,
    discountItemId,
    successTx,
    mobileSheetOpen,
    cart.length,
    checkoutMode,
    isPayReady,
    submitCheckout,
  ]);

  const showBuyerNameInput = buyerType !== "walk_in" || checkoutMode === "hutang";
  const discountTarget = discountItemId
    ? cart.find((i) => i.product_id === discountItemId) ?? null
    : null;

  const renderCartInner = (scope: "mobile" | "desktop") => (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
        {/* Tipe Pembeli */}
        <div className="seg-buyer" role="group" aria-label="Tipe pembeli">
          {BUYER_TYPES.map((b) => (
            <button
              key={b.value}
              type="button"
              className={buyerType === b.value ? "active" : ""}
              onClick={() => setBuyerType(b.value)}
            >
              {b.shortLabel}
            </button>
          ))}
        </div>

        {showBuyerNameInput && (
          <div className="relative mt-2.5">
            <label
              htmlFor={`${scope}-buyer-name`}
              className="block text-[11px] font-semibold text-mut"
            >
              Nama pembeli {checkoutMode === "hutang" ? "*" : ""}
            </label>
            <input
              id={`${scope}-buyer-name`}
              type="text"
              autoComplete="off"
              className="field-input mt-1"
              placeholder="Contoh: Kafe Senja / Ibu Rina"
              value={buyerName}
              onFocus={() => setBuyerFocused(true)}
              onBlur={() => setTimeout(() => setBuyerFocused(false), 120)}
              onChange={(e) => {
                setBuyerName(e.target.value);
                setBuyerFocused(true);
                setCheckoutError("");
              }}
            />
            {buyerFocused &&
              (() => {
                const q = buyerName.trim().toLowerCase();
                const matches = buyerNames
                  .filter((n) => (!q ? true : n.toLowerCase().includes(q) && n.toLowerCase() !== q))
                  .slice(0, 6);
                if (matches.length === 0) return null;
                return (
                  <div
                    role="listbox"
                    aria-label="Saran nama pembeli"
                    className="absolute z-30 mt-1 max-h-[180px] w-full overflow-y-auto rounded-2xl border border-line bg-white p-1 shadow-lg"
                  >
                    {matches.map((name) => (
                      <button
                        key={name}
                        type="button"
                        className="flex min-h-[38px] w-full items-center rounded-xl px-3 text-left text-[12.5px] font-semibold text-ink hover:bg-ice"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setBuyerName(name);
                          setBuyerFocused(false);
                          setCheckoutError("");
                        }}
                      >
                        <span className="truncate">{name}</span>
                      </button>
                    ))}
                  </div>
                );
              })()}
          </div>
        )}

        {/* Cart Items */}
        <div className="mt-3 divide-y divide-line">
          {cart.length === 0 ? (
            <div className="py-8 text-center">
              <p className="font-display text-[15px] font-bold text-ink">Keranjang kosong</p>
              <p className="mt-1 text-[12px] text-mut">
                Ketuk produk di sebelah untuk mulai mencatat pesanan.
              </p>
            </div>
          ) : (
            cart.map((item) => {
              const isGosend = item.product_id === GOSEND_ID;
              const discLabel =
                item.discount_type === "percent"
                  ? `Diskon ${item.discount_value}%`
                  : item.discount_type === "nominal"
                  ? `Diskon ${formatRupiah(item.discount_value)}`
                  : "";

              return (
                <div key={item.product_id} className="flex items-center gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-ink">
                      {isGosend ? "GoSend (Ongkir)" : item.product_name}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="money text-[11.5px] font-semibold text-mut">
                        {formatRupiah(item.final_price)}
                      </span>
                      {item.discount_amount > 0 && (
                        <>
                          <span className="money text-[10.5px] text-mut line-through">
                            {formatRupiah(item.sell_price)}
                          </span>
                          <span className="rounded-full bg-[#FBE7E5] px-2 py-0.5 text-[10px] font-bold text-danger">
                            {discLabel}
                          </span>
                        </>
                      )}
                      {!isGosend && (
                        <button
                          type="button"
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md bg-ice px-2 text-[10.5px] font-bold text-ink hover:bg-line"
                          onClick={() => setDiscountItemId(item.product_id)}
                        >
                          <TagIcon size={11} />
                          {item.discount_amount > 0 ? "Ubah diskon" : "Diskon"}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="stepper">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.product_id, -1)}
                      aria-label={`Kurangi ${item.product_name}`}
                    >
                      <MinusIcon size={15} />
                    </button>
                    <span>{item.quantity}</span>
                    {isGosend ? (
                      <button
                        type="button"
                        onClick={() => setGosendModalOpen(true)}
                        aria-label="Ubah tarif GoSend"
                      >
                        <PlusIcon size={15} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.product_id, 1)}
                        disabled={item.quantity >= item.max_qty}
                        aria-label={`Tambah ${item.product_name}`}
                      >
                        <PlusIcon size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Shortcut buttons on mobile sheet */}
        {scope === "mobile" && (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#C6D5D8] text-[12px] font-semibold text-mut"
              onClick={() => setMobileSheetOpen(false)}
            >
              <PlusIcon size={15} /> Tambah produk
            </button>
            <button
              type="button"
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#F3C8B2] bg-[#FFF4EE] text-[12px] font-semibold text-[#9A3412]"
              onClick={() => setGosendModalOpen(true)}
            >
              + GoSend
            </button>
          </div>
        )}

        {/* Payment Method */}
        {cart.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-semibold text-mut">Metode bayar</p>
            <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Pilih metode pembayaran">
              <button
                type="button"
                className={`pay-method ${checkoutMode === "tunai" ? "active" : ""}`}
                onClick={() => {
                  setCheckoutMode("tunai");
                  setCheckoutError("");
                }}
              >
                <CashIcon size={18} />
                <span>Tunai</span>
              </button>
              <button
                type="button"
                className={`pay-method ${checkoutMode === "qris" ? "active" : ""}`}
                onClick={() => {
                  setCheckoutMode("qris");
                  setCheckoutError("");
                }}
              >
                <QrIcon size={18} />
                <span>QRIS</span>
              </button>
              <button
                type="button"
                className={`pay-method ${checkoutMode === "transfer" ? "active" : ""}`}
                onClick={() => {
                  setCheckoutMode("transfer");
                  setCheckoutError("");
                }}
              >
                <TransferIcon size={18} />
                <span>Transfer</span>
              </button>
              <button
                type="button"
                className={`pay-method ${checkoutMode === "hutang" ? "active" : ""}`}
                onClick={() => {
                  setCheckoutMode("hutang");
                  setCheckoutError("");
                }}
              >
                <DebtIcon size={18} />
                <span>Hutang</span>
              </button>
            </div>

            {/* Inline Payment Detail */}
            <div className="mt-3">
              {checkoutMode === "tunai" && (
                <div className="rounded-2xl border border-line bg-[#F6FAFA] p-3">
                  <label
                    htmlFor={`${scope}-cash-input`}
                    className="block text-[11px] font-semibold text-mut"
                  >
                    Uang diterima (Tunai)
                  </label>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {cashPresets.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className={`preset-chip ${cashAmount === amt ? "active" : ""}`}
                        onClick={() => {
                          setCashInput(amt.toLocaleString("id-ID"));
                          setCheckoutError("");
                        }}
                      >
                        {amt === cartStats.totalFinal ? "Pas" : formatRupiah(amt)}
                      </button>
                    ))}
                  </div>
                  <div className="relative mt-2">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] font-bold text-mut">
                      Rp
                    </span>
                    <input
                      id={`${scope}-cash-input`}
                      type="text"
                      inputMode="numeric"
                      className="field-input money pl-9 text-right font-bold"
                      placeholder="Masukkan uang diterima"
                      value={cashInput}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, "");
                        setCashInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "");
                        setCheckoutError("");
                      }}
                    />
                  </div>
                  <div className="mt-2">
                    {!cashAmount ? (
                      <p className="text-[11px] text-mut">
                        Ketuk <b>Pas</b> atau masukkan nominal uang diterima.
                      </p>
                    ) : cashAmount >= cartStats.totalFinal ? (
                      <div className="flex items-center justify-between rounded-xl bg-[#EAF6EC] px-3 py-2 text-[12px] font-bold text-[#2F7A45]">
                        <span>Kembalian</span>
                        <span className="money">
                          {formatRupiah(cashAmount - cartStats.totalFinal)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12px] font-bold text-danger">
                        <span>Kurang</span>
                        <span className="money">
                          {formatRupiah(cartStats.totalFinal - cashAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {checkoutMode === "qris" && (
                <div className="rounded-2xl border border-line bg-[#F6FAFA] p-3 text-center">
                  <div className="mx-auto grid size-[132px] place-items-center overflow-hidden rounded-xl border border-line bg-white p-1.5">
                    {qrisDataUrl ? (
                      <img
                        src={qrisDataUrl}
                        alt="Kode QRIS pembayaran"
                        className="size-full object-contain"
                      />
                    ) : (
                      <img
                        src="/qris-static.jpg"
                        alt="Kode QRIS statis"
                        className="size-full object-contain"
                      />
                    )}
                  </div>
                  <p className="money mt-2 font-display text-[16px] font-extrabold text-ink">
                    {formatRupiah(cartStats.totalFinal)}
                  </p>
                  {qrisNotified ? (
                    <p className="mt-1.5 rounded-xl bg-[#EAF6EC] px-3 py-2 text-[11.5px] font-bold text-[#2F7A45]">
                      Pembayaran QRIS masuk terdeteksi
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-mut">
                      Menunggu pembayaran QRIS atau klik Bayar setelah selesai scan.
                    </p>
                  )}
                </div>
              )}

              {checkoutMode === "transfer" && (
                <div className="rounded-xl border border-[#C6DCE3] bg-[#EFF7F9] px-3 py-2.5 text-[11.5px] font-semibold text-[#0C4A5E]">
                  Pastikan bukti transfer bank sudah diterima sebelum menekan Bayar.
                </div>
              )}

              {checkoutMode === "hutang" && (
                <div className="space-y-2.5 rounded-xl border border-[#F3D5B5] bg-[#FEF3E6] p-3">
                  <p className="text-[11.5px] font-semibold text-[#7A4106]">
                    Stok langsung dikurangi. Nota ini otomatis masuk ke daftar Hutang pelanggan.
                  </p>
                  <div>
                    <label
                      htmlFor={`${scope}-due-date`}
                      className="block text-[11px] font-semibold text-[#7A4106]"
                    >
                      Jatuh tempo (opsional)
                    </label>
                    <input
                      id={`${scope}-due-date`}
                      type="date"
                      className="field-input mt-1 bg-white"
                      value={dueDateInput}
                      onChange={(e) => setDueDateInput(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {checkoutError && (
          <div
            role="alert"
            className="mt-3 rounded-xl bg-[#FBE7E5] px-3 py-2 text-[12px] font-semibold text-danger"
          >
            {checkoutError}
          </div>
        )}
      </div>

      {/* Footer Checkout */}
      <div className="flex-none border-t border-line bg-white px-5 pb-5 pt-3">
        <div className="flex items-center justify-between text-[11.5px] text-mut">
          <span>Subtotal</span>
          <span className="money">{formatRupiah(cartStats.subtotal)}</span>
        </div>
        {cartStats.discountTotal > 0 && (
          <div className="mt-0.5 flex items-center justify-between text-[11.5px] font-semibold text-danger">
            <span>Diskon</span>
            <span className="money">- {formatRupiah(cartStats.discountTotal)}</span>
          </div>
        )}
        <div className="mt-1 flex items-end justify-between">
          <span className="text-[12px] font-semibold text-mut">Total</span>
          <span className="money font-display text-[24px] font-extrabold leading-none text-ink">
            {formatRupiah(cartStats.totalFinal)}
          </span>
        </div>

        <button
          type="button"
          className="btn-lime mt-3 w-full"
          disabled={!isPayReady || submitting}
          onClick={() => submitCheckout(false)}
        >
          {submitting ? (
            "Menyimpan..."
          ) : (
            <>
              <span>{checkoutMode === "hutang" ? "Simpan Hutang" : "Bayar"}</span>
              <span className="money">{formatRupiah(cartStats.totalFinal)}</span>
              <ArrowRightIcon size={17} />
            </>
          )}
        </button>

        {scope === "desktop" && checkoutMode === "tunai" && (
          <p className="mt-2 text-center text-[10.5px] text-mut">
            Pilih Pas / isi nominal, atau tekan Enter di luar input untuk uang pas
          </p>
        )}
      </div>
    </>
  );

  return (
    <div className="flex flex-col min-[900px]:h-full min-[900px]:flex-row min-[900px]:overflow-hidden">
      <Toast message={toast?.msg ?? null} variant={toast?.variant} />

      {/* Left Column: Header + Toolbar + Product Grid */}
      <div className="flex min-w-0 flex-1 flex-col p-4 min-[900px]:h-full min-[900px]:overflow-hidden min-[900px]:p-6">
        <header className="flex flex-none items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-[27px] font-bold leading-none text-ink min-[900px]:text-[30px]">
              Kasir
            </h1>
            <p className="mt-1 text-[12px] text-mut">Ketuk produk untuk menambah ke keranjang</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="min-h-[44px] rounded-full border border-[#F3C8B2] bg-[#FFF4EE] px-3.5 text-[12px] font-bold text-[#9A3412] min-[900px]:hidden"
              onClick={() => setGosendModalOpen(true)}
            >
              + GoSend
            </button>
            <span className="hidden min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-3 text-[11.5px] font-semibold text-mut min-[900px]:inline-flex">
              <span className="size-2 rounded-full bg-[#2E9B72]" /> Toko buka
            </span>
          </div>
        </header>

        {/* Toolbar */}
        <div className="mt-4 flex flex-none flex-col gap-2.5 min-[900px]:flex-row min-[900px]:flex-wrap min-[900px]:items-center">
          <div className="input-shell min-w-0 flex-1 min-[900px]:min-w-[180px]">
            <SearchIcon size={18} className="flex-none text-mut" />
            <input
              type="search"
              placeholder="Cari produk atau SKU"
              aria-label="Cari produk"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1 min-[900px]:w-[180px] min-[900px]:flex-none">
              <CategoryDropdown
                value={category}
                onChange={setCategory}
                options={categoryOptions}
                totalCount={products.length}
              />
            </div>

            <button
              type="button"
              className="hidden min-h-[44px] flex-none whitespace-nowrap items-center gap-1.5 rounded-2xl border border-[#F3C8B2] bg-[#FFF4EE] px-3.5 text-[12px] font-bold text-[#9A3412] hover:border-[#E29A72] min-[900px]:inline-flex"
              onClick={() => setGosendModalOpen(true)}
            >
              <TruckIcon size={16} /> + GoSend
            </button>
          </div>
        </div>

        {/* Product Grid */}
        <div className="mt-4 min-h-0 flex-1 min-[900px]:overflow-y-auto min-[900px]:pr-1">
          {filteredProducts.length === 0 ? (
            <div className="panel p-8 text-center">
              <p className="font-display text-[15px] font-bold text-ink">
                Tidak ada produk yang cocok
              </p>
              <p className="mt-1 text-[12.5px] text-mut">
                Coba kata kunci lain atau pilih Semua kategori.
              </p>
              {(search || category !== "Semua") && (
                <button
                  type="button"
                  className="chip mt-4"
                  onClick={() => {
                    setSearch("");
                    setCategory("Semua");
                  }}
                >
                  Reset filter
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 min-[900px]:grid-cols-4">
              {filteredProducts.map((p) => {
                const inCart = cart.find((i) => i.product_id === p.id);
                const isOut = p.stock <= 0;
                const isLow = p.stock > 0 && p.stock <= p.min_stock;

                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={isOut}
                    data-out={isOut ? "1" : "0"}
                    className="prod-tile"
                    onClick={() => addProductToCart(p)}
                    aria-label={`Tambah ${p.name}, ${formatRupiah(p.sell_price)}${
                      isOut ? ", stok habis" : ""
                    }`}
                  >
                    <span className="flex w-full items-center justify-between gap-1.5">
                      <span className="truncate text-[10px] font-semibold text-mut">
                        {p.sku || p.category || "Produk"}
                      </span>
                      {isOut ? (
                        <span className="rounded-full bg-[#FBE7E5] px-2 py-0.5 text-[10px] font-bold text-danger">
                          Habis
                        </span>
                      ) : isLow ? (
                        <span className="money rounded-full bg-[#FDEFE4] px-2 py-0.5 text-[10px] font-bold text-amber">
                          Sisa {p.stock}
                        </span>
                      ) : (
                        <span className="money text-[10px] font-semibold text-mut">
                          Stok {p.stock}
                        </span>
                      )}
                    </span>

                    <span className="mt-1.5 line-clamp-2 block pr-6 font-display text-[13.5px] font-bold leading-[1.2] text-ink">
                      {p.name}
                    </span>

                    <span className="mt-auto block pt-2">
                      <span className="money block font-display text-[16px] font-extrabold leading-none text-ink min-[900px]:text-[15px]">
                        {formatRupiah(p.sell_price)}
                      </span>
                    </span>

                    <span className="add" aria-hidden="true">
                      {inCart ? (
                        <b className="money font-display text-[13px]">{inCart.quantity}</b>
                      ) : (
                        <PlusIcon size={17} />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Tablet/Desktop Permanent Right Cart Panel (348px) */}
      <aside
        className="hidden w-[348px] flex-none flex-col border-l border-line bg-white min-[900px]:flex min-[900px]:h-full"
        aria-label="Keranjang kasir"
      >
        <div className="flex flex-none items-start justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="font-display text-[20px] font-bold leading-none text-ink">
              Struk baru
            </h2>
            <p className="money mt-1 text-[11.5px] text-mut">{cartStats.count} item</p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              className="icon-btn soft !text-danger"
              onClick={clearCart}
              aria-label="Kosongkan keranjang"
            >
              <TrashIcon size={18} />
            </button>
          )}
        </div>

        {renderCartInner("desktop")}
      </aside>

      {/* Phone Floating Cartbar */}
      {cart.length > 0 && (
        <div className="cartbar glass min-[900px]:hidden">
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            onClick={() => setMobileSheetOpen(true)}
          >
            <span className="money block text-[11px] font-semibold text-mut">
              {cartStats.count} item di keranjang
            </span>
            <span className="money block font-display text-[17px] font-extrabold leading-tight text-ink">
              {formatRupiah(cartStats.totalFinal)}
            </span>
          </button>
          <button
            type="button"
            className="pay"
            onClick={() => setMobileSheetOpen(true)}
          >
            Bayar <ArrowRightIcon size={15} />
          </button>
        </div>
      )}

      {/* Phone Cart Bottom Sheet */}
      <div
        className={`overlay min-[900px]:hidden ${mobileSheetOpen ? "open" : ""}`}
        aria-hidden={!mobileSheetOpen}
        onClick={(e) => e.target === e.currentTarget && setMobileSheetOpen(false)}
      >
        <div className="sheet" role="dialog" aria-modal="true" aria-label="Keranjang dan pembayaran">
          <div className="flex justify-center pt-2.5">
            <div className="handle" aria-hidden="true" />
          </div>
          <div className="flex flex-none items-center justify-between border-b border-line px-5 py-3">
            <div>
              <h2 className="font-display text-[18px] font-bold text-ink">Struk baru</h2>
              <p className="money text-[11.5px] text-mut">{cartStats.count} item</p>
            </div>
            <div className="flex items-center gap-2">
              {cart.length > 0 && (
                <button
                  type="button"
                  className="icon-btn soft !text-danger"
                  onClick={clearCart}
                  aria-label="Kosongkan keranjang"
                >
                  <TrashIcon size={17} />
                </button>
              )}
              <button
                type="button"
                className="chip !min-h-[44px]"
                onClick={() => setMobileSheetOpen(false)}
              >
                Tutup
              </button>
            </div>
          </div>

          {renderCartInner("mobile")}
        </div>
      </div>

      {/* GoSend Modal */}
      {gosendModalOpen && (
        <GoSendModal
          initialFee={cart.find((i) => i.product_id === GOSEND_ID)?.sell_price ?? 0}
          onConfirm={upsertGoSend}
          onClose={() => setGosendModalOpen(false)}
        />
      )}

      {/* Discount Modal */}
      {discountTarget && (
        <DiscountModal
          item={discountTarget}
          onApply={(type, value) =>
            applyItemDiscount(discountTarget.product_id, type, value)
          }
          onClose={() => setDiscountItemId(null)}
        />
      )}

      {/* Success Confirmation Overlay */}
      {successTx && (
        <div
          className="success-wrap"
          role="dialog"
          aria-modal="true"
          aria-label="Transaksi berhasil"
        >
          <div className="success-card">
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-lime text-ink">
              <CheckIcon size={30} />
            </span>
            <h2 className="mt-4 font-display text-[22px] font-bold text-ink">
              {successTx.payment_status === "pending"
                ? "Hutang dicatat"
                : "Pembayaran lunas"}
            </h2>
            <p className="mt-1 text-[12px] text-mut">
              {successTx.payment_status === "pending"
                ? `Hutang · ${successTx.buyer_name || "Pelanggan"}`
                : successTx.payment_method.toUpperCase()}
            </p>
            <p className="money mt-4 font-display text-[34px] font-extrabold leading-none text-ink">
              {formatRupiah(successTx.total_amount)}
            </p>
            {successTx.payment_status === "paid" &&
              successTx.payment_method === "tunai" &&
              successTx.cash_received && (
                <p className="money mt-2 text-[13px] font-semibold text-[#2F7A45]">
                  Kembali{" "}
                  {formatRupiah(
                    Math.max(0, successTx.cash_received - successTx.total_amount)
                  )}
                </p>
              )}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-ink !text-[12.5px]"
                onClick={() => printViaRawBT(successTx)}
              >
                <PrinterIcon size={16} /> Cetak struk
              </button>
              <button
                ref={doneBtnRef}
                type="button"
                className="btn-lime !text-[12.5px]"
                onClick={() => setSuccessTx(null)}
              >
                Transaksi baru
              </button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="chip !min-h-[42px] justify-center !text-[12px]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(formatReceiptForWhatsApp(successTx));
                    showToast("Struk WA disalin");
                  } catch {
                    showToast("Gagal menyalin ke clipboard", "error");
                  }
                }}
              >
                <CopyIcon size={15} /> Salin WA
              </button>
              <a
                href={buildWhatsAppUrl(formatReceiptForWhatsApp(successTx))}
                target="_blank"
                rel="noopener noreferrer"
                className="chip !min-h-[42px] justify-center !text-[12px]"
              >
                <ShareIcon size={15} /> Kirim WA
              </a>
            </div>
            <p className="mt-3 text-[11px] text-mut">
              Struk tersimpan di riwayat transaksi
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function GoSendModal({
  initialFee,
  onConfirm,
  onClose,
}: {
  initialFee: number;
  onConfirm: (fee: number) => void;
  onClose: () => void;
}) {
  const [feeInput, setFeeInput] = useState(
    initialFee > 0 ? initialFee.toLocaleString("id-ID") : ""
  );
  const [err, setErr] = useState("");
  const numericFee = parseInt(feeInput.replace(/\D/g, ""), 10) || 0;

  const submit = () => {
    if (numericFee <= 0) {
      setErr("Nominal ongkir GoSend wajib diisi");
      return;
    }
    onConfirm(numericFee);
  };

  return (
    <Modal
      title="Ongkir GoSend"
      subtitle="Tambahkan biaya kirim tanpa mengurangi stok"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="chip" onClick={onClose}>
            Batal
          </button>
          <button type="button" className="btn-lime !min-h-[44px]" onClick={submit}>
            Simpan ongkir
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {[5000, 10000, 15000, 20000, 25000].map((amt) => (
            <button
              key={amt}
              type="button"
              className={`preset-chip ${numericFee === amt ? "active" : ""}`}
              onClick={() => {
                setFeeInput(amt.toLocaleString("id-ID"));
                setErr("");
              }}
            >
              {formatRupiah(amt)}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="gosend-fee" className="block text-[12px] font-semibold text-mut">
            Nominal ongkir (Rp)
          </label>
          <div className="relative mt-1.5">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[13px] font-bold text-mut">
              Rp
            </span>
            <input
              id="gosend-fee"
              type="text"
              inputMode="numeric"
              className="field-input money pl-10 font-bold"
              placeholder="Contoh: 15.000"
              value={feeInput}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, "");
                setFeeInput(raw ? parseInt(raw, 10).toLocaleString("id-ID") : "");
                setErr("");
              }}
              autoFocus
            />
          </div>
          {err && <p className="mt-1.5 text-[12px] font-semibold text-danger">{err}</p>}
        </div>
      </div>
    </Modal>
  );
}

function DiscountModal({
  item,
  onApply,
  onClose,
}: {
  item: CartItem;
  onApply: (type: DiscountType, value: number) => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<DiscountType>(item.discount_type);
  const [valInput, setValInput] = useState(
    item.discount_value > 0 ? String(item.discount_value) : ""
  );

  const numVal = parseInt(valInput.replace(/\D/g, ""), 10) || 0;
  const previewPrice = calculateFinalPrice(item.sell_price, type, numVal);

  return (
    <Modal
      title="Diskon Item"
      subtitle={item.product_name}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="chip" onClick={onClose}>
            Batal
          </button>
          <button
            type="button"
            className="btn-lime !min-h-[44px]"
            onClick={() => onApply(type, type === "none" ? 0 : numVal)}
          >
            Terapkan
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="seg-buyer" role="group" aria-label="Jenis diskon">
          {(
            [
              { v: "none", l: "Tanpa" },
              { v: "percent", l: "Persen %" },
              { v: "nominal", l: "Nominal Rp" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.v}
              type="button"
              className={type === opt.v ? "active" : ""}
              onClick={() => {
                setType(opt.v);
                if (opt.v === "none") setValInput("");
              }}
            >
              {opt.l}
            </button>
          ))}
        </div>

        {type !== "none" && (
          <div>
            <label htmlFor="disc-value" className="block text-[12px] font-semibold text-mut">
              {type === "percent" ? "Persentase diskon (%)" : "Potongan per item (Rp)"}
            </label>
            <input
              id="disc-value"
              type="number"
              min={0}
              max={type === "percent" ? 100 : item.sell_price}
              inputMode="numeric"
              className="field-input money mt-1.5 font-bold"
              placeholder={type === "percent" ? "0 - 100" : "Contoh: 2000"}
              value={valInput}
              onChange={(e) => setValInput(e.target.value)}
              autoFocus
            />
          </div>
        )}

        <div className="flex items-center justify-between rounded-2xl bg-ice px-4 py-3 text-[13px]">
          <span className="text-mut">Harga akhir / item</span>
          <span className="money font-display text-[17px] font-extrabold text-ink">
            {formatRupiah(previewPrice)}
          </span>
        </div>
      </div>
    </Modal>
  );
}
