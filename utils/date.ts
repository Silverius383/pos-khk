// utils/date.ts
// Helper format tanggal Indonesia (WIB / Asia/Jakarta)

const WIB_TZ = "Asia/Jakarta";

export function formatDate(date: string | Date): string {
  return new Date(date).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: WIB_TZ,
  });
}

export function formatDateShort(date: string | Date): string {
  return new Date(date).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: WIB_TZ,
  });
}

export function formatDateTime(date: string | Date): string {
  return new Date(date).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: WIB_TZ,
  });
}

export function formatDateForInput(date: string | Date): string {
  return new Date(date).toLocaleDateString("en-CA", { timeZone: WIB_TZ });
}

export function todayISO(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: WIB_TZ });
}

export function currentMonth(now: Date = new Date()): string {
  return todayISO(now).slice(0, 7);
}

export function wibDayStart(isoDate: string = todayISO()): Date {
  return new Date(`${isoDate}T00:00:00.000+07:00`);
}

export function wibDayEnd(isoDate: string = todayISO()): Date {
  return new Date(`${isoDate}T23:59:59.999+07:00`);
}

export function wibMonthStart(monthStr: string = currentMonth()): Date {
  return new Date(`${monthStr}-01T00:00:00.000+07:00`);
}

export function isExpired(date: string | Date | null | undefined): boolean {
  if (!date) return false;
  return new Date(date) < wibDayStart();
}

export function isNearExpiry(date: string | Date | null | undefined, days = 7): boolean {
  if (!date) return false;
  const start = wibDayStart().getTime();
  const diff = (new Date(date).getTime() - start) / (1000 * 60 * 60 * 24);
  return diff >= 0 && diff <= days;
}
