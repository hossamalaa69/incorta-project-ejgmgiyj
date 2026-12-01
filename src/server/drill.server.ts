import type { Filter } from "@incorta/sdk";

import type { TimeInputT, TimeLevel, TimeRow, TimeSpecId } from "../lib/api/drill.functions";
import { eq, field, getClient, pctChange, q, yoy, type Dim, type GlobalFilters, type M, type ViewKey } from "./noir.server";

/**
 * In-chart drill-down. Time: Year → Month → Day (month is the lowest level for
 * monthly views). Hierarchies: Region → Branch, Category → Product,
 * Customer Segment → Loyalty Tier, Supplier → Product.
 */

type TimeView = Exclude<ViewKey, "CL">;

const TIME: Record<TimeView, { year: string; month: string; day?: Dim }> = {
  SO: { year: "order_year", month: "order_month", day: "order_date" },
  SI: { year: "order_year", month: "order_month", day: "order_date" },
  BDP: { year: "year", month: "month", day: "sales_date" },
  PMP: { year: "pm_year", month: "pm_month" },
  IW: { year: "iw_year", month: "iw_month" },
  WE: { year: "we_year", month: "we_month", day: "waste_date" },
  ST: { year: "st_year", month: "st_month", day: "shift_date" },
  PU: { year: "po_year", month: "po_month", day: "order_date" },
  PA: { year: "pay_year", month: "pay_month", day: { formula: `formatDate(${field("PA", "paid_ts")}, "yyyy-MM-dd")`, label: "pay_day" } },
};

interface TimeSpec {
  view: TimeView;
  /** Output key → measure. With `series`, only the first measure is used. */
  measures: [string, M][];
  /** Pivot column: one output key per value. */
  series?: string;
  /** Turn series values into each period's share of the total. */
  share?: boolean;
  extra?: Filter[];
}

const TIME_SPECS: Record<TimeSpecId, TimeSpec> = {
  sales: { view: "SO", measures: [["sales", "total_sales"]] },
  channelShare: { view: "SO", measures: [["sales", "total_sales"]], series: "channel", share: true },
  loyalty: { view: "SO", measures: [["orders", "orders"], ["loyalty", "loyalty_order_percentage"]] },
  loyaltyPct: { view: "SO", measures: [["loyalty", "loyalty_order_percentage"]] },
  itemsPerOrder: { view: "SO", measures: [["ipo", "items_per_order"]] },
  categoryRevenue: { view: "SI", measures: [["revenue", "product_revenue"]], series: "category_name" },
  seasonalUnits: { view: "SI", measures: [["units", "units_sold"]], extra: [eq("SI", "seasonal_item", "Seasonal")] },
  branchSales: { view: "BDP", measures: [["actual", "branch_sales"]] },
  branchAvgDaily: { view: "BDP", measures: [["value", "avg_daily_sales"]], series: "branch_name" },
  wasteSell: { view: "IW", measures: [["waste", "waste_rate"], ["sellThrough", "sell_through_rate"]] },
  supplierOnTime: { view: "PU", measures: [["value", "on_time_delivery_rate"]], series: "supplier_name" },
};

const PARTIAL = new Set(["2026", "2026-11"]);

export async function runTimeDrill(data: TimeInputT) {
  const spec: TimeSpec = TIME_SPECS[data.spec];
  const t = TIME[spec.view];
  const view = spec.view;
  const level: TimeLevel = data.month ? (t.day ? "day" : "month") : data.year ? "month" : "year";
  const dim: Dim = level === "day" ? t.day! : level === "month" ? t.month : t.year;
  const c = await getClient();

  // Drilled periods replace the global Year filter; Month (Jan–Dec name) still applies.
  const scope = (year?: string, month?: string): Filter[] =>
    month ? [eq(view, t.month, month)] : year ? [eq(view, t.year, year)] : [];
  const inList = (col: string, values: string[]): Filter => ({ type: "fieldKey", fieldKey: field(view, col), op: "IN_LIST", values });
  const skip = data.year || data.month ? (["year"] as const) : undefined;
  const base = { filters: data.filters, skip: skip ? [...skip] : undefined };
  const key = (s: string) => (level === "day" ? s.slice(0, 10) : s);

  const rows = new Map<string, TimeRow>();
  const row = (period: string) => {
    let r = rows.get(period);
    if (!r) {
      r = { period, partial: PARTIAL.has(period) };
      rows.set(period, r);
    }
    return r;
  };
  let series: string[] = [];

  const jobs: Promise<void>[] = [];
  if (spec.series) {
    const m = spec.measures[0][1];
    const extra = [...(spec.extra ?? []), ...scope(data.year, data.month), ...(data.series?.length ? [inList(spec.series, data.series)] : [])];
    jobs.push(
      q(c, view, { ...base, dims: [dim, spec.series], measures: [m], extra, limit: 5000 }).then((res) => {
        const totals = new Map<string, number>();
        const periodTotal = new Map<string, number>();
        for (const r of res) {
          const p = key(r.d[0]);
          row(p)[r.d[1]] = r.m[0];
          totals.set(r.d[1], (totals.get(r.d[1]) ?? 0) + (r.m[0] ?? 0));
          periodTotal.set(p, (periodTotal.get(p) ?? 0) + (r.m[0] ?? 0));
        }
        series = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
        if (spec.share) {
          for (const r of rows.values()) {
            const tot = periodTotal.get(r.period) ?? 0;
            for (const s of series) r[s] = tot ? Number(r[s] ?? 0) / tot : 0;
          }
        }
      }),
    );
    if (data.total) {
      const tk = data.total.key;
      const ex = [...(spec.extra ?? []), ...scope(data.year, data.month), ...(data.total.in?.length ? [inList(spec.series, data.total.in)] : [])];
      jobs.push(
        q(c, view, { ...base, dims: [dim], measures: [m], extra: ex }).then((res) => {
          for (const r of res) row(key(r.d[0]))[tk] = r.m[0];
        }),
      );
    }
  } else {
    const extra = [...(spec.extra ?? []), ...scope(data.year, data.month)];
    jobs.push(
      q(c, view, { ...base, dims: [dim], measures: spec.measures.map(([, m]) => m), extra }).then((res) => {
        for (const r of res) {
          const out = row(key(r.d[0]));
          spec.measures.forEach(([k], i) => (out[k] = r.m[i]));
        }
      }),
    );
    // Same period one year earlier, keyed by this year's date.
    if (data.ly && level !== "year") {
      const lyKey = data.ly;
      const prevYear = data.month ? String(Number(data.month.slice(0, 4)) - 1) : String(Number(data.year) - 1);
      const prevMonth = data.month ? `${prevYear}${data.month.slice(4)}` : undefined;
      const shift = (s: string) => `${Number(s.slice(0, 4)) + 1}${s.slice(4)}`;
      jobs.push(
        q(c, view, { ...base, skip: ["year"], dims: [dim], measures: [spec.measures[0][1]], extra: [...(spec.extra ?? []), ...scope(prevYear, prevMonth)] }).then(
          (res) => {
            for (const r of res) {
            const p = shift(key(r.d[0]));
            // 29 Feb 2024 has no match a year later.
            if (p.endsWith("-02-29") && Number(p.slice(0, 4)) % 4 !== 0) continue;
            row(p)[lyKey] = r.m[0];
          }
          },
        ),
      );
    }
  }
  await Promise.all(jobs);

  // Months sort by yyyy-MM, days by date, years by year — all lexical.
  const out = [...rows.values()].sort((a, b) => a.period.localeCompare(b.period));
  return { level, rows: out, series, lowest: !t.day ? ("month" as TimeLevel) : ("day" as TimeLevel) };
}

