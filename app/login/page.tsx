// app/login/page.tsx
"use client";

import { useState } from "react";
import { ArrowRightIcon } from "@/components/ui/Icons";
import { OWNER_NAME } from "@/lib/constants";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Password wajib diisi");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        credentials: "include",
      });

      const data = await res.json();
      if (data.success) {
        window.location.href = "/dashboard";
      } else {
        setError(data.error || "Password salah");
      }
    } catch {
      setError("Gagal menghubungi server. Pastikan aplikasi berjalan dengan benar.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-ice text-ink min-[900px]:grid min-[900px]:grid-cols-12">
      {/* Tablet/Desktop left brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink p-10 text-ice min-[900px]:col-span-5 min-[900px]:flex">
        <div className="pointer-events-none absolute -right-12 -top-12 size-56 rounded-full bg-lime/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-16 -left-12 size-48 rounded-full bg-frost/10 blur-2xl" />

        <div className="relative flex items-center gap-3.5">
          <img
            src="/khk.jpg"
            alt="Logo KHK POS"
            width={48}
            height={48}
            className="size-12 flex-none rounded-2xl object-cover"
          />
          <div>
            <p className="font-display text-[18px] font-bold leading-tight text-white">
              KHK Frozen Food
            </p>
            <p className="text-[12px] text-ice/70">Point of Sales</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <p className="font-display text-[34px] font-extrabold leading-[1.1] text-white">
            Dingin di kulkas,
            <br />
            rapi di kasir.
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-ice/70">
            Catat penjualan harian, pantau stok freezer, dan kelola piutang pelanggan dalam satu alur cepat.
          </p>
        </div>

        <div className="relative flex items-center justify-between text-[11.5px] text-ice/70">
          <span className="inline-flex items-center gap-2">
            <span className="size-2 rounded-full bg-lime" /> Shift aktif
          </span>
          <span>Kasir: {OWNER_NAME}</span>
        </div>
      </aside>

      {/* Form area (Phone full screen + Tablet right panel) */}
      <main className="frost-canvas flex min-h-dvh flex-col items-center justify-center px-5 py-8 min-[900px]:col-span-7 min-[900px]:bg-ice min-[900px]:bg-none min-[900px]:p-8">
        <div className="w-full max-w-[380px]">
          {/* Phone header branding */}
          <div className="mb-6 flex items-center gap-3 min-[900px]:hidden">
            <img
              src="/khk.jpg"
              alt="Logo KHK POS"
              width={52}
              height={52}
              className="size-[52px] flex-none rounded-2xl object-cover"
            />
            <div>
              <p className="font-display text-[18px] font-bold leading-tight text-ink">
                KHK Frozen Food
              </p>
              <p className="text-[12px] text-mut">Dingin di kulkas, rapi di kasir.</p>
            </div>
          </div>

          <form className="panel w-full p-6 min-[900px]:p-7" onSubmit={handleLogin} noValidate>
            <h1 className="font-display text-[26px] font-bold leading-tight text-ink">
              Masuk ke kasir
            </h1>
            <p className="mt-1 text-[13px] text-mut">
              Masukkan password toko untuk membuka shift.
            </p>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl bg-[#FBE7E5] px-3.5 py-2.5 text-[12.5px] font-semibold text-danger"
              >
                {error}
              </div>
            )}

            <label htmlFor="login-password" className="mt-5 block text-[12px] font-semibold text-mut">
              Password
            </label>
            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="login-password"
                type={showPass ? "text" : "password"}
                className="field-input flex-1 font-semibold"
                placeholder="Masukkan password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                disabled={loading}
              />
              <button
                type="button"
                className="icon-btn soft !w-auto px-3 text-[12px] font-bold"
                onClick={() => setShowPass((v) => !v)}
                aria-pressed={showPass}
                aria-label={showPass ? "Sembunyikan password" : "Tampilkan password"}
              >
                {showPass ? "Tutup" : "Lihat"}
              </button>
            </div>

            <button
              type="submit"
              className="btn-lime mt-5 w-full"
              disabled={loading}
            >
              {loading ? "Memproses..." : "Masuk ke kasir"}
              {!loading && <ArrowRightIcon size={18} />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
