import type { Filter } from "@incorta/sdk";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";

import { getServerSession } from "../../server/auth";
import {
  between,
  field,
  flatAll,
  getClient,
  globalFilters,
  neq,
  pctChange,
  periods,
  q,
  sparks,
  yoy,
  type GlobalFilters,
  type Row,
} from "../../server/noir.server";
import { readTargets, writeTargets } from "../../server/targets.server";
import { dateText, int, MONTHS, num, pct, periodText, sar, signedPct, signedPp } from "../format";
import { both, t as tr, tv } from "../i18n";
import { changeText, FiltersSchema, type Kpi } from "./kpi";

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

const DATA_START = "2024-01-01";
const DATA_END = "2026-11-28";
const FY = 2026;

const v = (r: Row | undefined, i = 0) => r?.m[i] ?? null;
const n0 = (x: number | null | undefined) => x ?? 0;
const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const addDays = (iso: string, n: number) => new Date(ms(iso) + n * 86_400_000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86_400_000);
const monthsBetween = (a: string, b: string) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
const ratio = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null && b !== 0 ? a / b : null);
/** Wide chart row: one key per series. */
type SeriesRow = { [key: string]: string | number | null };

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Location-only filters, for tabs whose time window is fixed. */
const place = (f: GlobalFilters): GlobalFilters => ({ region: f.region, branch: f.branch });

function inList(view: "BDP", column: string, values: string[]): Filter {
  return { type: "fieldKey", fieldKey: field(view, column), op: "IN_LIST", values };
}

function mk(
  key: string,
  label: string,
  value: number | null,
  prev: number | null,
  format: Kpi["format"],
  change: Kpi["change"],
  higherIsBetter: boolean,
  note?: string,
): Kpi & { changeText: string } {
  const k: Kpi = { key, label, value, prev, format, change, higherIsBetter, note };
  return { ...k, changeText: changeText(k) };
}

/** Selected window as concrete dates (year default = all data; month narrows it). */
function window(f: GlobalFilters) {
  if (!f.year) {
    if (!f.month) return { from: DATA_START, to: DATA_END, monthIndex: null as number | null };
    return { from: DATA_START, to: DATA_END, monthIndex: MONTHS.indexOf(f.month) + 1 || null };
  }
  const y = Number(f.year);
  if (f.month) {
    const mi = MONTHS.indexOf(f.month) + 1;
    const last = new Date(Date.UTC(y, mi, 0)).toISOString().slice(0, 10);
    return { from: `${y}-${String(mi).padStart(2, "0")}-01`, to: last > DATA_END ? DATA_END : last, monthIndex: mi };
  }
  return { from: `${y}-01-01`, to: y === FY ? DATA_END : `${y}-12-31`, monthIndex: null };
}

/* -------------------------------------------------------------------------- */
/* Forecast & Targets                                                         */
/* -------------------------------------------------------------------------- */

const REMAINING_DAYS = daysBetween(DATA_END, `${FY}-12-31`); // 29 Nov – 31 Dec

