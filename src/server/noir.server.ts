import type { Filter, IncortaUserClient } from "@incorta/sdk";
import { getRequest } from "@tanstack/react-start/server";

import { incorta } from "./incorta";

/**
 * Query helpers for the NoirCafe_Analytics_BI business schema.
 * Every query reads exactly one business view (Incorta's one-view rule);
 * cross-view results are combined in code by key.
 */

const SCHEMA = "NoirCafe_Analytics_BI";

export type ViewKey = "SO" | "SI" | "BDP" | "PMP" | "CL" | "IW" | "WE" | "ST" | "PU" | "PA";

interface ViewDef {
  name: string;
  year?: string;
  month?: string;
  region?: string;
  branch?: string;
  channel?: string;
  category?: string;
  /** Date column used for exact YTD windows. */
  date?: string;
  /** True when `date` is a month-start date (monthly grain). */
  monthly?: boolean;
}

export const VIEWS: Record<ViewKey, ViewDef> = {
  SO: { name: "Sales_Orders", year: "order_year", month: "order_month_name", region: "region_name", branch: "branch_name", channel: "channel", date: "order_date" },
  SI: { name: "Sales_Items", year: "order_year", month: "order_month_name", region: "region_name", branch: "branch_name", channel: "channel", category: "category_name", date: "order_date" },
  BDP: { name: "Branch_Daily_Performance", year: "year", month: "month_name", region: "region_name", branch: "branch_name", date: "sales_date" },
  PMP: { name: "Product_Monthly_Performance", year: "pm_year", month: "pm_month_name", region: "pm_region", category: "category_name", date: "month_start", monthly: true },
  CL: { name: "Customers_Loyalty", region: "home_region", branch: "branch_name" },
  IW: { name: "Inventory_Waste", year: "iw_year", month: "iw_month_name", region: "region_name", branch: "branch_name", category: "category_name", date: "month_start", monthly: true },
  WE: { name: "Waste_Events", year: "we_year", month: "we_month_name", region: "region_name", branch: "branch_name", category: "category_name", date: "waste_date" },
  ST: { name: "Staffing", year: "st_year", month: "st_month_name", region: "region_name", branch: "branch_name1", date: "shift_date" },
  PU: { name: "Purchasing", year: "po_year", month: "po_month_name", region: "region_name", branch: "branch_name", category: "category_name", date: "order_date" },
  PA: { name: "Payments", year: "pay_year", month: "pay_month_name", region: "region_name", branch: "branch_name", channel: "channel" },
};

export interface GlobalFilters {
  year?: string;
  month?: string;
  region?: string;
  branch?: string;
  channel?: string;
  category?: string;
}

/** Data runs 1 Jan 2024 – 28 Nov 2026; 2026 is year-to-date. */
export const LAST_YEAR = 2026;
export const FIRST_YEAR = 2024;
export const LAST_DATE_MMDD = "11-28";

export function field(view: ViewKey, column: string) {
  return `${SCHEMA}.${VIEWS[view].name}.${column}`;
}

/** Measure: a predefined formula measure (no aggregation) or a raw column with one. */
export type M = string | { col: string; agg: "sum" | "count" | "distinct" | "average" | "min" | "max" };

export interface Row {
  d: string[];
  m: (number | null)[];
}

type FilterKey = keyof GlobalFilters;

/** A dimension: a column name, or an Incorta formula (use `field()` for its columns). */
export type Dim = string | { formula: string; label: string };

export interface QuerySpec {
  dims?: Dim[];
  measures: M[];
  filters?: GlobalFilters;
  /** Global filter keys to ignore for this query (e.g. year on a fixed window). */
  skip?: FilterKey[];
  extra?: Filter[];
  /** Sort by measure index (applied on the first dimension) or by dimension columns. */
  sortMeasure?: { index: number; dir: "asc" | "desc" };
  sortDims?: { col: string; dir?: "asc" | "desc" }[];
  limit?: number;
}

export function eq(view: ViewKey, column: string, value: string | number): Filter {
  return { type: "fieldKey", fieldKey: field(view, column), op: "IN_LIST", values: [String(value)] };
}
export function neq(view: ViewKey, column: string, value: string): Filter {
  return { type: "fieldKey", fieldKey: field(view, column), op: "!=", values: [value] };
}
export function between(view: ViewKey, column: string, from: string, to: string): Filter {
  return { type: "fieldKey", fieldKey: field(view, column), op: "BETWEEN", values: [from, to] };
}

export function globalFilters(view: ViewKey, f: GlobalFilters = {}, skip: FilterKey[] = []): Filter[] {
  const def = VIEWS[view];
  const out: Filter[] = [];
  for (const key of ["year", "month", "region", "branch", "channel", "category"] as const) {
    const col = def[key];
    const value = f[key];
    if (col && value && !skip.includes(key)) out.push(eq(view, col, value));
  }
  return out;
}

