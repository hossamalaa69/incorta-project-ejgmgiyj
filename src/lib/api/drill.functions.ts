import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { FiltersSchema } from "./kpi";

import { HIER, runTimeDrill } from "../../server/drill.server";

/** In-chart drill-down: Year → Month → Day, and Region/Category/Segment/Supplier hierarchies. */

export const TIME_SPEC_IDS = [
  "sales",
  "channelShare",
  "loyalty",
  "loyaltyPct",
  "itemsPerOrder",
  "categoryRevenue",
  "seasonalUnits",
  "branchSales",
  "branchAvgDaily",
  "wasteSell",
  "supplierOnTime",
] as const;
export type TimeSpecId = (typeof TIME_SPEC_IDS)[number];
export type TimeLevel = "year" | "month" | "day";
export type TimeRow = { period: string; partial: boolean } & Record<string, number | string | boolean | null>;

const TimeInput = z.object({
  spec: z.enum(TIME_SPEC_IDS),
  filters: FiltersSchema,
  year: z.string().regex(/^\d{4}$/).optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  /** Restrict a series spec to these values. */
  series: z.array(z.string()).max(30).optional(),
  /** Also return the un-pivoted measure under this key, optionally over a subset of series values. */
  total: z.object({ key: z.string(), in: z.array(z.string()).max(60).optional() }).optional(),
  /** Also return the same period a year earlier under this key, aligned to this year's dates. */
  ly: z.string().optional(),
});
export type TimeInputT = z.infer<typeof TimeInput>;

export const getTimeDrill = createServerFn({ method: "POST" })
  .validator(TimeInput)
  .handler(async ({ data }) => runTimeDrill(data));

export const HIER_SPEC_IDS = [
  "regionSales",
  "regionLost",
  "categoryMargin",
  "categoryUnitCost",
  "segmentTier",
  "supplierOnTime",
  "supplierSpend",
] as const;
export type HierSpecId = (typeof HIER_SPEC_IDS)[number];

const HierInput = z.object({
  spec: z.enum(HIER_SPEC_IDS),
  filters: FiltersSchema,
  parent: z.string().min(1).max(200),
});

export const getHierDrill = createServerFn({ method: "POST" })
  .validator(HierInput)
  .handler(async ({ data }) => {
    const rows = await HIER[data.spec](data.filters, data.parent);
    return { rows: rows as Record<string, string | number | null>[] };
  });
