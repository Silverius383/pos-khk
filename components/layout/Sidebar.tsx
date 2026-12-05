// components/layout/Sidebar.tsx
"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  HomeIcon,
  CartIcon,
  ProductIcon,
  DebtIcon,
  ReportIcon,
  LockIcon,
} from "@/components/ui/Icons";
import { OWNER_NAME } from "@/lib/constants";

const NAV_ITEMS = [
  { href: "/dashboard",    label: "Beranda", Icon: HomeIcon },
  { href: "/transactions", label: "Kasir",   Icon: CartIcon },
  { href: "/products",     label: "Produk",  Icon: ProductIcon },
  { href: "/hutang",       label: "Hutang",  Icon: DebtIcon },
  { href: "/reports",      label: "Laporan", Icon: ReportIcon },
];

interface SidebarProps {
  lowStockCount?: number;
}

export default function Sidebar({ lowStockCount = 0 }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const handleLock = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const avatarInitial = (OWNER_NAME || "K").trim().charAt(0).toUpperCase();

  return (
    <>
      {/* Tablet & Desktop permanent dark rail (88px) */}
      <aside className="rail" aria-label="Navigasi utama">
        <Link href="/dashboard" className="mb-2 block rounded-2xl" aria-label="KHK POS Beranda">
          <img
            src="/khk.jpg"
            alt="Logo KHK POS"
            width={44}
            height={44}
            className="size-11 rounded-2xl object-cover"
          />
        </Link>

        <nav className="flex flex-1 flex-col items-center gap-1.5" aria-label="Menu layar">
          {NAV_ITEMS.map(({ href, label, Icon }) => {
            const isActive = pathname === href || pathname.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`rail-btn relative ${isActive ? "active" : ""}`}
              >
                <Icon size={22} />
                <span>{label}</span>
                {href === "/products" && lowStockCount > 0 && (
                  <span
                    className={`absolute right-2 top-2 size-2 rounded-full ${
                      isActive ? "bg-ink" : "bg-coral"
                    }`}
                    aria-label={`${lowStockCount} stok menipis`}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={handleLock}
            className="rail-btn"
            aria-label="Kunci aplikasi"
          >
            <LockIcon size={20} />
            <span>Kunci</span>
          </button>

          <div
            className="grid size-10 place-items-center rounded-full bg-white/15 font-display text-[14px] font-bold text-lime"
            title={OWNER_NAME}
            aria-label={`Kasir: ${OWNER_NAME}`}
          >
            {avatarInitial}
          </div>
        </div>
      </aside>

      {/* Phone floating glass bottom tabbar */}
      <nav className="tabbar glass" aria-label="Navigasi bawah">
        {NAV_ITEMS.map(({ href, label, Icon }) => {
          const isActive = pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`tab relative ${isActive ? "active" : ""}`}
            >
              <Icon size={21} />
              <span>{label}</span>
              {href === "/products" && lowStockCount > 0 && (
                <span
                  className={`absolute right-3 top-2 size-2 rounded-full ${
                    isActive ? "bg-lime" : "bg-coral"
                  }`}
                  aria-hidden="true"
                />
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
