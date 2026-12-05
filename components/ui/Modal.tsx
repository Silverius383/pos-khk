// components/ui/Modal.tsx
"use client";

import { useEffect } from "react";
import { XIcon } from "./Icons";

interface ModalProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  large?: boolean;
}

export default function Modal({ title, subtitle, onClose, children, footer, large }: ModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="modal-wrap"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={`dialog-panel ${large ? "dialog-lg" : ""}`}>
        <div className="flex justify-center pt-2.5 min-[900px]:hidden">
          <div className="handle" aria-hidden="true" />
        </div>

        <div className="flex flex-none items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-[17px] font-bold text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 truncate text-[12px] text-mut">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="icon-btn soft"
            onClick={onClose}
            aria-label="Tutup dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="flex-auto overflow-y-auto px-5 py-4">{children}</div>

        {footer && (
          <div className="flex flex-none flex-wrap items-center justify-end gap-2 border-t border-line bg-white px-5 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