function measureInput(view: ViewKey, m: M) {
  if (typeof m === "string") return { field: field(view, m), label: m };
  return { field: field(view, m.col), label: `${m.agg}_${m.col}`, aggregation: m.agg };
}

const num = (s: string | undefined) => {
  if (s === undefined || s === null || s === "") return null;
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

export async function getClient() {
  return incorta.forRequest(getRequest());
}

export async function q(client: IncortaUserClient, view: ViewKey, spec: QuerySpec): Promise<Row[]> {
  const measures = spec.measures.map((m) => measureInput(view, m));
  const filters = [...globalFilters(view, spec.filters, spec.skip), ...(spec.extra ?? [])];
  // No dimension → group by a constant so Incorta still returns one aggregated row.
  const dims = spec.dims?.length ? spec.dims : null;
  const rows = dims
    ? dims.map((col, i) => {
        const dim: { field?: string; formula?: string; label: string; sorting?: { field: string; dir: "asc" | "desc" }[] } =
          typeof col === "string" ? { field: field(view, col), label: col } : { formula: col.formula, label: col.label };
        if (i === 0 && spec.sortMeasure) {
          dim.sorting = [{ field: measures[spec.sortMeasure.index].field, dir: spec.sortMeasure.dir }];
        }
        return dim;
      })
    : [{ formula: "'All'", label: "_all" }];
  const res = await client.data.query(measures, {
    aggregate: true,
    rows,
    filters,
    sorting: spec.sortDims?.map((s) => ({ field: field(view, s.col), dir: s.dir ?? "asc" })),
    pageSize: spec.limit ?? 2000,
  });
  const nd = rows.length;
  return res.rows.map((r) => ({ d: r.slice(0, nd), m: r.slice(nd).map(num) }));
}

/** Flat (non-aggregated) extract — measures are plain columns. */
export async function flat(
  client: IncortaUserClient,
  view: ViewKey,
  cols: string[],
  opts: { filters?: GlobalFilters; extra?: Filter[]; sort?: { col: string; dir: "asc" | "desc" }[]; limit?: number },
) {
  const res = await client.data.query(
    cols.map((c) => ({ field: field(view, c), label: c })),
    {
      aggregate: false,
      filters: [...globalFilters(view, opts.filters), ...(opts.extra ?? [])],
      sorting: opts.sort?.map((s) => ({ field: field(view, s.col), dir: s.dir })),
      pageSize: opts.limit ?? 50,
    },
  );
  return { rows: res.rows, total: res.totalRows };
}

/** Flat extract of every matching row, paged in parallel. Stops at `maxRows`. */
export async function flatAll(
  client: IncortaUserClient,
  view: ViewKey,
  cols: string[],
  opts: { filters?: GlobalFilters; skip?: FilterKey[]; extra?: Filter[]; sort: { col: string; dir: "asc" | "desc" }[]; maxRows: number },
) {
  const page = 10_000;
  const base = {
    aggregate: false,
    filters: [...globalFilters(view, opts.filters, opts.skip), ...(opts.extra ?? [])],
    sorting: opts.sort.map((s) => ({ field: field(view, s.col), dir: s.dir })),
    pageSize: page,
  };
  const measures = cols.map((c) => ({ field: field(view, c), label: c }));
  const first = await client.data.query(measures, { ...base, startRow: 0 });
  const total = Math.min(first.totalRows, opts.maxRows);
  const starts: number[] = [];
  for (let s = page; s < total; s += page) starts.push(s);
  const rest = await Promise.all(starts.map((startRow) => client.data.query(measures, { ...base, startRow })));
  return { rows: [first.rows, ...rest.map((r) => r.rows)].flat(), total: first.totalRows, capped: first.totalRows > opts.maxRows };
}

/** Current vs prior-year window: selected year (default 2026) YTD vs same dates a year earlier. */
export function periods(f: GlobalFilters) {
  const y = f.year ? Number(f.year) : LAST_YEAR;
  const endMmdd = y === LAST_YEAR ? LAST_DATE_MMDD : "12-31";
  const endMonthly = y === LAST_YEAR ? "11-01" : "12-01";
  return {
    year: y,
    hasPrior: y > FIRST_YEAR,
    isYtd: y === LAST_YEAR,
    label: y === LAST_YEAR ? `${y} YTD` : String(y),
    cur: { from: `${y}-01-01`, to: `${y}-${endMmdd}`, toMonthly: `${y}-${endMonthly}` },
    prev: { from: `${y - 1}-01-01`, to: `${y - 1}-${endMmdd}`, toMonthly: `${y - 1}-${endMonthly}` },
  };
}

const MONTHS_TO_NOV = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"];

function windowFilters(view: ViewKey, w: { from: string; to: string; toMonthly: string }, year: number, ytd: boolean): Filter[] {
  const def = VIEWS[view];
  if (def.date) return [between(view, def.date, w.from, def.monthly ? w.toMonthly : w.to)];
  // Views without a date column (Payments): year + months-to-date.
  const out: Filter[] = [eq(view, def.year!, year)];
  if (ytd) out.push({ type: "fieldKey", fieldKey: field(view, def.month!), op: "IN_LIST", values: MONTHS_TO_NOV });
  return out;
}

/** Runs the same query for the current and prior windows and merges by dimension key. */
export async function yoy(client: IncortaUserClient, view: ViewKey, spec: QuerySpec, f: GlobalFilters) {
  const p = periods(f);
  const base = { ...spec, filters: f, skip: [...(spec.skip ?? []), "year" as const] };
  const [cur, prev] = await Promise.all([
    q(client, view, { ...base, extra: [...(spec.extra ?? []), ...windowFilters(view, p.cur, p.year, p.isYtd)] }),
    p.hasPrior
      ? q(client, view, { ...base, extra: [...(spec.extra ?? []), ...windowFilters(view, p.prev, p.year - 1, p.isYtd)] })
      : Promise.resolve([] as Row[]),
  ]);
  const prevMap = new Map(prev.map((r) => [r.d.join("|"), r.m]));
  return cur.map((r) => ({ d: r.d, cur: r.m, prev: prevMap.get(r.d.join("|")) ?? null }));
}

export function pctChange(cur: number | null | undefined, prev: number | null | undefined) {
  if (cur == null || prev == null || prev === 0) return null;
  return cur / prev - 1;
}

/** yyyy-MM month column per view (sparklines). */
const YM: Record<Exclude<ViewKey, "CL">, string> = {
  SO: "order_month",
  SI: "order_month",
  BDP: "month",
  PMP: "pm_month",
  IW: "iw_month",
  WE: "we_month",
  ST: "st_month",
  PU: "po_month",
  PA: "pay_month",
};

/** The 12 complete months ending at the selected period (Nov 2026 is partial, so 2026 ends at Oct). */
export function sparkMonths(f: GlobalFilters) {
  const y = f.year ? Number(f.year) : LAST_YEAR;
  const endM = y === LAST_YEAR ? 10 : 12;
  const out: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const idx = y * 12 + (endM - 1) - i;
    const yy = Math.floor(idx / 12);
    if (yy < FIRST_YEAR) continue;
    out.push(`${yy}-${String((idx % 12) + 1).padStart(2, "0")}`);
  }
  return out;
}

