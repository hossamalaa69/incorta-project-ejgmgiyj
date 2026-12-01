import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { changeText, FiltersSchema, kpi, type Kpi } from "./kpi";

import { int, monthLabel, num, pct, PARTIAL_MONTH, periodText, sar, sarFull, signedPct, signedPp } from "../format";
import { both, t as tr, tv } from "../i18n";
import {
  between,
  eq,
  flat,
  getClient,
  neq,
  newBranches,
  pctChange,
  periods,
  q,
  sparks,
  yoy,
  type GlobalFilters,
  type Row,
} from "../../server/noir.server";

export { FiltersSchema, changeText, kpi, type Filters, type Kpi } from "./kpi";

const v = (r: Row | undefined, i = 0) => r?.m[i] ?? null;
const n0 = (x: number | null | undefined) => x ?? 0;
const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b ?? 0), 0);

/* -------------------------------------------------------------------------- */
/* Filter options                                                             */
/* -------------------------------------------------------------------------- */

export const getFilterOptions = createServerFn({ method: "POST" }).handler(async () => {
  const c = await getClient();
  const [years, branches, channels, categories] = await Promise.all([
    q(c, "SO", { dims: ["order_year"], measures: ["orders"], sortDims: [{ col: "order_year" }] }),
    q(c, "SO", {
      dims: ["region_name", "branch_name"],
      measures: ["orders"],
      sortDims: [{ col: "region_name" }, { col: "branch_name" }],
    }),
    q(c, "SO", { dims: ["channel"], measures: ["orders"], sortMeasure: { index: 0, dir: "desc" } }),
    q(c, "SI", { dims: ["category_name"], measures: ["units_sold"], sortMeasure: { index: 0, dir: "desc" } }),
  ]);
  return {
    years: years.map((r) => r.d[0]),
    regions: [...new Set(branches.map((r) => r.d[0]))],
    branches: branches.map((r) => ({ region: r.d[0], name: r.d[1] })),
    channels: channels.map((r) => r.d[0]),
    categories: categories.map((r) => r.d[0]),
  };
});

/* -------------------------------------------------------------------------- */
/* Tab 1 — Executive Overview                                                 */
/* -------------------------------------------------------------------------- */

