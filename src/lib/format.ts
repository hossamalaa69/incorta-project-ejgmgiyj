// Number formatting shared by server (takeaways) and client (charts).
// Locale is pinned so server and client render identical strings. Arabic keeps
// Western digits (standard in Saudi dashboards) with Arabic units.

import { getLang } from "./i18n";

const LOCALE = "en-US";
const ar = () => getLang() === "ar";
const nf = new Map<string, Intl.NumberFormat>();
/** Western digits in both languages; Arabic uses the ar-SA locale with the latn numbering system. */
function fmt(n: number, min: number, max: number) {
  const key = `${getLang()}|${min}|${max}`;
  let f = nf.get(key);
  if (!f) {
    f = ar()
      ? new Intl.NumberFormat("ar-SA", { numberingSystem: "latn", minimumFractionDigits: min, maximumFractionDigits: max })
      : new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max });
    nf.set(key, f);
  }
  return f.format(n).replace(/\u200e/g, "");
}
/** True when the value rounds to zero at the shown precision (shown as a neutral "0.0%"). */
export function isZero(n: number | null | undefined, digits = 1) {
  return n != null && Number.isFinite(n) && Math.abs(n * 100) < 0.5 * 10 ** -digits;
}
/** Keeps a signed number's sign on its left inside right-to-left text. */
const iso = (s: string) => (ar() ? `\u2066${s}\u2069` : s);

export function sar(n: number | null | undefined, digits?: number) {
  if (n == null || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  if (ar()) {
    if (a >= 1e6) return `${(n / 1e6).toFixed(digits ?? 2)} مليون ⃁`;
    if (a >= 1e3) return `${(n / 1e3).toFixed(digits ?? 1)} ألف ⃁`;
    return `${n.toFixed(digits ?? 0)} ⃁`;
  }
  if (a >= 1e6) return `SAR ${(n / 1e6).toFixed(digits ?? 2)}M`;
  if (a >= 1e3) return `SAR ${(n / 1e3).toFixed(digits ?? 1)}K`;
  return `SAR ${n.toFixed(digits ?? 0)}`;
}

/** Full amount without currency, for table columns whose header carries the unit: "1,234,567". */
export function money(n: number | null | undefined, digits = 0) {
  if (n == null || !Number.isFinite(n)) return "—";
  const s = fmt(Math.abs(n), digits, digits);
  return n < 0 && s.replace(/[0.,]/g, "") ? iso(`−${s}`) : s;
}

/** Compact SAR without the prefix, for axis ticks. */
export function sarTick(n: number) {
  const a = Math.abs(n);
  const [M, K] = ar() ? [" مليون", " ألف"] : ["M", "K"];
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1)}${M}`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(0)}${K}`;
  return `${Math.round(n)}`;
}

/** Short bar value without currency: "5.2M" / "972K" ("5.2 مليون" / "972 ألف"). */
export function short(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const [M, K] = ar() ? [" مليون", " ألف"] : ["M", "K"];
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}${M}`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(0)}${K}`;
  return `${Math.round(n)}`;
}

export function int(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return fmt(Math.round(n), 0, 0);
}

export function compact(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const a = Math.abs(n);
  const [M, K] = ar() ? [" مليون", " ألف"] : ["M", "K"];
  if (a >= 1e6) return `${(n / 1e6).toFixed(2)}${M}`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(1)}${K}`;
  return int(n);
}

/** Fraction → percent string (0.123 → "12.3%"). */
export function pct(n: number | null | undefined, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(digits)}${ar() ? "٪" : "%"}`;
}

export function signedPct(n: number | null | undefined, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "—";
  const v = isZero(n, digits) ? 0 : n * 100;
  return iso(`${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}${ar() ? "٪" : "%"}`);
}

/** Fraction difference → percentage points. */
export function signedPp(n: number | null | undefined, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "—";
  const v = isZero(n, digits) ? 0 : n * 100;
  const s = `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;
  return ar() ? `${iso(s)} نقطة` : `${s} pp`;
}

export function num(n: number | null | undefined, digits = 1) {
  if (n == null || !Number.isFinite(n)) return "—";
  return fmt(n, digits, digits);
}

/** English short month names — also the data/filter keys. */
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const MONTHS_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Month name for 1–12 in the active language (short in English). */
export function monthName(m: number, full = false) {
  if (ar()) return MONTHS_AR[m - 1] ?? String(m);
  return (full ? MONTHS_FULL : MONTHS)[m - 1] ?? String(m);
}
/** Translates an English short month name ("May") for display. */
export function monthText(en: string) {
  const i = MONTHS.indexOf(en);
  return i < 0 ? en : monthName(i + 1);
}
export const partialText = () => (ar() ? "جزئي" : "partial");
/** Server period label ("2026 YTD" / "2025") in the active language. */
export const periodText = (p: string | null | undefined) => (p ? (ar() ? p.replace("YTD", "منذ بداية العام") : p) : "");

/** Data ends 28 Nov 2026, so this month is partial. */
export const PARTIAL_MONTH = "2026-11";

/** "2026-05" → "May 2026", flagging the partial month. */
export function monthLabel(ym: string) {
  const [y, m] = ym.split("-");
  const label = `${monthName(Number(m))} ${y}`;
  return ym === PARTIAL_MONTH ? `${label} (${partialText()})` : label;
}
export function monthShort(ym: string) {
  const [y, m] = ym.split("-");
  const label = `${monthName(Number(m))} ${y.slice(2)}`;
  return ym === PARTIAL_MONTH ? `${label}*` : label;
}

/** Exact SAR amount with thousands separators (for per-customer values). */
export function sarFull(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return ar() ? `${int(n)} ⃁` : `SAR ${int(n)}`;
}

/** "2026-11-28" → "28 Nov 2026" (Arabic month names in Arabic). */
export function dateText(iso: string | null | undefined) {
  if (!iso) return "";
  return `${Number(iso.slice(8, 10))} ${monthName(Number(iso.slice(5, 7)))} ${iso.slice(0, 4)}`;
}
