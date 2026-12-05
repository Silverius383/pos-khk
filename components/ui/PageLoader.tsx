// components/ui/PageLoader.tsx
export default function PageLoader({ message = "Memuat data..." }: { message?: string }) {
  return (
    <div className="space-y-4 p-4 min-[900px]:p-6" aria-busy="true" aria-label={message}>
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-3 w-28 animate-pulse rounded-full bg-line" />
          <div className="h-7 w-44 animate-pulse rounded-xl bg-line" />
        </div>
        <div className="size-11 animate-pulse rounded-[14px] bg-white border border-line" />
      </div>

      <div className="h-44 animate-pulse rounded-[26px] bg-ink/10" />

      <div className="grid grid-cols-1 gap-3 min-[900px]:grid-cols-3">
        <div className="panel h-32 animate-pulse" />
        <div className="panel h-32 animate-pulse" />
        <div className="panel h-32 animate-pulse" />
      </div>
    </div>
  );
}