export const getOverview = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const p = periods(f);
    const [so, si, bdp, iw, cl, pu, monthly, regions, branches, fresh, channels, loyalty, spark] = await Promise.all([
      yoy(c, "SO", { measures: ["total_sales", "orders", "avg_order_val"] }, f),
      yoy(c, "SI", { measures: ["margin_percentage"] }, f),
      yoy(c, "BDP", { measures: ["labour_cost_percentage"] }, f),
      yoy(c, "IW", { measures: ["waste_rate"] }, f),
      q(c, "CL", { measures: ["lost_customer_percentage"], filters: f }),
      yoy(c, "PU", { measures: ["on_time_delivery_rate"] }, f),
      q(c, "SO", { dims: ["order_month"], measures: ["total_sales"], filters: f, sortDims: [{ col: "order_month" }] }),
      yoy(c, "SO", { dims: ["region_name"], measures: ["total_sales"] }, f),
      yoy(c, "SO", { dims: ["branch_name", "region_name"], measures: ["total_sales"] }, f),
      newBranches(c, f),
      q(c, "SO", { dims: ["order_year", "channel"], measures: ["total_sales"], filters: f, sortDims: [{ col: "order_year" }] }),
      q(c, "SO", {
        dims: ["order_year"],
        measures: ["orders", "loyalty_order_percentage"],
        filters: f,
        sortDims: [{ col: "order_year" }],
      }),
      sparks(c, f, {
        sales: ["SO", "total_sales"],
        orders: ["SO", "orders"],
        aov: ["SO", "avg_order_val"],
        margin: ["SI", "margin_percentage"],
        labour: ["BDP", "labour_cost_percentage"],
        waste: ["IW", "waste_rate"],
        ontime: ["PU", "on_time_delivery_rate"],
      }),
    ]);

    const kpis: Kpi[] = [
      kpi("sales", "Total Sales", so[0], 0, "sar", "pct", true),
      kpi("orders", "Orders", so[0], 1, "int", "pct", true),
      kpi("aov", "Avg Order Value", so[0], 2, "sar", "pct", true),
      kpi("margin", "Margin %", si[0], 0, "pct", "pp", true),
      kpi("labour", "Labour Cost %", bdp[0], 0, "pct", "pp", false),
      kpi("waste", "Waste Rate %", iw[0], 0, "pct", "pp", false, "Stocked items"),
      {
        key: "lost",
        label: "Lost Customer %",
        value: v(cl[0]),
        prev: null,
        format: "pct",
        change: "none",
        higherIsBetter: false,
        note: "Current snapshot",
      },
      kpi("ontime", "On-time Delivery %", pu[0], 0, "pct", "pp", true),
    ];

    const monthlyRows = monthly
      .filter((r) => r.d[0] !== PARTIAL_MONTH)
      .map((r) => ({ year: r.d[0].slice(0, 4), month: Number(r.d[0].slice(5, 7)), sales: v(r) }));

    const regionRows = regions
      .map((r) => ({ region: r.d[0], sales: n0(r.cur[0]), prev: r.prev?.[0] ?? null, yoy: pctChange(r.cur[0], r.prev?.[0]) }))
      .sort((a, b) => b.sales - a.sales);

    const branchGrowth = branches
      .filter((r) => !fresh.has(r.d[0]))
      .map((r) => ({ branch: r.d[0], region: r.d[1], sales: n0(r.cur[0]), yoy: pctChange(r.cur[0], r.prev?.[0]) }))
      .filter((r) => r.yoy != null)
      .sort((a, b) => (b.yoy ?? 0) - (a.yoy ?? 0));
    const top5 = branchGrowth.slice(0, 5);
    const bottom5 = branchGrowth.length > 5 ? branchGrowth.slice(-5).reverse() : [];

    const channelNames = [...new Set(channels.map((r) => r.d[1]))];
    const channelByYear = [...new Set(channels.map((r) => r.d[0]))].map((year) => {
      const rows = channels.filter((r) => r.d[0] === year);
      const total = sum(rows.map((r) => v(r)));
      const row: Record<string, number | string> = { year: year === String(periods({}).year) ? `${year} YTD` : year };
      for (const ch of channelNames) row[ch] = total ? n0(v(rows.find((r) => r.d[1] === ch))) / total : 0;
      return row;
    });
    // Order channels by latest-year share so the biggest sits at the base of the stack.
    const latest = channelByYear[channelByYear.length - 1] ?? {};
    channelNames.sort((a, b) => Number(latest[b] ?? 0) - Number(latest[a] ?? 0));

    const loyaltyRows = loyalty.map((r) => ({
      year: r.d[0] === String(periods({}).year) ? `${r.d[0]} YTD` : r.d[0],
      orders: v(r, 0),
      loyalty: v(r, 1),
    }));

    // Takeaways
    const k = Object.fromEntries(kpis.map((x) => [x.key, x]));
    const lFirst = loyaltyRows[0];
    const lLast = loyaltyRows[loyaltyRows.length - 1];
    const worst = bottom5[0] ?? branchGrowth[branchGrowth.length - 1];
    const t = both(() => {
      const out: string[] = [];
      const period = periodText(p.label);
      const g = pctChange(k.sales.value, k.sales.prev);
      out.push(
        p.hasPrior && g != null
          ? tr(g >= 0 ? "Sales for {period} reached {sales}, up {pct} vs the same period last year, on {orders} orders at {aov} AOV." : "Sales for {period} reached {sales}, down {pct} vs the same period last year, on {orders} orders at {aov} AOV.", {
              period,
              sales: sar(k.sales.value),
              pct: pct(Math.abs(g)),
              orders: int(k.orders.value),
              aov: sar(k.aov.value, 1),
            })
          : tr("Sales for {period} reached {sales} on {orders} orders at {aov} AOV.", { period, sales: sar(k.sales.value), orders: int(k.orders.value), aov: sar(k.aov.value, 1) }),
      );
      if (regionRows.length > 1) {
        const fastest = [...regionRows].filter((r) => r.yoy != null).sort((a, b) => (b.yoy ?? 0) - (a.yoy ?? 0))[0];
        out.push(
          fastest
            ? tr("{region} is the largest region at {sales}; {fast} is growing fastest ({pct}).", {
                region: tv(regionRows[0].region),
                sales: sar(regionRows[0].sales),
                fast: tv(fastest.region),
                pct: signedPct(fastest.yoy),
              })
            : tr("{region} is the largest region at {sales}.", { region: tv(regionRows[0].region), sales: sar(regionRows[0].sales) }),
        );
      } else if (top5.length) {
        out.push(tr("{branch} leads branch growth at {pct}.", { branch: tv(top5[0].branch), pct: signedPct(top5[0].yoy) }));
      }
      if (lFirst && lLast && lFirst !== lLast) {
        const vars = { a: pct(lFirst.loyalty), ya: lFirst.year, b: pct(lLast.loyalty), yb: lLast.year, branch: worst ? tv(worst.branch) : "", pct: worst ? signedPct(worst.yoy) : "" };
        out.push(
          worst && (worst.yoy ?? 0) < 0
            ? tr("Loyalty Order % climbed from {a} ({ya}) to {b} ({yb}), while {branch} is the weakest branch at {pct}.", vars)
            : tr("Loyalty Order % climbed from {a} ({ya}) to {b} ({yb}).", vars),
        );
      } else if (worst) {
        out.push(tr("{branch} has the weakest growth at {pct}.", { branch: tv(worst.branch), pct: signedPct(worst.yoy) }));
      }
      return out;
    });

    return {
      period: p.label,
      priorLabel: p.hasPrior ? `${p.year - 1} same period` : null,
      kpis: kpis.map((x) => ({ ...x, changeText: changeText(x), spark: spark[x.key] })),
      monthly: monthlyRows,
      regions: regionRows,
      top5,
      bottom5,
      newBranches: [...fresh].filter((b) => branches.some((r) => r.d[0] === b)),
      channels: channelNames,
      channelByYear,
      loyalty: loyaltyRows,
      takeaways: t,
    };
  });

/* -------------------------------------------------------------------------- */
/* Tab 2 — Branch Performance                                                 */
/* -------------------------------------------------------------------------- */