export const getForecast = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const loc = place(f);
    const B = (from: string, to: string) => [between("BDP", "sales_date", from, to)];
    // Last 12 weeks vs the same weekdays a year earlier (364 days back).
    const recentFrom = addDays(DATA_END, -83);
    const [cur, ly, lyRest, recent, recentLy, last28, monthly] = await Promise.all([
      q(c, "BDP", { dims: ["branch_name", "region_name"], measures: ["branch_sales"], filters: loc, extra: B(`${FY}-01-01`, DATA_END) }),
      q(c, "BDP", { dims: ["branch_name"], measures: ["branch_sales"], filters: loc, extra: B(`${FY - 1}-01-01`, `${FY - 1}-11-28`) }),
      q(c, "BDP", { dims: ["branch_name", "month"], measures: ["branch_sales"], filters: loc, extra: B(`${FY - 1}-11-29`, `${FY - 1}-12-31`) }),
      q(c, "BDP", { dims: ["branch_name"], measures: ["branch_sales", { col: "net_sales_sar", agg: "count" }], filters: loc, extra: B(recentFrom, DATA_END) }),
      q(c, "BDP", {
        dims: ["branch_name"],
        measures: ["branch_sales", { col: "net_sales_sar", agg: "count" }],
        filters: loc,
        extra: B(addDays(recentFrom, -364), addDays(DATA_END, -364)),
      }),
      q(c, "BDP", { dims: ["branch_name"], measures: ["avg_daily_sales"], filters: loc, extra: B(addDays(DATA_END, -27), DATA_END) }),
      q(c, "BDP", { dims: ["month"], measures: ["branch_sales"], filters: loc, extra: B(`${FY - 1}-01-01`, DATA_END), sortDims: [{ col: "month" }] }),
    ]);

    const by = (rows: Row[]) => new Map(rows.map((r) => [r.d[0], r]));
    const lyM = by(ly);
    const recentM = by(recent);
    const recentLyM = by(recentLy);
    const runM = by(last28);
    const targets = await readTargets(FY, cur.map((r) => r.d[0]));

    const branches = cur
      .map((r) => {
        const branch = r.d[0];
        const ytd = n0(v(r));
        const lyYtd = v(lyM.get(branch));
        const restRows = lyRest.filter((x) => x.d[0] === branch);
        const lyNov = sum(restRows.filter((x) => x.d[1].endsWith("-11")).map((x) => v(x)));
        const lyDec = sum(restRows.filter((x) => x.d[1].endsWith("-12")).map((x) => v(x)));
        const rl = recentLyM.get(branch);
        const growth = rl && n0(v(rl, 1)) >= 80 && n0(v(rl)) > 0 && lyNov + lyDec > 0 ? n0(v(recentM.get(branch))) / n0(v(rl)) : null;
        const run = v(runM.get(branch));
        const fcNov = growth != null ? lyNov * growth : n0(run) * 2;
        const fcDec = growth != null ? lyDec * growth : n0(run) * 31;
        const forecast = ytd + fcNov + fcDec;
        const lyFull = lyYtd != null ? lyYtd + lyNov + lyDec : null;
        const target = targets.get(branch) ?? null;
        const needPerDay = target != null ? Math.max(0, (target - ytd) / REMAINING_DAYS) : null;
        return {
          branch,
          region: r.d[1],
          ytd,
          lyYtd,
          lyFull,
          fcNov,
          fcDec,
          forecast,
          vsLy: pctChange(forecast, lyFull),
          growth: growth != null ? growth - 1 : null,
          method: growth != null ? ("seasonal" as const) : ("run-rate" as const),
          target,
          attainment: ratio(forecast, target),
          gap: target != null ? forecast - target : null,
          runRate: run,
          needPerDay,
        };
      })
      .sort((a, b) => (a.attainment ?? 9) - (b.attainment ?? 9) || b.forecast - a.forecast);

    const ytd = sum(branches.map((b) => b.ytd));
    const lyYtd = sum(branches.map((b) => b.lyYtd));
    const fcNov = sum(branches.map((b) => b.fcNov));
    const fcDec = sum(branches.map((b) => b.fcDec));
    const forecast = ytd + fcNov + fcDec;
    const lyFull = sum(branches.map((b) => b.lyFull));
    const withT = branches.filter((b) => b.target != null);
    const tTotal = sum(withT.map((b) => b.target));
    const tForecast = sum(withT.map((b) => b.forecast));
    const onTrack = withT.filter((b) => (b.attainment ?? 0) >= 1).length;

    // Monthly: 2025 vs 2026 actual (Jan–Oct), Nov/Dec 2026 forecast.
    const mm = new Map(monthly.map((r) => [r.d[0], v(r)]));
    const trend = MONTHS.map((label, i) => {
      const k = String(i + 1).padStart(2, "0");
      const act = i < 10 ? (mm.get(`${FY}-${k}`) ?? null) : null;
      const fc = i === 9 ? act : i === 10 ? n0(mm.get(`${FY}-11`)) + fcNov : i === 11 ? fcDec : null;
      return { month: label, ly: mm.get(`${FY - 1}-${k}`) ?? null, actual: act, forecast: fc };
    });

    const behind = withT.filter((b) => (b.attainment ?? 0) < 1).sort((a, b) => n0(a.gap) - n0(b.gap));
    const takeaways = both(() => [
      tr("Full-year {fy} sales are forecast at {fc}, {chg} vs {ly} ({lyv}); YTD is {ytd}.", {
        fy: FY,
        fc: sar(forecast),
        chg: signedPct(pctChange(forecast, lyFull)),
        ly: FY - 1,
        lyv: sar(lyFull),
        ytd: signedPct(pctChange(ytd, lyYtd)),
      }),
      withT.length
        ? tr("{a} of {b} branches with a target are on track; the network is forecast at {pct} of target.", { a: onTrack, b: withT.length, pct: pct(ratio(tForecast, tTotal), 0) })
        : tr("No branch targets are set yet — add them in the table below to track attainment."),
      behind.length
        ? tr("{branch} has the biggest shortfall ({gap}); it needs {need} a day vs {now} a day now.", {
            branch: tv(behind[0].branch),
            gap: sar(Math.abs(n0(behind[0].gap))),
            need: sar(behind[0].needPerDay),
            now: sar(behind[0].runRate),
          })
        : tr("The remaining {n} days should add about {v}, based on last year's late-year pattern adjusted for recent growth.", { n: REMAINING_DAYS, v: sar(fcNov + fcDec) }),
    ]);

    const kpis = both(() => [
      mk("ytd", tr("{fy} YTD sales", { fy: FY }), ytd, lyYtd, "sar", "pct", true),
      mk("fc", tr("{fy} forecast", { fy: FY }), forecast, lyFull, "sar", "pct", true, tr("vs {y} full year", { y: FY - 1 })),
      mk("rest", tr("Rest of year (fcst)"), fcNov + fcDec, null, "sar", "none", true, `${dateText("2026-11-29")} – ${dateText("2026-12-31")}`),
      mk("att", tr("Forecast vs target"), ratio(tForecast, tTotal), null, "pct", "none", true, withT.length ? tr("{n} branches with targets", { n: withT.length }) : tr("no targets set")),
      mk("on", tr("Branches on track"), withT.length ? onTrack : null, null, "int", "none", true, withT.length ? tr("of {n}", { n: withT.length }) : undefined),
    ]);

    return { kpis, takeaways, trend, branches, remainingDays: REMAINING_DAYS };
  });

export const setTargets = createServerFn({ method: "POST" })
  .validator(
    z.object({
      items: z
        .array(z.object({ branch: z.string().min(1).max(200), target: z.number().positive().max(1e10).nullable() }))
        .min(1)
        .max(200),
    }),
  )
  .handler(async ({ data }) => {
    const session = await getServerSession(getRequest());
    if (!session) throw new Error("Sign in to edit targets.");
    // Row security: only branches this user can see may be edited.
    const c = await getClient();
    const visible = await q(c, "BDP", { dims: ["branch_name"], measures: ["branch_sales"], extra: [between("BDP", "sales_date", `${FY}-01-01`, DATA_END)] });
    const allowed = new Set(visible.map((r) => r.d[0]));
    if (data.items.some((i) => !allowed.has(i.branch))) throw new Error("You can only set targets for branches you can see.");
    await writeTargets(FY, data.items, session.user.email ?? session.user.sub);
    return { saved: data.items.length };
  });

/* -------------------------------------------------------------------------- */
/* New branch ramp-up                                                         */
/* -------------------------------------------------------------------------- */

const TOTAL_DAYS = daysBetween(DATA_START, DATA_END) + 1;
const LAST_FULL_MONTH = "2026-10";

