// English / Arabic text. Shared by server functions (takeaways) and client
// components — keep free of server imports.
//
// English strings are the keys: t("Total Sales") returns the Arabic entry when
// Arabic is active, or the English text itself (brand, supplier and campaign
// names simply have no entry). Placeholders are {name}.

import { AR } from "./i18n-ar";

export type Lang = "en" | "ar";
export const LANGS: Lang[] = ["en", "ar"];

let current: Lang = "en";

/** The language the current render (or server-side takeaway build) uses. */
export function getLang(): Lang {
  return current;
}
export function setActiveLang(lang: Lang) {
  current = lang;
}
export function isRtl() {
  return current === "ar";
}

/** Runs `fn` with `lang` active — synchronous, so concurrent requests can't interleave. */
export function withLang<T>(lang: Lang, fn: () => T): T {
  const prev = current;
  current = lang;
  try {
    return fn();
  } finally {
    current = prev;
  }
}

/** Builds the same content in both languages (server-side takeaways and alerts). */
export function both<T>(fn: () => T): Record<Lang, T> {
  return { en: withLang("en", fn), ar: withLang("ar", fn) };
}

/** First-strong isolate: keeps numbers, units and Latin names in order inside Arabic sentences. */
export const bidi = (s: string) => `\u2068${s}\u2069`;

export function t(s: string, vars?: Record<string, string | number | null | undefined>): string {
  const ar = current === "ar";
  let out = ar ? (AR[s] ?? s) : s;
  if (vars)
    out = out.replace(/\{(\w+)\}/g, (_: string, k: string) => {
      const v = vars[k] == null ? "" : String(vars[k]);
      return ar && v ? bidi(v) : v;
    });
  return out;
}

/** Translates a data value (branch, product, region…) — unknown names stay as-is. */
export function tv(v: string | null | undefined): string {
  if (v == null) return "";
  return current === "ar" ? (AR[v] ?? latin(v)) : v;
}

const LATIN = /[A-Za-z]/;
/** Untranslated Latin names (suppliers, campaigns, brands) as an LTR isolate inside Arabic text: "Coastal Cold Brew Co." keeps its full stop on the right. */
const latin = (v: string) => (LATIN.test(v) ? `⁦${v}⁩` : v);

/** Context-specific value: tc("shift", "Morning") → "صباحية" (vs the daypart "الصباح"). */
export function tc(ctx: string, v: string | null | undefined): string {
  if (v == null) return "";
  return current === "ar" ? (AR[`${ctx}:${v}`] ?? AR[v] ?? latin(v)) : v;
}
