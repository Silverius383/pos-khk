// components/ui/Toast.tsx
"use client";

interface ToastProps {
  message: string | null;
  variant?: "lime" | "error";
}

export default function Toast({ message, variant = "lime" }: ToastProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`toast ${variant === "error" ? "!bg-danger !text-white" : ""}`}
    >
      {message}
    </div>
  );
}