/* -------------------------------------------------------------------------- */
/* Non-time hierarchies                                                       */
/* -------------------------------------------------------------------------- */

const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : a / b);

export const HIER = {
  /** Region → Branch: Total Sales with YoY. */
  regionSales: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await yoy(c, "SO", { dims: ["branch_name"], measures: ["total_sales"], extra: [eq("SO", "region_name", parent)] }, f);
    return rows
      .map((r) => ({ name: r.d[0], sales: r.cur[0] ?? 0, prev: r.prev?.[0] ?? null, yoy: pctChange(r.cur[0], r.prev?.[0]) }))
      .sort((a, b) => b.sales - a.sales);
  },
  /** Home Region → Home Branch: Lost Customer %. */
  regionLost: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await q(c, "CL", {
      dims: ["branch_name"],
      measures: ["lost_customer_percentage", "cutomers_count"],
      filters: f,
      extra: [eq("CL", "home_region", parent)],
    });
    return rows.map((r) => ({ name: r.d[0], lost: r.m[0], customers: r.m[1] ?? 0 })).sort((a, b) => (b.lost ?? 0) - (a.lost ?? 0));
  },
  /** Category → Product: Margin % and revenue. */
  categoryMargin: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await q(c, "SI", {
      dims: ["product_name"],
      measures: ["margin_percentage", "product_revenue"],
      filters: f,
      extra: [eq("SI", "category_name", parent)],
    });
    return rows.map((r) => ({ name: r.d[0], margin: r.m[0], revenue: r.m[1] ?? 0 })).sort((a, b) => (b.margin ?? 0) - (a.margin ?? 0));
  },
  /** Category → Product: unit cost change vs the same period last year. */
  categoryUnitCost: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await yoy(
      c,
      "PU",
      { dims: ["product_name"], measures: ["purchase_value", { col: "quantity", agg: "sum" }], extra: [eq("PU", "category_name", parent)] },
      f,
    );
    return rows
      .map((r) => {
        const cur = ratio(r.cur[0], r.cur[1]);
        const prev = r.prev ? ratio(r.prev[0], r.prev[1]) : null;
        return { name: r.d[0], cur, prev, change: pctChange(cur, prev) };
      })
      .filter((x) => x.change != null)
      .sort((a, b) => (b.change ?? 0) - (a.change ?? 0));
  },
  /** Customer Segment → Loyalty Tier: customers and average lifetime spend. */
  segmentTier: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await q(c, "CL", {
      dims: ["loyalty_tier"],
      measures: ["cutomers_count", "avg_lifetime_spent"],
      filters: f,
      extra: [eq("CL", "rfm_segment", parent)],
    });
    return rows.map((r) => ({ name: r.d[0], customers: r.m[0] ?? 0, avgSpend: r.m[1] })).sort((a, b) => b.customers - a.customers);
  },
  /** Supplier → Product: on-time rate and late deliveries. */
  supplierOnTime: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await q(c, "PU", {
      dims: ["product_name"],
      measures: ["on_time_delivery_rate", "late_deliveries"],
      filters: f,
      extra: [eq("PU", "supplier_name", parent)],
    });
    return rows.map((r) => ({ name: r.d[0], onTime: r.m[0], late: r.m[1] ?? 0 })).sort((a, b) => (a.onTime ?? 0) - (b.onTime ?? 0));
  },
  /** Supplier → Product: purchase spend (same YTD window as the scorecard). */
  supplierSpend: async (f: GlobalFilters, parent: string) => {
    const c = await getClient();
    const rows = await yoy(c, "PU", { dims: ["product_name"], measures: ["purchase_value"], extra: [eq("PU", "supplier_name", parent)] }, f);
    return rows.map((r) => ({ name: r.d[0], spend: r.cur[0] ?? 0 })).sort((a, b) => b.spend - a.spend);
  },
};