export const getBranches = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const p = periods(f);
    const trendFilters: GlobalFilters = { region: f.region, branch: f.branch };
    const [bdp, aov, heat, typeDaypart, may26, may25, fresh] = await Promise.all([
      yoy(
        c,
        "BDP",
        {
          dims: ["branch_name", "region_name", "branch_type"],
          measures: ["branch_sales", "sales_per_labour_hours", "labour_cost_percentage"],
        },
        f,
      ),
      yoy(c, "SO", { dims: ["branch_name"], measures: ["avg_order_val"] }, f),
      q(c, "SO", { dims: ["order_weekday_no", "order_weekday", "order_hour"], measures: ["orders"], filters: f }),
      q(c, "SO", { dims: ["branch_type", "order_daypart"], measures: ["total_sales"], filters: f }),
      q(c, "BDP", {
        dims: ["branch_name"],
        measures: ["branch_sales"],
        filters: trendFilters,
        extra: [between("BDP", "sales_date", "2026-05-01", "2026-10-31")],
      }),
      q(c, "BDP", {
        dims: ["branch_name"],
        measures: ["branch_sales"],
        filters: trendFilters,
        extra: [between("BDP", "sales_date", "2025-05-01", "2025-10-31")],
      }),
      newBranches(c, f),
    ]);

    const aovMap = new Map(aov.map((r) => [r.d[0], r.cur[0]]));
    const table = bdp
      .map((r) => ({
        branch: r.d[0],
        region: r.d[1],
        type: r.d[2],
        sales: n0(r.cur[0]),
        yoy: fresh.has(r.d[0]) ? null : pctChange(r.cur[0], r.prev?.[0]),
        isNew: fresh.has(r.d[0]),
        aov: aovMap.get(r.d[0]) ?? null,
        splh: r.cur[1],
        labour: r.cur[2],
      }))
      .sort((a, b) => b.sales - a.sales);

    const heatmap = heat.map((r) => ({ weekdayNo: Number(r.d[0]), weekday: r.d[1], hour: Number(r.d[2]), orders: n0(v(r)) }));

    const dayparts = ["Morning", "Afternoon", "Evening", "Late Night"].filter((d) =>
      typeDaypart.some((r) => r.d[1] === d),
    );
    const types = [...new Set(typeDaypart.map((r) => r.d[0]))]
      .map((type) => {
        const row: Record<string, number | string> = { type };
        let total = 0;
        for (const d of dayparts) {
          const val = n0(v(typeDaypart.find((r) => r.d[0] === type && r.d[1] === d)));
          row[d] = val;
          total += val;
        }
        row.total = total;
        return row;
      })
      .sort((a, b) => Number(b.total) - Number(a.total));

    // Worst-trending branch: lowest May–Oct 2026 vs May–Oct 2025 growth.
    const prevMap = new Map(may25.map((r) => [r.d[0], v(r)]));
    const trendRank = may26
      .filter((r) => !fresh.has(r.d[0]))
      .map((r) => ({ branch: r.d[0], growth: pctChange(v(r), prevMap.get(r.d[0])) }))
      .filter((r) => r.growth != null)
      .sort((a, b) => (a.growth ?? 0) - (b.growth ?? 0));
    const worst = trendRank[0] ?? null;
    let worstTrend: { month: string; label: string; y2025: number | null; y2026: number | null; partial: boolean }[] = [];
    if (worst) {
      const rows = await q(c, "SO", {
        dims: ["order_month"],
        measures: ["total_sales"],
        filters: { ...trendFilters, branch: worst.branch, channel: f.channel },
        extra: [between("SO", "order_date", "2025-01-01", "2026-11-28")],
        sortDims: [{ col: "order_month" }],
      });
      const by = new Map(rows.map((r) => [r.d[0], v(r)]));
      worstTrend = Array.from({ length: 11 }, (_, i) => {
        const mm = String(i + 1).padStart(2, "0");
        const m26 = `2026-${mm}`;
        return {
          month: mm,
          label: monthLabel(m26).replace(" 2026", ""),
          y2025: by.get(`2025-${mm}`) ?? null,
          y2026: by.get(m26) ?? null,
          partial: m26 === PARTIAL_MONTH,
        };
      });
    }

    const over45 = table.filter((r) => (r.labour ?? 0) > 0.45);
    const lowSplh = [...table].filter((r) => r.splh != null).sort((a, b) => (a.splh ?? 0) - (b.splh ?? 0))[0];
    const peak = [...heatmap].sort((a, b) => b.orders - a.orders)[0];
    const t = both(() => {
      const out: string[] = [];
      if (table[0])
        out.push(
          tr("{branch} is the top branch at {sales} ({period}); {a} of {b} branches run Labour Cost % above 45%.", {
            branch: tv(table[0].branch),
            sales: sar(table[0].sales),
            period: periodText(p.label),
            a: over45.length,
            b: table.length,
          }),
        );
      if (lowSplh)
        out.push(
          tr("{branch} has the lowest productivity: {v} per labour hour with labour at {pct} of sales.", { branch: tv(lowSplh.branch), v: sar(lowSplh.splh), pct: pct(lowSplh.labour) }),
        );
      const parts: string[] = [];
      if (peak) parts.push(tr("Peak demand is {day} at {hour}.", { day: tv(peak.weekday), hour: `${String(peak.hour).padStart(2, "0")}:00` }));
      if (worst) parts.push(tr("{branch} is the worst-trending branch: {pct} for May–Oct 2026 vs 2025.", { branch: tv(worst.branch), pct: signedPct(worst.growth) }));
      if (parts.length) out.push(parts.join(" "));
      return out;
    });

    return {
      period: p.label,
      table,
      heatmap,
      dayparts,
      types,
      worst: worst ? { ...worst, trend: worstTrend } : null,
      takeaways: t,
    };
  });

export const getDrill = createServerFn({ method: "POST" })
  .validator(FiltersSchema.extend({ drillRegion: z.string().optional(), drillBranch: z.string().optional() }))
  .handler(async ({ data }) => {
    const { drillRegion, drillBranch, ...f } = data;
    const c = await getClient();
    if (drillBranch) {
      const rows = await q(c, "SO", {
        dims: ["order_month"],
        measures: ["total_sales"],
        filters: f,
        extra: [eq("SO", "branch_name", drillBranch)],
        sortDims: [{ col: "order_month" }],
      });
      return { level: "month" as const, rows: rows.map((r) => ({ name: monthLabel(r.d[0]), key: r.d[0], sales: n0(v(r)) })) };
    }
    if (drillRegion) {
      const rows = await q(c, "SO", {
        dims: ["branch_name"],
        measures: ["total_sales"],
        filters: f,
        extra: [eq("SO", "region_name", drillRegion)],
        sortMeasure: { index: 0, dir: "desc" },
      });
      return { level: "branch" as const, rows: rows.map((r) => ({ name: r.d[0], key: r.d[0], sales: n0(v(r)) })) };
    }
    const rows = await q(c, "SO", {
      dims: ["region_name"],
      measures: ["total_sales"],
      filters: f,
      sortMeasure: { index: 0, dir: "desc" },
    });
    return { level: "region" as const, rows: rows.map((r) => ({ name: r.d[0], key: r.d[0], sales: n0(v(r)) })) };
  });

