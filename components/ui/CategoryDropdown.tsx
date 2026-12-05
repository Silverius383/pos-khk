// components/ui/CategoryDropdown.tsx
"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronIcon } from "./Icons";

export interface CategoryOption {
  name: string;
  count: number;
}

interface CategoryDropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: CategoryOption[];
  totalCount: number;
  allLabel?: string;
}

export default function CategoryDropdown({
  value,
  onChange,
  options,
  totalCount,
  allLabel = "Semua kategori",
}: CategoryDropdownProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const activeCount =
    value === "Semua"
      ? totalCount
      : options.find((o) => o.name === value)?.count ?? 0;

  return (
    <div ref={wrapRef} className="cat-dd">
      <button
        type="button"
        className="cat-dd-btn"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="truncate">
          {value === "Semua" ? allLabel : value}{" "}
          <span className="money text-mut">({activeCount})</span>
        </span>
        <ChevronIcon
          size={16}
          className={`flex-none text-mut transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="cat-dd-menu" role="listbox" aria-label="Pilih kategori">
          <button
            type="button"
            role="option"
            aria-selected={value === "Semua"}
            className={`cat-dd-opt ${value === "Semua" ? "active" : ""}`}
            onClick={() => {
              onChange("Semua");
              setOpen(false);
            }}
          >
            <span>{allLabel}</span>
            <span className="money text-[11px] opacity-80">{totalCount}</span>
          </button>

          {options.map((opt) => (
            <button
              key={opt.name}
              type="button"
              role="option"
              aria-selected={value === opt.name}
              className={`cat-dd-opt ${value === opt.name ? "active" : ""}`}
              onClick={() => {
                onChange(opt.name);
                setOpen(false);
              }}
            >
              <span className="truncate">{opt.name}</span>
              <span className="money text-[11px] opacity-80">{opt.count}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