export const getRampUp = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const reg: GlobalFilters = { region: f.region };
    const [days, monthly] = await Promise.all([
      q(c, "BDP", { dims: ["branch_name", "region_name", "branch_type"], measures: [{ col: "net_sales_sar", agg: "count" }], filters: reg }),
      q(c, "BDP", { dims: ["branch_name", "month"], measures: ["avg_daily_sales"], filters: reg, extra: [between("BDP", "sales_date", DATA_START, DATA_END)], limit: 5000 }),
    ]);

    // A branch trading every day since 1 Jan 2024 is established; otherwise its first day is DATA_END − (days − 1).
    const all = days.map((r) => {
      const d = n0(v(r));
      return { branch: r.d[0], region: r.d[1], type: r.d[2], days: d, opened: addDays(DATA_END, -(d - 1)), isNew: d < TOTAL_DAYS };
    });
    const established = all.filter((b) => !b.isNew).map((b) => b.branch);
    const newOnes = all.filter((b) => b.isNew && (!f.branch || b.branch === f.branch));

    const ytd = [between("BDP", "sales_date", `${FY}-01-01`, DATA_END)];
    const [bench, estPerf, perf] = await Promise.all([
      established.length
        ? q(c, "BDP", { dims: ["month"], measures: ["avg_daily_sales"], filters: reg, extra: [inList("BDP", "branch_name", established), between("BDP", "sales_date", DATA_START, DATA_END)] })
        : Promise.resolve([] as Row[]),
      established.length
        ? q(c, "BDP", { measures: ["labour_cost_percentage", "sales_per_labour_hours", "branch_aov"], filters: reg, extra: [inList("BDP", "branch_name", established), ...ytd] })
        : Promise.resolve([] as Row[]),
      newOnes.length
        ? q(c, "BDP", {
            dims: ["branch_name"],
            measures: ["branch_sales", "labour_cost_percentage", "sales_per_labour_hours", "branch_aov"],
            filters: reg,
            extra: [inList("BDP", "branch_name", newOnes.map((b) => b.branch)), ...ytd],
          })
        : Promise.resolve([] as Row[]),
    ]);

    const benchM = new Map(bench.map((r) => [r.d[0], v(r)]));
    const perfM = new Map(perf.map((r) => [r.d[0], r]));

    const curves = new Map<number, SeriesRow>();
    const calendar = new Map<string, SeriesRow>();
    for (const [m, b] of benchM) calendar.set(m, { month: m, Established: b });

    const branches = newOnes
      .map((b) => {
        const openMonth = b.opened.slice(0, 7);
        const pts = monthly
          .filter((r) => r.d[0] === b.branch && r.d[1] >= openMonth)
          .sort((a, z) => a.d[1].localeCompare(z.d[1]))
          .map((r) => ({ month: r.d[1], idx: monthsBetween(openMonth, r.d[1]) + 1, sales: v(r), index: ratio(v(r), benchM.get(r.d[1])) }));
        for (const p of pts) {
          if (p.month > LAST_FULL_MONTH) continue;
          const row = curves.get(p.idx) ?? { idx: p.idx };
          row[b.branch] = p.index;
          curves.set(p.idx, row);
          const cal = calendar.get(p.month) ?? { month: p.month };
          cal[b.branch] = p.sales;
          calendar.set(p.month, cal);
        }
        const full = pts.filter((p) => p.month <= LAST_FULL_MONTH);
        const latest = full[full.length - 1];
        const to80 = full.find((p) => (p.index ?? 0) >= 0.8);
        const pr = perfM.get(b.branch);
        return {
          branch: b.branch,
          region: b.region,
          type: b.type,
          opened: b.opened,
          monthsOpen: latest?.idx ?? 0,
          latestIndex: latest?.index ?? null,
          monthsTo80: to80?.idx ?? null,
          ytdSales: v(pr),
          labour: v(pr, 1),
          splh: v(pr, 2),
          aov: v(pr, 3),
        };
      })
      .sort((a, z) => z.opened.localeCompare(a.opened));

    const est = { labour: v(estPerf[0]), splh: v(estPerf[0], 1), aov: v(estPerf[0], 2) };
    const reached = branches.filter((b) => b.monthsTo80 != null);
    const newest = branches[0];
    const weakest = [...branches].sort((a, z) => n0(a.latestIndex) - n0(z.latestIndex))[0];

    const takeaways = both(() =>
      branches.length
        ? [
            reached.length
              ? tr("{n} branches have opened since Jan 2024; {r} reached 80% of an established branch's daily sales, taking {m} months on average.", {
                  n: branches.length,
                  r: reached.length,
                  m: num(sum(reached.map((b) => b.monthsTo80)) / reached.length, 1),
                })
              : tr("{n} branches have opened since Jan 2024; none has reached 80% of an established branch's daily sales yet.", { n: branches.length }),
            weakest
              ? tr((weakest.latestIndex ?? 0) < 0.8 ? "{branch} trades at {pct} of an established branch (Oct 2026) — still ramping." : "{branch} trades at {pct} of an established branch (Oct 2026).", {
                  branch: tv(weakest.branch),
                  pct: pct(weakest.latestIndex, 0),
                })
              : tr("No full month of trading yet for the newest branch."),
            newest
              ? tr("Newest: {branch} (opened {date}); labour cost {a} vs {b} at established branches.", {
                  branch: tv(newest.branch),
                  date: dateText(newest.opened),
                  a: pct(newest.labour),
                  b: pct(est.labour),
                })
              : "",
          ].filter(Boolean)
        : [
            tr("Every branch in this view has traded since 1 Jan 2024, so there is no ramp-up to compare."),
            tr("Select a different region to see newer branches."),
            tr("Ramp-up uses months since each branch's first sale."),
          ],
    );

    const kpis = both(() => [
      mk("new", tr("New branches"), branches.length, null, "int", "none", true, tr("opened after 1 Jan 2024")),
      mk("to80", tr("Avg months to 80%"), reached.length ? sum(reached.map((b) => b.monthsTo80)) / reached.length : null, null, "num", "none", false, tr("{n} reached", { n: reached.length })),
      mk("idx", tr("Weakest ramp index"), weakest?.latestIndex ?? null, null, "pct", "none", true, weakest ? tv(weakest.branch) : undefined),
      mk("splh", tr("Established SPLH"), est.splh, null, "num", "none", true, tr("{period} benchmark", { period: periodText("2026 YTD") })),
    ]);

    return {
      kpis,
      takeaways,
      branches,
      established: { ...est, count: established.length, names: established },
      curves: [...curves.values()].sort((a, z) => Number(a.idx) - Number(z.idx)),
      calendar: [...calendar.values()].filter((r) => String(r.month) <= LAST_FULL_MONTH).sort((a, z) => String(a.month).localeCompare(String(z.month))),
    };
  });

/* -------------------------------------------------------------------------- */
/* Product basket                                                             */
/* -------------------------------------------------------------------------- */

const BASKET_DAYS = 28;
const BASKET_MAX_ROWS = 150_000;
const SEP = "\u0001";

function basketWindow(f: GlobalFilters) {
  const y = f.year ? Number(f.year) : FY;
  if (f.month) {
    const mi = MONTHS.indexOf(f.month) + 1;
    const last = new Date(Date.UTC(y, mi, 0)).toISOString().slice(0, 10);
    return { from: `${y}-${String(mi).padStart(2, "0")}-01`, to: last > DATA_END ? DATA_END : last };
  }
  const to = y === FY ? DATA_END : `${y}-12-31`;
  return { from: addDays(to, -(BASKET_DAYS - 1)), to };
}