/**
 * Monthly series of predefined measures for KPI sparklines, keyed by KPI key.
 * Year/month filters are replaced by the trailing 12-month window.
 */
export async function sparks(
  client: IncortaUserClient,
  f: GlobalFilters,
  specs: Record<string, [Exclude<ViewKey, "CL">, M]>,
): Promise<Record<string, (number | null)[]>> {
  const months = sparkMonths(f);
  const byView = new Map<Exclude<ViewKey, "CL">, [string, M][]>();
  for (const [key, [view, m]] of Object.entries(specs)) byView.set(view, [...(byView.get(view) ?? []), [key, m]]);
  const out: Record<string, (number | null)[]> = {};
  await Promise.all(
    [...byView].map(async ([view, list]) => {
      const col = YM[view];
      const rows = await q(client, view, {
        dims: [col],
        measures: list.map(([, m]) => m),
        filters: f,
        skip: ["year", "month"],
        extra: [{ type: "fieldKey", fieldKey: field(view, col), op: "IN_LIST", values: months }],
        sortDims: [{ col }],
      }).catch(() => [] as Row[]);
      const map = new Map(rows.map((r) => [r.d[0], r.m]));
      list.forEach(([key], i) => {
        out[key] = months.map((mo) => map.get(mo)?.[i] ?? null);
      });
    }),
  );
  return out;
}

const DATA_END_DATE = `${LAST_YEAR}-${LAST_DATE_MMDD}`;

/**
 * Branches opened during the prior comparison window (or later): their YoY % compares
 * against a partial year, so they are left out of YoY rankings and colours.
 * Opening day = data end − (daily rows − 1), as each trading day is one row.
 */
export async function newBranches(client: IncortaUserClient, f: GlobalFilters): Promise<Set<string>> {
  const p = periods(f);
  const rows = await q(client, "BDP", { dims: ["branch_name"], measures: [{ col: "net_sales_sar", agg: "count" }] });
  const end = Date.parse(`${DATA_END_DATE}T00:00:00Z`);
  const prevStart = Date.parse(`${p.prev.from}T00:00:00Z`);
  const out = new Set<string>();
  for (const r of rows) {
    const days = r.m[0] ?? 0;
    const opened = end - (days - 1) * 86_400_000;
    if (opened > prevStart) out.add(r.d[0]);
  }
  return out;
}