/* -------------------------------------------------------------------------- */
/* Tab 3 — Menu & Promotions                                                  */
/* -------------------------------------------------------------------------- */

export const getMenu = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const [top, products, monthCat, seasonal, promos, promoDays, cats, heat] = await Promise.all([
      q(c, "SI", {
        dims: ["product_name"],
        measures: ["product_revenue", "margin_percentage"],
        filters: f,
        sortMeasure: { index: 0, dir: "desc" },
        limit: 10,
      }),
      q(c, "SI", {
        dims: ["product_name", "category_name"],
        measures: ["units_sold", "margin_percentage", "product_revenue", "gross_margin"],
        filters: f,
      }),
      q(c, "SI", { dims: ["order_month", "category_name"], measures: ["product_revenue"], filters: f, sortDims: [{ col: "order_month" }] }),
      q(c, "SI", {
        dims: ["order_month"],
        measures: ["units_sold"],
        filters: f,
        extra: [eq("SI", "seasonal_item", "Seasonal")],
        sortDims: [{ col: "order_month" }],
      }),
      q(c, "SI", {
        dims: ["promotion"],
        measures: ["product_revenue", { col: "discount_sar", agg: "sum" }],
        filters: f,
        extra: [neq("SI", "promotion", "No Promotion")],
        sortMeasure: { index: 0, dir: "desc" },
      }),
      // Promo days = distinct trading dates per promotion (one row per promotion × date).
      q(c, "SI", {
        dims: ["promotion", "order_date"],
        measures: ["units_sold"],
        filters: f,
        extra: [neq("SI", "promotion", "No Promotion")],
        limit: 5000,
      }),
      q(c, "SI", {
        dims: ["category_name"],
        measures: ["margin_percentage", "product_revenue", "promo_revenue_percentage"],
        filters: f,
        sortMeasure: { index: 0, dir: "desc" },
      }),
      q(c, "SI", { dims: ["category_name", "order_daypart"], measures: ["units_sold"], filters: f }),
    ]);

    const totalRevenue = sum(cats.map((r) => v(r, 1)));
    const totalMargin = sum(products.map((r) => v(r, 3)));

    const productRows = products.map((r) => ({
      product: r.d[0],
      category: r.d[1],
      units: n0(v(r, 0)),
      margin: v(r, 1),
      revenue: n0(v(r, 2)),
    }));
    const avgUnits = productRows.length ? sum(productRows.map((r) => r.units)) / productRows.length : 0;
    const overallMargin = totalRevenue ? totalMargin / totalRevenue : 0;
    const quadrant = (r: { units: number; margin: number | null }) => {
      const hiU = r.units >= avgUnits;
      const hiM = (r.margin ?? 0) >= overallMargin;
      return hiU && hiM ? "Stars" : hiU ? "Workhorses" : hiM ? "Puzzles" : "Dogs";
    };
    const menu = productRows.map((r) => ({ ...r, quadrant: quadrant(r) }));

    const categories = cats.map((r) => r.d[0]);
    const monthKeys = [...new Set(monthCat.map((r) => r.d[0]))];
    const revenueByMonth = monthKeys.map((m) => {
      const row: Record<string, number | string> = { month: m };
      for (const cat of categories) row[cat] = n0(v(monthCat.find((r) => r.d[0] === m && r.d[1] === cat)));
      return row;
    });

    const daysMap = new Map<string, number>();
    for (const r of promoDays) daysMap.set(r.d[0], (daysMap.get(r.d[0]) ?? 0) + 1);
    const promoRows = promos.filter((r) => r.d[0]).map((r) => {
      const revenue = n0(v(r, 0));
      const days = daysMap.get(r.d[0]) ?? null;
      return {
        promotion: r.d[0],
        revenue,
        discount: n0(v(r, 1)),
        share: totalRevenue ? revenue / totalRevenue : null,
        days,
        perDay: days ? revenue / days : null,
      };
    });

    const dayparts = ["Morning", "Afternoon", "Evening", "Late Night"];
    const heatRows = heat.map((r) => ({ category: r.d[0], daypart: r.d[1], units: n0(v(r)) }));

    const promoTotal = sum(promoRows.map((r) => r.revenue));
    const bestPerDay = [...promoRows].filter((r) => r.perDay != null).sort((a, b) => n0(b.perDay) - n0(a.perDay))[0];
    const t = both(() => {
      const out: string[] = [];
      if (top[0]) out.push(tr("{product} is the #1 product at {rev} revenue and {pct} margin.", { product: tv(top[0].d[0]), rev: sar(v(top[0])), pct: pct(v(top[0], 1)) }));
      if (cats.length > 1) {
        const hi = cats[0];
        const lo = cats[cats.length - 1];
        const stars = menu.filter((m) => m.quadrant === "Stars").length;
        out.push(
          tr("{hi} earns the highest margin ({a}) and {lo} the lowest ({b}); {stars} of {n} products are Stars.", {
            hi: tv(hi.d[0]),
            a: pct(v(hi)),
            lo: tv(lo.d[0]),
            b: pct(v(lo)),
            stars,
            n: menu.length,
          }),
        );
      }
      if (promoRows.length) {
        const vars = {
          pct: pct(totalRevenue ? promoTotal / totalRevenue : null),
          disc: sar(sum(promoRows.map((r) => r.discount))),
          promo: bestPerDay?.promotion ?? "",
          v: sar(bestPerDay?.perDay),
        };
        out.push(
          bestPerDay
            ? tr("Promotions generated {pct} of revenue at {disc} in discounts; {promo} returns the most per promo day ({v}).", vars)
            : tr("Promotions generated {pct} of revenue at {disc} in discounts.", vars),
        );
      }
      return out;
    });

    return {
      top: top.map((r) => ({ product: r.d[0], revenue: n0(v(r)), margin: v(r, 1) })),
      menu,
      avgUnits,
      overallMargin,
      categories,
      revenueByMonth,
      seasonal: seasonal.map((r) => ({ month: r.d[0], units: n0(v(r)) })),
      promos: promoRows,
      catMargin: cats.map((r) => ({ category: r.d[0], margin: v(r, 0), revenue: n0(v(r, 1)) })),
      heat: heatRows,
      dayparts: dayparts.filter((d) => heatRows.some((h) => h.daypart === d)),
      takeaways: t,
    };
  });

