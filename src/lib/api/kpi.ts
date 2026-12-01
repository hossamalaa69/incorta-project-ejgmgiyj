import { z } from "zod";

import { signedPct, signedPp } from "../format";

// Shared by server functions and client components — keep free of server imports.

export const FiltersSchema = z.object({
  year: z.string().optional(),
  month: z.string().optional(),
  region: z.string().optional(),
  branch: z.string().optional(),
  channel: z.string().optional(),
  category: z.string().optional(),
});
export type Filters = z.infer<typeof FiltersSchema>;


export interface Kpi {
  key: string;
  label: string;
  value: number | null;
  prev: number | null;
  format: "sar" | "int" | "pct" | "num";
  /** "pct" → relative change; "pp" → percentage-point change for ratios. */
  change: "pct" | "pp" | "none";
  /** Whether an increase is good. */
  higherIsBetter: boolean;
  note?: string;
  /** Trailing 12 complete months, oldest first (sparkline). */
  spark?: (number | null)[];
}

export function kpi(
  key: string,
  label: string,
  row: { cur: (number | null)[]; prev: (number | null)[] | null } | undefined,
  i: number,
  format: Kpi["format"],
  change: Kpi["change"],
  higherIsBetter: boolean,
  note?: string,
): Kpi {
  return { key, label, value: row?.cur[i] ?? null, prev: row?.prev?.[i] ?? null, format, change, higherIsBetter, note };
}

export function changeText(k: Kpi) {
  if (k.change === "pp") return k.value != null && k.prev != null ? signedPp(k.value - k.prev) : "—";
  return signedPct(k.value != null && k.prev != null && k.prev !== 0 ? k.value / k.prev - 1 : null);
}