const BUNDLE_MIN_ORDERS = 30;
const BUNDLE_TOP = 15;
const STRONG_LIFT = 1.2;
const FOOD_CATS = new Set(["Bakery", "Desserts"]);
/** Measures per Incorta query when counting pair unions. */
const PAIR_BATCH = 48;

/** Full selected period for bundles: the selected month, else the whole year (default 2026 YTD). */
function bundleWindow(f: GlobalFilters) {
  const y = f.year ? Number(f.year) : FY;
  if (f.month) return basketWindow({ ...f, year: String(y) });
  return { from: `${y}-01-01`, to: y === FY ? DATA_END : `${y}-12-31` };
}

/**
 * Drink + food pairs over the whole period, counted in Incorta rather than from an
 * order-line extract: orders with both = |A| + |B| − |orders with A or B|, each a
 * distinct order count. Pairs from the same drink family never qualify (drinks only
 * pair with Bakery and Desserts).
 */
async function bundlePairs(c: Awaited<ReturnType<typeof getClient>>, f: GlobalFilters, w: { from: string; to: string }) {
  const skip = ["year", "month", "category"] as const;
  const extra = [between("SI", "order_date", w.from, w.to)];
  const [prod, tot] = await Promise.all([
    q(c, "SI", { dims: ["product_name", "category_name", "drink_or_food"], measures: [{ col: "order_id", agg: "distinct" }], filters: f, skip: [...skip], extra }),
    q(c, "SO", { measures: ["orders"], filters: f, skip: ["year", "month"], extra: [between("SO", "order_date", w.from, w.to)] }),
  ]);
  const N = n0(v(tot[0]));
  const count = new Map(prod.map((r) => [r.d[0], n0(v(r))]));
  const big = prod.filter((r) => n0(v(r)) >= BUNDLE_MIN_ORDERS);
  const drinks = big.filter((r) => /bever|drink/i.test(r.d[2])).map((r) => ({ name: r.d[0], cat: r.d[1] }));
  const foods = big.filter((r) => FOOD_CATS.has(r.d[1])).map((r) => ({ name: r.d[0], cat: r.d[1] }));
  const cands = drinks.flatMap((a) => foods.map((b) => ({ a, b })));

  const productField = field("SI", "product_name");
  const base = globalFilters("SI", f, [...skip]).concat(extra);
  const batches: (typeof cands)[] = [];
  for (let i = 0; i < cands.length; i += PAIR_BATCH) batches.push(cands.slice(i, i + PAIR_BATCH));
  const unions = (
    await Promise.all(
      batches.map(async (batch) => {
        const res = await c.data.query(
          batch.map((p, i) => ({
            field: field("SI", "order_id"),
            aggregation: "distinct" as const,
            label: `u${i}`,
            filters: [{ type: "fieldKey" as const, fieldKey: productField, op: "IN_LIST" as const, values: [p.a.name, p.b.name] }],
          })),
          { aggregate: true, rows: [{ formula: "'All'", label: "_all" }], filters: base, pageSize: 1 },
        );
        const row = res.rows[0] ?? [];
        return batch.map((_, i) => Number(row[i + 1] ?? Number.NaN));
      }),
    )
  ).flat();

  const pairs = cands
    .map(({ a, b }, i) => {
      const na = n0(count.get(a.name));
      const nb = n0(count.get(b.name));
      const u = unions[i];
      const n = Number.isFinite(u) ? Math.max(0, na + nb - u) : 0;
      return { from: a.name, to: b.name, fromCat: a.cat, toCat: b.cat, orders: n, confidence: ratio(n, na), lift: N && na && nb ? (n * N) / (na * nb) : null };
    })
    .filter((p) => p.orders >= BUNDLE_MIN_ORDERS)
    .sort((x, y) => y.orders - x.orders)
    .slice(0, BUNDLE_TOP);
  return { pairs, strong: pairs.some((p) => n0(p.lift) >= STRONG_LIFT), window: w, orders: N };
}