/* -------------------------------------------------------------------------- */
/* Tab 4 — Customers & Loyalty                                                */
/* -------------------------------------------------------------------------- */

const SEGMENT_ORDER = ["Champions", "Loyal", "Regular", "New", "At Risk", "Lost"];

export const getCustomers = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const winbackFilters = [eq("CL", "rfm_segment", "At Risk"), eq("CL", "cl_opt_in", "Yes")];
    const [kpiRows, seg, tier, ageGender, lostRegion, lostBranch, loyaltyMonth, winback, winbackTotals] = await Promise.all([
      q(c, "CL", {
        measures: ["cutomers_count", "avg_lifetime_spent", "avg_visits", "lost_customer_percentage", "at_risk_customer"],
        filters: f,
      }),
      q(c, "CL", { dims: ["rfm_segment"], measures: ["cutomers_count", "avg_lifetime_spent"], filters: f }),
      q(c, "CL", { dims: ["loyalty_tier"], measures: ["cutomers_count"], filters: f, sortMeasure: { index: 0, dir: "desc" } }),
      q(c, "CL", { dims: ["age_band", "gender"], measures: ["cutomers_count"], filters: f, sortDims: [{ col: "age_band" }] }),
      q(c, "CL", {
        dims: ["home_region"],
        measures: ["lost_customer_percentage", "cutomers_count"],
        filters: f,
        sortMeasure: { index: 0, dir: "desc" },
      }),
      q(c, "CL", {
        dims: ["branch_name"],
        measures: ["lost_customer_percentage", "cutomers_count"],
        filters: f,
        sortMeasure: { index: 0, dir: "desc" },
      }),
      q(c, "SO", {
        dims: ["order_month"],
        measures: ["loyalty_order_percentage"],
        filters: f,
        sortDims: [{ col: "order_month" }],
      }),
      flat(c, "CL", ["customer_id", "loyalty_tier", "branch_name", "last_order_date", "recency_days", "frequency", "monetary_sar"], {
        filters: f,
        extra: winbackFilters,
        sort: [{ col: "monetary_sar", dir: "desc" }],
        limit: 25,
      }),
      q(c, "CL", { measures: ["cutomers_count", { col: "monetary_sar", agg: "sum" }], filters: f, extra: winbackFilters }),
    ]);

    const k = kpiRows[0];
    const segments = SEGMENT_ORDER.map((s) => seg.find((r) => r.d[0] === s))
      .concat(seg.filter((r) => !SEGMENT_ORDER.includes(r.d[0])))
      .filter((r): r is Row => !!r)
      .map((r) => ({ segment: r.d[0], customers: n0(v(r, 0)), avgSpend: v(r, 1) }));

    const genders = [...new Set(ageGender.map((r) => r.d[1]))];
    const ageBands = [...new Set(ageGender.map((r) => r.d[0]))].map((band) => {
      const row: Record<string, number | string> = { band };
      for (const g of genders) row[g] = n0(v(ageGender.find((r) => r.d[0] === band && r.d[1] === g)));
      return row;
    });

    const champ = segments.find((s) => s.segment === "Champions");
    const lost = segments.find((s) => s.segment === "Lost");
    const wb = winbackTotals[0];
    const worstBranch = lostBranch[0];
    const t = both(() => {
      const out: string[] = [
        tr("{n} customers average {spend} lifetime spend over {visits} visits; {lost} are Lost and {risk} At Risk.", {
          n: int(v(k, 0)),
          spend: sarFull(v(k, 1)),
          visits: num(v(k, 2)),
          lost: pct(v(k, 3)),
          risk: pct(v(k, 4)),
        }),
      ];
      if (champ && lost && lost.avgSpend)
        out.push(
          tr("Champions spend {a} on average — {x}× a Lost customer ({b}).", { a: sarFull(champ.avgSpend), x: num(n0(champ.avgSpend) / lost.avgSpend), b: sarFull(lost.avgSpend) }),
        );
      const vars = { n: int(v(wb, 0)), v: sar(v(wb, 1)), branch: worstBranch ? tv(worstBranch.d[0]) : "", pct: worstBranch ? pct(v(worstBranch)) : "" };
      out.push(
        worstBranch
          ? tr("{n} opted-in At-Risk customers worth {v} lifetime are ready for win-back; {branch} has the highest Lost % ({pct}).", vars)
          : tr("{n} opted-in At-Risk customers worth {v} lifetime are ready for win-back.", vars),
      );
      return out;
    });

    return {
      kpis: {
        customers: v(k, 0),
        avgSpend: v(k, 1),
        avgVisits: v(k, 2),
        lost: v(k, 3),
        atRisk: v(k, 4),
      },
      segments,
      tiers: tier.map((r) => ({ tier: r.d[0], customers: n0(v(r)) })),
      genders,
      ageBands,
      lostRegion: lostRegion.map((r) => ({ name: r.d[0], lost: v(r, 0), customers: n0(v(r, 1)) })),
      lostBranch: lostBranch.map((r) => ({ name: r.d[0], lost: v(r, 0), customers: n0(v(r, 1)) })),
      loyaltyMonth: loyaltyMonth.map((r) => ({ month: r.d[0], loyalty: v(r) })),
      winback: winback.rows.map((r) => ({
        id: r[0],
        tier: r[1],
        branch: r[2],
        lastOrder: (r[3] ?? "").slice(0, 10),
        recency: Number.parseFloat(r[4]),
        visits: Number.parseFloat(r[5]),
        spend: Number.parseFloat(r[6]),
      })),
      winbackCount: v(wb, 0),
      winbackValue: v(wb, 1),
      takeaways: t,
    };
  });

