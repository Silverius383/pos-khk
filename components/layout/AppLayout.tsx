// components/layout/AppLayout.tsx
"use client";

import { usePathname } from "next/navigation";
import Sidebar from "./Sidebar";

interface AppLayoutProps {
  children: React.ReactNode;
  lowStockCount?: number;
}

const FULL_HEIGHT_ROUTES = ["/transactions", "/products", "/hutang"];

export default function AppLayout({
  children,
  lowStockCount = 0,
}: AppLayoutProps) {
  const pathname = usePathname();
  const fullHeight = FULL_HEIGHT_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + "/")
  );

  return (
    <div className="frost-canvas min-h-dvh text-ink">
      <Sidebar lowStockCount={lowStockCount} />

      <main
        className={`min-[900px]:pl-[88px] ${
          fullHeight
            ? "min-[900px]:h-dvh min-[900px]:overflow-hidden"
            : ""
        }`}
      >
        <div
          className={`mx-auto w-full pb-[154px] min-[900px]:pb-0 ${
            fullHeight
              ? "min-[900px]:h-full min-[900px]:overflow-hidden"
              : "max-w-[1280px]"
          }`}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