export const getBasket = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const w = basketWindow(f);
    const empty = w.from > w.to;
    const bw = bundleWindow(f);
    const [lines, bySize, ipo, ipoTrend, bundles] = await Promise.all([
      empty
        ? Promise.resolve({ rows: [] as string[][], total: 0, capped: false })
        : flatAll(c, "SI", ["order_id", "product_name", "category_name", "drink_or_food", "channel"], {
            filters: f,
            skip: ["year", "month", "category"],
            extra: [between("SI", "order_date", w.from, w.to)],
            sort: [{ col: "order_id", dir: "asc" }],
            maxRows: BASKET_MAX_ROWS,
          }),
      q(c, "SO", { dims: ["items_count"], measures: ["orders", "avg_order_val"], filters: f, skip: ["year", "month"], extra: [between("SO", "order_date", w.from, w.to)] }),
      yoy(c, "SO", { measures: ["items_per_order", "avg_order_val", "orders"] }, f),
      q(c, "SO", { dims: ["order_month"], measures: ["items_per_order"], filters: f, skip: ["year", "month"], extra: [between("SO", "order_date", "2025-01-01", DATA_END)], sortDims: [{ col: "order_month" }] }),
      bw.from > bw.to ? Promise.resolve({ pairs: [], strong: false, window: bw, orders: 0 }) : bundlePairs(c, f, bw),
    ]);

    // Build baskets. A capped extract may cut the last order short, so drop it.
    type Basket = { products: Set<string>; cats: Set<string>; drink: boolean; food: boolean; channel: string };
    const baskets = new Map<string, Basket>();
    let lastId = "";
    for (const [id, product, cat, dof, channel] of lines.rows) {
      let b = baskets.get(id);
      if (!b) {
        b = { products: new Set(), cats: new Set(), drink: false, food: false, channel };
        baskets.set(id, b);
      }
      b.products.add(product);
      b.cats.add(cat);
      if (/drink|bever/i.test(dof)) b.drink = true;
      else b.food = true;
      lastId = id;
    }
    if (lines.capped && lastId) baskets.delete(lastId);

    const N = baskets.size;
    const pCount = new Map<string, number>();
    const pCat = new Map<string, string>();
    const pairs = new Map<string, number>();
    const cCount = new Map<string, number>();
    const cPair = new Map<string, number>();
    const attach = new Map<string, { drinks: number; withFood: number }>();
    for (const [, b] of baskets) {
      const ps = [...b.products].sort();
      for (const p of ps) pCount.set(p, (pCount.get(p) ?? 0) + 1);
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const k = `${ps[i]} ${ps[j]}`;
        pairs.set(k, (pairs.get(k) ?? 0) + 1);
      }
      const cs = [...b.cats];
      for (const a of cs) {
        cCount.set(a, (cCount.get(a) ?? 0) + 1);
        for (const z of cs) if (a !== z) cPair.set(`${a} ${z}`, (cPair.get(`${a} ${z}`) ?? 0) + 1);
      }
      if (b.drink) {
        const a = attach.get(b.channel) ?? { drinks: 0, withFood: 0 };
        a.drinks++;
        if (b.food) a.withFood++;
        attach.set(b.channel, a);
      }
    }
    for (const [id, product, cat] of lines.rows) if (baskets.has(id)) pCat.set(product, cat);

    const minCount = Math.max(15, Math.round(N * 0.002));
    const pairList = [...pairs]
      .map(([k, n]) => {
        const [a, b] = k.split(" ");
        const na = n0(pCount.get(a));
        const nb = n0(pCount.get(b));
        // Report the stronger direction: "of buyers of X, Y% also take Y".
        const [from, to, nFrom] = n / na >= n / nb ? [a, b, na] : [b, a, nb];
        return { from, to, fromCat: pCat.get(from) ?? "", toCat: pCat.get(to) ?? "", orders: n, support: n / N, confidence: n / nFrom, lift: N ? (n * N) / (na * nb) : 0 };
      })
      .filter((p) => p.orders >= minCount);
    const topPairs = [...pairList].sort((a, b) => b.orders - a.orders).slice(0, 12);

    const cats = [...cCount].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const catMatrix = cats.map((a) => ({
      cat: a,
      values: Object.fromEntries(cats.map((z) => [z, a === z ? null : ratio(cPair.get(`${a} ${z}`) ?? 0, cCount.get(a))])),
    }));

    const attachList = [...attach]
      .map(([channel, a]) => ({ channel, rate: a.withFood / a.drinks, orders: a.drinks }))
      .sort((a, b) => b.rate - a.rate);

    // AOV by basket size, folding 5+ (total sales rebuilt from AOV × orders).
    const sizes = new Map<string, { orders: number; sales: number }>();
    for (const r of bySize) {
      const n = Number(r.d[0]);
      const key = n >= 5 ? "5+" : String(n);
      const s = sizes.get(key) ?? { orders: 0, sales: 0 };
      s.orders += n0(v(r));
      s.sales += n0(v(r)) * n0(v(r, 1));
      sizes.set(key, s);
    }
    const sizeList = ["1", "2", "3", "4", "5+"]
      .filter((k) => sizes.has(k))
      .map((k) => {
        const s = sizes.get(k) as { orders: number; sales: number };
        return { size: k === "1" ? "1 item" : `${k} items`, orders: s.orders, aov: ratio(s.sales, s.orders) };
      });
    const totalOrders = sum(sizeList.map((s) => s.orders));
    const single = sizes.get("1");
    const multiOrders = totalOrders - n0(single?.orders);
    const multiSales = sum([...sizes].filter(([k]) => k !== "1").map(([, s]) => s.sales));
    const singleAov = single ? ratio(single.sales, single.orders) : null;
    const multiAov = ratio(multiSales, multiOrders);

    const k0 = ipo[0];
    const top = topPairs[0];
    const bestBundle = bundles.pairs.filter((p) => n0(p.lift) >= STRONG_LIFT).sort((a, b) => n0(b.lift) - n0(a.lift))[0];
    const weakAttach = attachList[attachList.length - 1];
    const takeaways = both(() =>
      N
        ? [
            tr("{pct} of orders have 2+ items, and they average {a} vs {b} for a single item.", { pct: pct(ratio(multiOrders, totalOrders), 0), a: sar(multiAov), b: sar(singleAov) }),
            top
              ? tr("{from} + {to} is the most common pair ({n} orders); {pct} of {from} buyers add {to}.", {
                  from: tv(top.from),
                  to: tv(top.to),
                  n: int(top.orders),
                  pct: pct(top.confidence, 0),
                })
              : tr("No product pair is frequent enough to call out yet."),
            bestBundle
              ? weakAttach
                ? tr("Bundle idea: {from} + {to} sell together {x}× more than chance; food attach is weakest on {channel} ({pct}).", {
                    from: tv(bestBundle.from),
                    to: tv(bestBundle.to),
                    x: num(bestBundle.lift ?? null, 1),
                    channel: tv(weakAttach.channel),
                    pct: pct(weakAttach.rate, 0),
                  })
                : tr("Bundle idea: {from} + {to} sell together {x}× more than chance.", { from: tv(bestBundle.from), to: tv(bestBundle.to), x: num(bestBundle.lift, 1) })
              : weakAttach
                ? tr("Food attach to drinks is weakest on {channel} ({pct}) — the best upsell target.", { channel: tv(weakAttach.channel), pct: pct(weakAttach.rate, 0) })
                : "",
          ].filter(Boolean)
        : [tr("No orders in the selected window."), tr("Try a different month or clear the filters."), tr("Basket analysis looks at items bought in the same order.")],
    );

    const kpis = both(() => [
      mk("orders", tr("Orders analysed"), N, null, "int", "none", true, `${dateText(w.from)} – ${dateText(w.to)}`),
      mk("multi", tr("Multi-item orders"), ratio(multiOrders, totalOrders), null, "pct", "none", true),
      mk("ipo", tr("Items per order"), k0?.cur[0] ?? null, k0?.prev?.[0] ?? null, "num", "pct", true, periodText(periods(f).label)),
      mk("aovm", tr("AOV, 2+ items"), multiAov, null, "sar", "none", true, singleAov != null ? tr("vs {aov} for single-item orders", { aov: sar(singleAov, 0) }) : undefined),
    ]);

    return {
      kpis,
      takeaways,
      window: w,
      capped: lines.capped,
      topPairs,
      bundles,
      cats,
      catMatrix,
      attach: attachList,
      sizes: sizeList,
      ipoTrend: ipoTrend.map((r) => ({ month: r.d[0], ipo: v(r) })),
    };
  });

/* -------------------------------------------------------------------------- */
/* Shift planner                                                              */
/* -------------------------------------------------------------------------- */