/* -------------------------------------------------------------------------- */
/* Tab 5 — Operations                                                         */
/* -------------------------------------------------------------------------- */

export const getOperations = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const p = periods(f);
    const [iw, pu, st, pa, methods, topWaste, reasons, monthly, suppliers, hours, spark] = await Promise.all([
      yoy(c, "IW", { measures: ["waste_cost", "waste_rate", "total_stock_out_days"] }, f),
      yoy(c, "PU", { measures: ["on_time_delivery_rate"] }, f),
      yoy(c, "ST", { measures: ["total_labour_cost"] }, f),
      yoy(c, "PA", { measures: ["refund_rate"] }, f),
      q(c, "PA", { dims: ["payment_method"], measures: ["payment_value", "payments"], filters: f, sortMeasure: { index: 0, dir: "desc" } }),
      q(c, "IW", {
        dims: ["branch_name"],
        measures: ["waste_rate", "waste_cost"],
        filters: f,
        sortMeasure: { index: 0, dir: "desc" },
        limit: 10,
      }),
      q(c, "WE", { dims: ["reason"], measures: ["total_waste_cost"], filters: f, sortMeasure: { index: 0, dir: "desc" } }),
      q(c, "IW", { dims: ["iw_month"], measures: ["waste_rate", "sell_through_rate"], filters: f, sortDims: [{ col: "iw_month" }] }),
      q(c, "PU", {
        dims: ["supplier_name"],
        measures: ["on_time_delivery_rate", "late_deliveries"],
        filters: f,
        sortMeasure: { index: 0, dir: "asc" },
      }),
      q(c, "ST", { dims: ["branch_name1", "shift_type"], measures: ["total_hours"], filters: f }),
      sparks(c, f, {
        wasteCost: ["IW", "waste_cost"],
        wasteRate: ["IW", "waste_rate"],
        stockout: ["IW", "total_stock_out_days"],
        ontime: ["PU", "on_time_delivery_rate"],
        labourCost: ["ST", "total_labour_cost"],
        refund: ["PA", "refund_rate"],
      }),
    ]);

    const kpis: Kpi[] = [
      kpi("wasteCost", "Waste Cost", iw[0], 0, "sar", "pct", false),
      kpi("wasteRate", "Waste Rate %", iw[0], 1, "pct", "pp", false, "Stocked items"),
      kpi("stockout", "Stock-out Days", iw[0], 2, "int", "pct", false),
      kpi("ontime", "On-time Delivery %", pu[0], 0, "pct", "pp", true),
      kpi("labourCost", "Labour Cost", st[0], 0, "sar", "pct", false),
      kpi("refund", "Refund %", pa[0], 0, "pct", "pp", false),
    ];

    const totalPay = sum(methods.map((r) => v(r)));
    const payRows = methods.map((r) => ({ method: r.d[0], value: n0(v(r)), share: totalPay ? n0(v(r)) / totalPay : 0 }));
    const cashShare = payRows.find((r) => r.method.toLowerCase() === "cash")?.share ?? null;

    const shiftTypes = ["Morning", "Evening", "Night"].filter((s) => hours.some((r) => r.d[1] === s));
    for (const s of new Set(hours.map((r) => r.d[1]))) if (!shiftTypes.includes(s)) shiftTypes.push(s);
    const hoursByBranch = [...new Set(hours.map((r) => r.d[0]))]
      .map((branch) => {
        const row: Record<string, number | string> = { branch };
        let total = 0;
        for (const s of shiftTypes) {
          const h = n0(v(hours.find((r) => r.d[0] === branch && r.d[1] === s)));
          row[s] = h;
          total += h;
        }
        row.total = total;
        return row;
      })
      .sort((a, b) => Number(b.total) - Number(a.total));

    const reasonTotal = sum(reasons.map((r) => v(r)));
    const k = Object.fromEntries(kpis.map((x) => [x.key, x]));
    const t = both(() => {
      const out: string[] = [];
      const vars = { period: periodText(p.label), cost: sar(k.wasteCost.value), rate: pct(k.wasteRate.value), branch: topWaste[0] ? tv(topWaste[0].d[0]) : "", pct: topWaste[0] ? pct(v(topWaste[0])) : "" };
      out.push(
        topWaste[0]
          ? tr("Waste cost for {period} is {cost} at a {rate} waste rate; {branch} wastes the most ({pct}).", vars)
          : tr("Waste cost for {period} is {cost} at a {rate} waste rate.", vars),
      );
      if (reasons[0])
        out.push(
          tr("“{reason}” drives {pct} of waste cost — the clearest lever for over-production.", {
            reason: tv(reasons[0].d[0]),
            pct: pct(reasonTotal ? n0(v(reasons[0])) / reasonTotal : null),
          }),
        );
      if (suppliers[0])
        out.push(
          tr("{supplier} is the least reliable supplier at {pct} on time ({n} late); cash is {cash} of payment value.", {
            supplier: suppliers[0].d[0],
            pct: pct(v(suppliers[0])),
            n: int(v(suppliers[0], 1)),
            cash: pct(cashShare),
          }),
        );
      return out;
    });

    return {
      period: p.label,
      kpis: kpis.map((x) => ({ ...x, changeText: changeText(x), spark: spark[x.key] })),
      payments: payRows,
      cashShare,
      refund: k.refund.value,
      topWaste: topWaste.map((r) => ({ branch: r.d[0], rate: v(r, 0), cost: n0(v(r, 1)) })),
      reasons: reasons.map((r) => ({ reason: r.d[0], cost: n0(v(r)) })),
      monthly: monthly.map((r) => ({ month: r.d[0], waste: v(r, 0), sellThrough: v(r, 1) })),
      suppliers: suppliers.map((r) => ({ supplier: r.d[0], onTime: v(r, 0), late: n0(v(r, 1)) })),
      shiftTypes,
      hours: hoursByBranch,
      takeaways: t,
    };
  });

