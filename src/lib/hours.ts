import type { DayHours } from "./types";
import { intlLocale } from "@/i18n";

/** Weekday name for index 0 = Sunday. */
export function weekdayName(i: number, style: "short" | "long" = "short") {
  // 2023-01-01 was a Sunday
  return new Date(Date.UTC(2023, 0, 1 + i, 12)).toLocaleDateString(intlLocale(), { weekday: style, timeZone: "UTC" });
}

export function todayHours(hours: DayHours[] | undefined) {
  const h = hours?.[new Date().getDay()];
  return h?.open ? `${h.from}–${h.to}` : null;
}

export function isOpenNow(hours: DayHours[] | undefined) {
  const h = hours?.[new Date().getDay()];
  if (!h?.open) return false;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return hm >= h.from && hm < h.to;
}

/** Monday-first order for the current locale's typical week display (Sunday first in Hebrew). */
export function weekOrder(locale: string) {
  return locale === "he" ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6, 0];
}

export const DEFAULT_HOURS: DayHours[] = Array.from({ length: 7 }, (_, i) => ({ open: i !== 6, from: "09:00", to: "21:00" }));