export const getShiftPlanner = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const sparkP = sparks(c, f, { labour: ["BDP", "labour_cost_percentage"], splh: ["BDP", "sales_per_labour_hours"] });
    const hh = (col: string) => ({ formula: `formatDate(${field("ST", col)}, "HH")`, label: col });
    const [demand, supply, stBranches, perBranch, lab] = await Promise.all([
      q(c, "SO", { dims: ["order_weekday_no", "order_hour"], measures: ["orders"], filters: f, skip: ["channel"] }),
      q(c, "ST", { dims: ["st_weekday_no", hh("start_ts"), hh("end_ts")], measures: ["shifts", "total_hours"], filters: f, limit: 5000 }),
      q(c, "ST", { dims: ["branch_name1"], measures: ["shifts"], filters: f }),
      q(c, "BDP", {
        dims: ["branch_name", "region_name"],
        measures: [{ col: "orders", agg: "sum" }, { col: "labour_hours", agg: "sum" }],
        filters: f,
      }),
      yoy(c, "BDP", { measures: ["labour_cost_percentage", "sales_per_labour_hours"] }, f),
    ]);

    // How many of each weekday fall in the window (to turn totals into per-day averages).
    const w = window(f);
    const wdCount = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let d = w.from; d <= w.to; d = addDays(d, 1)) {
      if (w.monthIndex && Number(d.slice(5, 7)) !== w.monthIndex) continue;
      wdCount[new Date(ms(d)).getUTCDay() + 1]++;
    }
    const nBranches = Math.max(1, stBranches.length);

    const orders = new Map<string, number>();
    for (const r of demand) {
      const k = `${Number(r.d[0])}|${Number(r.d[1])}`;
      orders.set(k, (orders.get(k) ?? 0) + n0(v(r)));
    }
    // Spread each shift group across the hours it covers; overnight hours roll into the next weekday.
    const staff = new Map<string, number>();
    for (const r of supply) {
      const wd = Number(r.d[0]);
      const sh = Number(r.d[1]);
      let eh = Number(r.d[2]);
      if (!wd || !Number.isFinite(sh) || !Number.isFinite(eh)) continue;
      if (eh <= sh) eh += 24;
      const span = eh - sh;
      const shifts = n0(v(r));
      const scale = span * shifts > 0 ? n0(v(r, 1)) / (span * shifts) : 1;
      for (let h = sh; h < eh; h++) {
        const day = h >= 24 ? (wd % 7) + 1 : wd;
        const k = `${day}|${h % 24}`;
        staff.set(k, (staff.get(k) ?? 0) + shifts * scale);
      }
    }

    const hourSet = new Set<number>();
    for (const [k, n] of orders) if (n > 0) hourSet.add(Number(k.split("|")[1]));
    // Trading day starts early morning; show 05:00 → 04:00.
    const hours = [...hourSet].sort((a, b) => ((a + 19) % 24) - ((b + 19) % 24));

    type Cell = { wd: number; day: string; hour: number; orders: number; staffHours: number; perStaff: number | null; ordersPerBranch: number; staffPerBranch: number };
    const cells: Cell[] = [];
    for (let wd = 1; wd <= 7; wd++) {
      for (const h of hours) {
        const k = `${wd}|${h}`;
        const o = orders.get(k) ?? 0;
        const s = staff.get(k) ?? 0;
        const days = Math.max(1, wdCount[wd] * nBranches);
        cells.push({ wd, day: WEEKDAYS[wd - 1], hour: h, orders: o, staffHours: s, perStaff: s > 0 ? o / s : null, ordersPerBranch: o / days, staffPerBranch: s / days });
      }
    }
    const rated = cells.filter((x) => x.perStaff != null && x.orders > 0).map((x) => x.perStaff as number).sort((a, b) => a - b);
    const median = rated.length ? rated[Math.floor(rated.length / 2)] : null;
    const suggest = (x: (typeof cells)[number]) =>
      median ? (x.orders / median - x.staffHours) / Math.max(1, wdCount[x.wd] * nBranches) : null;
    const withStaff = cells.filter((x) => x.perStaff != null && x.staffPerBranch >= 0.2);
    const under = [...withStaff].sort((a, b) => n0(b.perStaff) - n0(a.perStaff)).slice(0, 6).map((x) => ({ ...x, change: suggest(x) }));
    const over = [...withStaff].sort((a, b) => n0(a.perStaff) - n0(b.perStaff)).slice(0, 6).map((x) => ({ ...x, change: suggest(x) }));
    const uncovered = cells.filter((x) => x.orders > 0 && x.staffHours === 0).length;

    const byHour = hours.map((h) => {
      const hc = cells.filter((x) => x.hour === h);
      const days = Math.max(1, sum(wdCount) * nBranches);
      return { hour: `${String(h).padStart(2, "0")}:00`, orders: sum(hc.map((x) => x.orders)) / days, staff: sum(hc.map((x) => x.staffHours)) / days };
    });

    const totalOrders = sum(cells.map((x) => x.orders));
    const totalStaff = sum(cells.map((x) => x.staffHours));
    const lowCut = median != null ? median * 0.5 : null;
    const idle = lowCut != null ? sum(cells.filter((x) => x.perStaff != null && x.perStaff < lowCut).map((x) => x.staffHours)) : null;
    const peak = [...byHour].sort((a, b) => b.orders - a.orders)[0];

    const branches = perBranch
      .map((r) => ({ branch: r.d[0], region: r.d[1], value: ratio(v(r), v(r, 1)) }))
      .filter((b) => b.value != null)
      .sort((a, b) => n0(b.value) - n0(a.value)) as { branch: string; region: string; value: number }[];

    const L = lab[0];
    const u = under[0];
    const o = over[0];
    const hhmm = (h: number) => `${String(h).padStart(2, "0")}:00`;
    const takeaways = both(() =>
      cells.length
        ? [
            peak
              ? tr("Demand peaks at {hour} with {orders} orders per branch-hour, covered by {staff} staff on average.", {
                  hour: peak.hour,
                  orders: num(peak.orders, 1),
                  staff: num(peak.staff, 1),
                })
              : "",
            u
              ? tr("Most stretched: {day} {hour} ({a} orders per staff-hour vs {b} typical) — add ~{n} staff per branch.", {
                  day: tv(u.day),
                  hour: hhmm(u.hour),
                  a: num(u.perStaff, 1),
                  b: num(median, 1),
                  n: num(Math.max(0, n0(u.change)), 1),
                })
              : "",
            o && idle != null
              ? tr("Quietest staffed slot is {day} {hour}; {pct} of staff-hours fall in slots under half the typical workload.", {
                  day: tv(o.day),
                  hour: hhmm(o.hour),
                  pct: pct(ratio(idle, totalStaff), 0),
                })
              : "",
          ].filter(Boolean)
        : [tr("No orders or shifts in the selected window.")],
    );

    const spark = await sparkP;
    const kpis = both(() =>
      [
        mk("ops", tr("Orders per staff-hour"), ratio(totalOrders, totalStaff), null, "num", "none", true),
        mk("labour", tr("Labour cost %"), L?.cur[0] ?? null, L?.prev?.[0] ?? null, "pct", "pp", false, periodText(periods(f).label)),
        mk("splh", tr("Sales per labour hour"), L?.cur[1] ?? null, L?.prev?.[1] ?? null, "num", "pct", true),
        mk("idle", tr("Low-workload hours"), ratio(idle, totalStaff), null, "pct", "none", false, tr("share of staff-hours")),
        mk("unc", tr("Uncovered slots"), uncovered, null, "int", "none", false, tr("orders but no rostered staff")),
      ].map((x) => ({ ...x, spark: spark[x.key] })),
    );

    return { kpis, takeaways, cells, hours, median, under, over, byHour, branches, nBranches };
  });