/* -------------------------------------------------------------------------- */
/* Tab 6 — Action Center                                                      */
/* -------------------------------------------------------------------------- */

export type Rag = "red" | "amber" | "green";

export const getActions = createServerFn({ method: "POST" })
  .validator(FiltersSchema)
  .handler(async ({ data: f }) => {
    const c = await getClient();
    const p = periods(f);
    const recent: GlobalFilters = { region: f.region, branch: f.branch };
    const [bdp, bdpNet, iw, iwNet, cl, clNet, st, stNet, last4, prior4, supplier, fresh] = await Promise.all([
      yoy(c, "BDP", { dims: ["branch_name", "region_name"], measures: ["branch_sales", "labour_cost_percentage", "sales_per_labour_hours"] }, f),
      yoy(c, "BDP", { measures: ["sales_per_labour_hours"] }, f),
      yoy(c, "IW", { dims: ["branch_name"], measures: ["waste_rate"] }, f),
      yoy(c, "IW", { measures: ["waste_rate"] }, f),
      q(c, "CL", { dims: ["branch_name"], measures: ["lost_customer_percentage"], filters: f }),
      q(c, "CL", { measures: ["lost_customer_percentage"], filters: f }),
      yoy(c, "ST", { dims: ["branch_name1"], measures: ["cover_shift_rate"] }, f),
      yoy(c, "ST", { measures: ["cover_shift_rate"] }, f),
      q(c, "BDP", {
        dims: ["branch_name"],
        measures: ["branch_sales"],
        filters: recent,
        extra: [between("BDP", "sales_date", "2026-11-01", "2026-11-28")],
      }),
      q(c, "BDP", {
        dims: ["branch_name"],
        measures: ["branch_sales"],
        filters: recent,
        extra: [between("BDP", "sales_date", "2026-10-04", "2026-10-31")],
      }),
      yoy(c, "PU", { dims: ["supplier_name"], measures: ["on_time_delivery_rate", "late_deliveries"] }, f),
      newBranches(c, f),
    ]);

    const netSplh = bdpNet[0]?.cur[0] ?? null;
    const netWaste = iwNet[0]?.cur[0] ?? null;
    const netLost = v(clNet[0]);
    const netCover = stNet[0]?.cur[0] ?? null;
    const wasteMap = new Map(iw.map((r) => [r.d[0], r.cur[0]]));
    const lostMap = new Map(cl.map((r) => [r.d[0], v(r)]));
    const coverMap = new Map(st.map((r) => [r.d[0], r.cur[0]]));
    const priorMap = new Map(prior4.map((r) => [r.d[0], v(r)]));
    const momMap = new Map(last4.map((r) => [r.d[0], pctChange(v(r), priorMap.get(r.d[0]))]));

    const rag = (x: number | null, red: (x: number) => boolean, green: (x: number) => boolean): Rag | null =>
      x == null ? null : red(x) ? "red" : green(x) ? "green" : "amber";

    const scorecard = bdp
      .map((r) => {
        const branch = r.d[0];
        const isNew = fresh.has(branch);
        const yoyV = isNew ? null : pctChange(r.cur[0], r.prev?.[0]);
        const labour = r.cur[1];
        const splh = r.cur[2];
        const waste = wasteMap.get(branch) ?? null;
        const lost = lostMap.get(branch) ?? null;
        const cover = coverMap.get(branch) ?? null;
        const momentum = momMap.get(branch) ?? null;
        const flags = {
          yoy: rag(yoyV, (x) => x < 0, (x) => x >= 0.05),
          labour: rag(labour, (x) => x > 0.45, (x) => x < 0.3),
          splh: netSplh ? rag(splh, (x) => x < netSplh * 0.85, (x) => x > netSplh * 1.15) : null,
          waste: netWaste != null ? rag(waste, (x) => x > netWaste + 0.03, (x) => x < netWaste - 0.03) : null,
          lost: netLost != null ? rag(lost, (x) => x > netLost + 0.03, (x) => x < netLost - 0.03) : null,
          cover: netCover ? rag(cover, (x) => x > netCover * 1.25, (x) => x < netCover * 0.75) : null,
          momentum: rag(momentum, (x) => x < -0.05, (x) => x > 0.05),
        };
        const vals = Object.values(flags);
        return {
          branch,
          region: r.d[1],
          sales: n0(r.cur[0]),
          yoy: yoyV,
          isNew,
          labour,
          splh,
          waste,
          lost,
          cover,
          momentum,
          flags,
          reds: vals.filter((x) => x === "red").length,
          greens: vals.filter((x) => x === "green").length,
        };
      })
      .sort((a, b) => b.reds - a.reds || n0(a.yoy) - n0(b.yoy));

    // Candidate alerts, scored by how far each metric sits beyond its threshold — built in both languages.
    type Alert = { severity: number; area: string; title: string; detail: string; owner: string };
    const period = () => periodText(p.label);
    const buildAlerts = () => {
      const alerts: Alert[] = [];
      for (const s of scorecard) {
        const branch = tv(s.branch);
        if (s.yoy != null && s.yoy < 0)
          alerts.push({
            severity: -s.yoy * 200,
            area: "Sales",
            title: tr("{branch} sales {pct} vs LY", { branch, pct: signedPct(s.yoy) }),
            detail: tr("{sales} in {period}. Review local competition, staffing and menu mix.", { sales: sar(s.sales), period: period() }),
            owner: tr("Regional Manager"),
          });
        if (s.labour != null && s.labour > 0.45)
          alerts.push({
            severity: (s.labour - 0.45) * 150,
            area: "Labour",
            title: tr("{branch} labour at {pct} of sales", { branch, pct: pct(s.labour) }),
            detail: tr("Only {v} sales per labour hour. Re-roster to demand peaks.", { v: sar(s.splh) }),
            owner: tr("Operations"),
          });
        if (s.waste != null && netWaste != null && s.waste > netWaste + 0.03)
          alerts.push({
            severity: (s.waste - netWaste) * 100,
            area: "Waste",
            title: tr("{branch} waste rate {pct}", { branch, pct: pct(s.waste) }),
            detail: tr("{pp} above the network {pct}. Cut end-of-day production.", { pp: signedPp(s.waste - netWaste), pct: pct(netWaste) }),
            owner: tr("Operations"),
          });
        if (s.momentum != null && s.momentum < -0.05)
          alerts.push({
            severity: -s.momentum * 100,
            area: "Momentum",
            title: tr("{branch} last 4 weeks {pct}", { branch, pct: signedPct(s.momentum) }),
            detail: tr("1–28 Nov 2026 vs the prior 4 weeks. Check for a recent disruption."),
            owner: tr("Regional Manager"),
          });
        if (s.lost != null && netLost != null && s.lost > netLost + 0.03)
          alerts.push({
            severity: (s.lost - netLost) * 100,
            area: "Customers",
            title: tr("{branch} has {pct} lost customers", { branch, pct: pct(s.lost) }),
            detail: tr("{pp} above the network. Target a win-back campaign.", { pp: signedPp(s.lost - netLost) }),
            owner: tr("Marketing / CRM"),
          });
      }
      for (const s of supplier) {
        const ot = s.cur[0];
        if (ot != null && ot < 0.9)
          alerts.push({
            severity: (0.9 - ot) * 100,
            area: "Supply",
            title: tr("{supplier} only {pct} on time", { supplier: s.d[0], pct: pct(ot) }),
            detail: tr("{n} late deliveries in {period}. Escalate SLA or dual-source.", { n: int(s.cur[1]), period: period() }),
            owner: tr("Operations"),
          });
      }
      return alerts.sort((a, b) => b.severity - a.severity).slice(0, 5);
    };
    const alerts = both(buildAlerts);
    const alertCount =
      scorecard.reduce(
        (n, s) =>
          n +
          Number(s.yoy != null && s.yoy < 0) +
          Number(s.labour != null && s.labour > 0.45) +
          Number(s.waste != null && netWaste != null && s.waste > netWaste + 0.03) +
          Number(s.momentum != null && s.momentum < -0.05) +
          Number(s.lost != null && netLost != null && s.lost > netLost + 0.03),
        0,
      ) + supplier.filter((s) => s.cur[0] != null && s.cur[0] < 0.9).length;

    const momentum = scorecard
      .filter((s) => s.momentum != null)
      .map((s) => ({ branch: s.branch, region: s.region, momentum: s.momentum as number }))
      .sort((a, b) => b.momentum - a.momentum);

    const multiRed = scorecard.filter((s) => s.reds >= 2);
    const best = [...scorecard].sort((a, b) => b.greens - a.greens || a.reds - b.reds)[0];
    const t = both(() => {
      const out: string[] = [
        multiRed[0]
          ? tr("{a} of {b} branches carry two or more red flags; {branch} needs attention first ({n} reds).", { a: multiRed.length, b: scorecard.length, branch: tv(multiRed[0].branch), n: multiRed[0].reds })
          : tr("{a} of {b} branches carry two or more red flags.", { a: multiRed.length, b: scorecard.length }),
      ];
      if (best) out.push(tr("{branch} is the model branch with {n} green flags — a template for peers.", { branch: tv(best.branch), n: best.greens }));
      if (momentum.length) {
        const up = momentum[0];
        const down = momentum[momentum.length - 1];
        out.push(
          tr("In the last 4 weeks {a} gained the most ({pa}) while {b} slipped the most ({pb}).", { a: tv(up.branch), pa: signedPct(up.momentum), b: tv(down.branch), pb: signedPct(down.momentum) }),
        );
      }
      return out;
    });

    return {
      period: p.label,
      network: { splh: netSplh, waste: netWaste, lost: netLost, cover: netCover },
      alerts,
      alertCount,
      scorecard,
      momentum,
      takeaways: t,
    };
  });