/* -------------------------------------------------------------------------- */
/* Campaign results                                                           */
/* -------------------------------------------------------------------------- */

export const getCampaigns = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const loc = place(f);
    const [promoDays, daily] = await Promise.all([
      q(c, "SI", {
        dims: ["promotion", "order_date"],
        measures: ["product_revenue", { col: "discount_sar", agg: "sum" }, "units_sold"],
        filters: loc,
        extra: [neq("SI", "promotion", "No Promotion")],
        limit: 5000,
      }),
      q(c, "BDP", { dims: ["sales_date"], measures: ["branch_sales"], filters: loc, limit: 2000 }),
    ]);

    const sales = new Map(daily.map((r) => [r.d[0].slice(0, 10), n0(v(r))]));
    const avgOf = (dates: string[]) => {
      const xs = dates.map((d) => sales.get(d)).filter((x): x is number => x != null);
      return xs.length ? sum(xs) / xs.length : null;
    };
    const range = (from: string, to: string) => {
      const out: string[] = [];
      for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
      return out;
    };

    const groups = new Map<string, { dates: Set<string>; revenue: number; discount: number; units: number }>();
    for (const r of promoDays) {
      const name = r.d[0]?.trim();
      if (!name || name === "No Promotion") continue;
      const g = groups.get(name) ?? { dates: new Set(), revenue: 0, discount: 0, units: 0 };
      g.dates.add(r.d[1].slice(0, 10));
      g.revenue += n0(v(r));
      g.discount += n0(v(r, 1));
      g.units += n0(v(r, 2));
      groups.set(name, g);
    }

    const wsel = window(f);
    const campaigns = [...groups]
      .map(([name, g]) => {
        const dates = [...g.dates].sort();
        const start = dates[0];
        const end = dates[dates.length - 1];
        const days = range(start, end);
        const pre = range(addDays(start, -28), addDays(start, -1));
        const during = avgOf(days);
        const before = avgOf(pre);
        const ly = avgOf(days.map((d) => addDays(d, -364)));
        const lyPre = avgOf(pre.map((d) => addDays(d, -364)));
        const lift = pctChange(during, before);
        // Seasonality-adjusted: how much better than last year's same-period pattern.
        const expected = before != null && ly != null && lyPre ? before * (ly / lyPre) : before;
        const adjLift = pctChange(during, expected);
        const incremental = during != null && expected != null ? (during - expected) * days.length : null;
        return {
          name,
          start,
          end,
          days: days.length,
          revenue: g.revenue,
          discount: g.discount,
          units: g.units,
          dailyDuring: during,
          dailyBefore: before,
          lift,
          adjLift,
          seasonal: ly != null && lyPre != null,
          incremental,
          returnPerSar: incremental != null && g.discount > 0 ? incremental / g.discount : null,
          series: range(addDays(start, -21), addDays(end, 14))
            .filter((d) => d <= DATA_END)
            .map((d) => ({ date: d, sales: sales.get(d) ?? null, ly: sales.get(addDays(d, -364)) ?? null, during: d >= start && d <= end })),
        };
      })
      .filter((x) => x.start >= wsel.from && x.start <= wsel.to && (!wsel.monthIndex || Number(x.start.slice(5, 7)) === wsel.monthIndex))
      .sort((a, b) => b.start.localeCompare(a.start));

    const ranked = [...campaigns].filter((x) => (x.adjLift ?? x.lift) != null).sort((a, b) => n0(b.adjLift ?? b.lift) - n0(a.adjLift ?? a.lift));
    const totalInc = sum(campaigns.map((x) => x.incremental));
    const totalDisc = sum(campaigns.map((x) => x.discount));
    const losers = campaigns.filter((x) => x.returnPerSar != null && x.returnPerSar < 1);
    const best = ranked[0];
    const worst = ranked[ranked.length - 1];

    const takeaways = both(() =>
      campaigns.length
        ? [
            tr("{n} campaigns added an estimated {inc} in sales for {disc} of discount — {x} back per riyal given away.", {
              n: campaigns.length,
              inc: sar(totalInc),
              disc: sar(totalDisc),
              x: sar(ratio(totalInc, totalDisc), 1),
            }),
            best ? tr("{name} delivered the strongest lift ({pct} vs expected daily sales).", { name: best.name, pct: signedPct(best.adjLift ?? best.lift) }) : "",
            losers.length
              ? worst
                ? tr("{n} campaigns returned less than the discount cost, weakest: {name} ({pct}).", { n: losers.length, name: worst.name, pct: signedPct(worst.adjLift ?? worst.lift) })
                : tr("{n} campaigns returned less than the discount cost.", { n: losers.length })
              : tr("Every measurable campaign returned more in extra sales than it gave away in discount."),
          ].filter(Boolean)
        : [
            tr("No campaigns started in the selected period."),
            tr("Clear the Year/Month filters to see all campaigns."),
            tr("Campaigns are matched to sales by the promotion recorded on each order line."),
          ],
    );

    const kpis = both(() => [
      mk("n", tr("Campaigns"), campaigns.length, null, "int", "none", true),
      mk("rev", tr("Promo revenue"), sum(campaigns.map((x) => x.revenue)), null, "sar", "none", true),
      mk("disc", tr("Discount given"), totalDisc, null, "sar", "none", false),
      mk("inc", tr("Incremental sales (est.)"), totalInc, null, "sar", "none", true, tr("seasonality-adjusted")),
      mk("roi", tr("Return per SAR discount"), ratio(totalInc, totalDisc), null, "num", "none", true),
    ]);

    return { kpis, takeaways, campaigns };
  });

/* -------------------------------------------------------------------------- */
/* Supplier scorecard                                                         */
/* -------------------------------------------------------------------------- */

const grade = (r: number | null) => (r == null ? null : r >= 0.95 ? "A" : r >= 0.9 ? "B" : r >= 0.85 ? "C" : "D");

export const getSuppliers = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const sparkP = sparks(c, f, { spend: ["PU", "purchase_value"], ot: ["PU", "on_time_delivery_rate"], late: ["PU", "late_deliveries"], delay: ["PU", "avg_delay_days"], lines: ["PU", "po_lines"] });
    const M = ["purchase_value", "on_time_delivery_rate", "late_deliveries", "avg_delay_days", "po_lines"];
    const span = [between("PU", "order_date", DATA_START, DATA_END)];
    const [net, bySup, byCat, trendSup, trendNet, heat] = await Promise.all([
      yoy(c, "PU", { measures: M }, f),
      yoy(c, "PU", { dims: ["supplier_name", "category_supplied"], measures: M }, f),
      yoy(c, "PU", { dims: ["category_name"], measures: ["purchase_value", { col: "quantity", agg: "sum" }] }, f),
      q(c, "PU", { dims: ["po_month", "supplier_name"], measures: ["on_time_delivery_rate"], filters: f, skip: ["year", "month"], extra: span, limit: 3000 }),
      q(c, "PU", { dims: ["po_month"], measures: ["on_time_delivery_rate"], filters: f, skip: ["year", "month"], extra: span, sortDims: [{ col: "po_month" }] }),
      q(c, "PU", { dims: ["supplier_name", "region_name"], measures: ["on_time_delivery_rate"], filters: f }),
    ]);

    const suppliers = bySup
      .map((r) => ({
        supplier: r.d[0],
        category: r.d[1],
        spend: r.cur[0],
        onTime: r.cur[1],
        onTimePrev: r.prev?.[1] ?? null,
        late: r.cur[2],
        delay: r.cur[3],
        lines: r.cur[4],
        grade: grade(r.cur[1]),
      }))
      .sort((a, b) => n0(a.onTime) - n0(b.onTime));
    const worst = suppliers.slice(0, 2).map((s) => s.supplier);

    const trendMap = new Map<string, SeriesRow>();
    for (const r of trendNet) trendMap.set(r.d[0], { month: r.d[0], Network: v(r) });
    for (const r of trendSup) {
      if (!worst.includes(r.d[1])) continue;
      const row = trendMap.get(r.d[0]) ?? { month: r.d[0] };
      row[r.d[1]] = v(r);
      trendMap.set(r.d[0], row);
    }
    const trend = [...trendMap.values()].sort((a, b) => String(a.month).localeCompare(String(b.month)));

    const regions = [...new Set(heat.map((r) => r.d[1]))].sort();
    const heatRows = suppliers.map((s) => ({
      supplier: s.supplier,
      values: Object.fromEntries(regions.map((rg) => [rg, v(heat.find((r) => r.d[0] === s.supplier && r.d[1] === rg))])),
    }));

    const unitCost = byCat
      .map((r) => {
        const cur = ratio(r.cur[0], r.cur[1]);
        const prev = r.prev ? ratio(r.prev[0], r.prev[1]) : null;
        return { category: r.d[0], cur, prev, change: pctChange(cur, prev) };
      })
      .filter((x) => x.change != null)
      .sort((a, b) => n0(b.change) - n0(a.change));

    const n = net[0];
    const p = periods(f);
    const w = suppliers[0];
    const costUp = unitCost[0];
    const takeaways = both(() =>
      suppliers.length
        ? [
            n?.prev
              ? tr("{pct} of deliveries arrived on time in {period} ({pp} vs LY), with {late} late.", {
                  pct: pct(n?.cur[1]),
                  period: periodText(p.label),
                  pp: signedPp(n0(n.cur[1]) - n0(n.prev[1])),
                  late: int(n?.cur[2]),
                })
              : tr("{pct} of deliveries arrived on time in {period} (no prior year), with {late} late.", { pct: pct(n?.cur[1]), period: periodText(p.label), late: int(n?.cur[2]) }),
            w ? tr("{supplier} is the weakest supplier at {pct} on time (grade {grade}), averaging {d} days late.", { supplier: w.supplier, pct: pct(w.onTime), grade: w.grade, d: num(w.delay, 1) }) : "",
            costUp && (costUp.change ?? 0) > 0
              ? tr("{category} unit cost rose most: {pct} vs the prior year.", { category: tv(costUp.category), pct: signedPct(costUp.change) })
              : tr("Unit costs are flat or falling across categories vs the prior year."),
          ].filter(Boolean)
        : [tr("No purchase orders in the selected period.")],
    );

    const spark = await sparkP;
    const kpis = both(() =>
      [
        mk("spend", tr("Purchase value"), n?.cur[0] ?? null, n?.prev?.[0] ?? null, "sar", "pct", false, periodText(p.label)),
        mk("ot", tr("On-time delivery"), n?.cur[1] ?? null, n?.prev?.[1] ?? null, "pct", "pp", true),
        mk("late", tr("Late deliveries"), n?.cur[2] ?? null, n?.prev?.[2] ?? null, "int", "pct", false),
        mk("delay", tr("Avg delay (days)"), n?.cur[3] ?? null, n?.prev?.[3] ?? null, "num", "pct", false),
        mk("lines", tr("PO lines"), n?.cur[4] ?? null, n?.prev?.[4] ?? null, "int", "pct", true),
      ].map((x) => ({ ...x, spark: spark[x.key] })),
    );

    return { kpis, takeaways, suppliers, trend, worst, regions, heatRows, unitCost, spend: [...suppliers].sort((a, b) => n0(b.spend) - n0(a.spend)) };
  });
