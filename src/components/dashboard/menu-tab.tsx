import { cn } from "@incorta/ui/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import { getMenu, type Filters } from "../../lib/api/dashboard.functions";
import { compact, int, money, monthLabel, pct, PARTIAL_MONTH, sar, sarTick, short } from "../../lib/format";
import { isRtl, t, tc, tv } from "../../lib/i18n";
import { clickable, drillTitle, DrillState, HierDrillBar, periodName, periodTick, rowAt, TimeDrillBar, useHierDrill, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, Heatmap, Legend, SERIES, Takeaways, yw } from "./ui";

const QUADRANTS = [
  { key: "Stars", color: "var(--chart-good)", hint: "high units, high margin" },
  { key: "Workhorses", color: "var(--chart-sales)", hint: "high units, low margin" },
  { key: "Puzzles", color: "var(--chart-sales-2)", hint: "low units, high margin" },
  { key: "Dogs", color: "var(--chart-bad)", hint: "low units, low margin" },
];

export function MenuTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["menu", filters],
    queryFn: () => getMenu({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const revDrill = useTimeDrill({ spec: "categoryRevenue", filters, root: "month" });
  const seasonDrill = useTimeDrill({ spec: "seasonalUnits", filters, root: "month" });
  const catDrill = useHierDrill<{ name: string; margin: number | null; revenue: number }>("categoryMargin", filters);
  if (error) return <ErrorNote error={error} />;

  const top = data?.top[0];
  const stars = data?.menu.filter((m) => m.quadrant === "Stars").length ?? 0;
  const dogs = data?.menu.filter((m) => m.quadrant === "Dogs").length ?? 0;
  const catHi = data?.catMargin[0];
  const catLo = data?.catMargin[data.catMargin.length - 1];
  const peakSeason = [...(data?.seasonal ?? [])].filter((s) => s.month !== PARTIAL_MONTH).sort((a, b) => b.units - a.units)[0];
  const bestPromo = [...(data?.promos ?? [])].sort((a, b) => (b.perDay ?? 0) - (a.perDay ?? 0))[0];
  // Categories ordered by revenue so the biggest sits at the base of the stack.
  const byRevenue = [...(data?.catMargin ?? [])].sort((a, b) => b.revenue - a.revenue);
  const categories = byRevenue.map((c) => c.category);
  const topRevCat = byRevenue[0];
  const catColors = Object.fromEntries(categories.map((c, i) => [c, SERIES[i % SERIES.length]]));
  const heatIndex = new Map(data?.heat.map((h) => [`${h.category}|${h.daypart}`, h.units]));
  const heatCats = [...new Set(data?.heat.map((h) => h.category) ?? [])].sort(
    (a, b) =>
      (data?.heat.filter((h) => h.category === b).reduce((s, h) => s + h.units, 0) ?? 0) -
      (data?.heat.filter((h) => h.category === a).reduce((s, h) => s + h.units, 0) ?? 0),
  );
  const revRows: Record<string, unknown>[] | undefined = revDrill.drilled ? revDrill.rows : data?.revenueByMonth;
  const seasonRows: Record<string, unknown>[] | undefined = seasonDrill.drilled ? seasonDrill.rows : data?.seasonal;
  const catRows = (catDrill.drilled ? catDrill.rows : data?.catMargin.map((c) => ({ name: c.category, margin: c.margin, revenue: c.revenue }))) ?? [];
  const peakCell = [...(data?.heat ?? [])].sort((a, b) => b.units - a.units)[0];

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={top ? t("{product} is the top earner", { product: tv(top.product) }) : "Top 10 products by revenue"}
          subtitle="Top 10 products by Product Revenue · bar values: revenue, then Margin %"
          loading={isPending}
          empty={!data?.top.length}
        >
          <BarList
            highlightTop
            valueHeader="Revenue (SAR)"
            secondHeader="Margin %"
            rows={(data?.top ?? []).map((r) => ({
              key: r.product,
              label: tv(r.product),
              value: r.revenue,
              valueText: short(r.revenue),
              second: pct(r.margin),
            }))}
          />
        </ChartCard>

        <ChartCard
          title={t("{stars} Stars to protect, {dogs} Dogs to review", { stars, dogs })}
          subtitle={t("Menu engineering: units sold (x) vs Margin % (y), bubble = revenue · lines = average units / overall margin {pct}", { pct: pct(data?.overallMargin) })}
          loading={isPending}
          empty={!data?.menu.length}
        >
          <Legend items={QUADRANTS.map((q) => ({ label: `${t(q.key)} (${t(q.hint)})`, color: q.color }))} />
          <ChartContainer config={{ margin: { label: t("Margin %") } }} className="mt-2 aspect-auto h-[320px] w-full">
            <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                type="number"
                dataKey="units"
                name={t("Units sold")}
                tickFormatter={(v) => compact(Number(v))}
                domain={["auto", "auto"]}
                label={{ value: t("Units sold"), position: "insideBottom", offset: -16, className: "fill-secondary-foreground text-[11px]" }}
              />
              <YAxis
                type="number"
                dataKey="margin"
                name={t("Profit margin %")}
                tickFormatter={(v) => pct(Number(v), 0)}
                width={yw(58)}
                domain={["auto", "auto"]}
                label={{ value: t("Profit margin %"), angle: -90, position: "insideLeft", style: { textAnchor: "middle" }, className: "fill-secondary-foreground text-[11px]" }}
              />
              <ZAxis type="number" dataKey="revenue" range={[30, 600]} />
              {data ? (
                <>
                  <ReferenceLine x={data.avgUnits} stroke={C.context} strokeDasharray="4 4" />
                  <ReferenceLine y={data.overallMargin} stroke={C.context} strokeDasharray="4 4" />
                </>
              ) : null}
              <ChartTooltip
                cursor={false}
                content={({ active, payload }) => {
                  const p = active ? payload?.[0]?.payload : null;
                  return p ? (
                    <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md">
                      <div className="font-medium text-foreground">{tv(p.product)}</div>
                      <div className="text-secondary-foreground">
                        {t(p.quadrant)} · {tv(p.category)}
                      </div>
                      <div className="text-secondary-foreground">
                        {t("{n} units", { n: int(p.units) })} · {t("{pct} margin", { pct: pct(p.margin) })} · {sar(p.revenue)}
                      </div>
                    </div>
                  ) : null;
                }}
              />
              {QUADRANTS.map((q) => (
                <Scatter key={q.key} data={data?.menu.filter((m) => m.quadrant === q.key)} fill={q.color} fillOpacity={0.75} />
              ))}
            </ScatterChart>
          </ChartContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-7"
          title={drillTitle(revDrill, "Product Revenue", topRevCat ? t("{category} is the biggest revenue driver", { category: tv(topRevCat.category) }) : "Revenue by month and category")}
          subtitle={revDrill.drilled ? "Product Revenue by day, stacked by category · * Nov 2026 (partial)" : "Product Revenue by month, stacked by category · * Nov 2026 (partial)"}
          loading={isPending}
          empty={!data?.revenueByMonth.length}
        >
          <TimeDrillBar drill={revDrill} />
          <Legend items={categories.map((c) => ({ label: c, color: catColors[c] }))} />
          <DrillState loading={revDrill.loading} error={revDrill.error} empty={revDrill.drilled && !revDrill.rows?.length}>
            <ChartContainer
              config={Object.fromEntries(categories.map((c) => [c, { label: tv(c), color: catColors[c] }]))}
              className={cn("mt-2 aspect-auto h-[280px] w-full", clickable(revDrill.canDrill))}
            >
              <BarChart
                data={revRows}
                margin={{ top: 8 }}
                onClick={(st) => {
                  const r = rowAt(st, revRows) as { month?: string; period?: string } | undefined;
                  revDrill.drill(r?.period ?? r?.month);
                }}
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey={revDrill.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={periodTick} tick={{ fontSize: 10 }} minTickGap={8} />
                <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
                <ChartTooltip
                  content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v, n) => `${tv(String(n))}: ${sar(Number(v))}`} />}
                />
                {categories.map((c) => (
                  <Bar key={c} dataKey={c} stackId="a" fill={catColors[c]} />
                ))}
              </BarChart>
            </ChartContainer>
          </DrillState>
        </ChartCard>

        <ChartCard
          className="lg:col-span-5"
          title={drillTitle(seasonDrill, "Seasonal units", peakSeason ? t("Seasonal demand peaks in {month}", { month: monthLabel(peakSeason.month) }) : "Seasonal units by month")}
          subtitle="Units sold of Seasonal items · Nov 2026 (partial) in grey"
          loading={isPending}
          empty={!data?.seasonal.length}
        >
          <TimeDrillBar drill={seasonDrill} />
          <DrillState loading={seasonDrill.loading} error={seasonDrill.error} empty={seasonDrill.drilled && !seasonDrill.rows?.length}>
            <ChartContainer
              config={{ units: { label: t("Seasonal units"), color: C.sales } }}
              className={cn("aspect-auto h-[264px] w-full", clickable(seasonDrill.canDrill))}
            >
              <BarChart
                data={seasonRows}
                margin={{ top: 8 }}
                onClick={(st) => {
                  const r = rowAt(st, seasonRows) as { month?: string; period?: string } | undefined;
                  seasonDrill.drill(r?.period ?? r?.month);
                }}
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey={seasonDrill.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={periodTick} tick={{ fontSize: 10 }} minTickGap={8} />
                <YAxis tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} width={yw(44)} />
                <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v) => t("{n} units", { n: int(Number(v)) })} />} />
                <Bar dataKey="units" radius={[6, 6, 0, 0]}>
                  {seasonDrill.drilled
                    ? seasonDrill.rows?.map((s) => <Cell key={s.period} fill={s.partial ? C.context : C.sales} />)
                    : data?.seasonal.map((s) => <Cell key={s.month} fill={s.month === PARTIAL_MONTH ? C.context : C.sales} />)}
                </Bar>
              </BarChart>
            </ChartContainer>
          </DrillState>
        </ChartCard>
      </div>

      <ChartCard
        title={bestPromo ? t("{promo} earns the most per promo day", { promo: tv(bestPromo.promotion) }) : "Promotion performance"}
        subtitle="Promotions excluding “No Promotion” · sorted by revenue · Promo days = trading days with promo sales"
        loading={isPending}
        empty={!data?.promos.length}
      >
        <DataTable maxHeight={420}>
          <Thead>
            <Th first>{t("Promotion")}</Th>
            <Th align="end">{t("Revenue (SAR)")}</Th>
            <Th align="end">{t("Line Discount (SAR)")}</Th>
            <Th align="end">{t("% of total revenue")}</Th>
            <Th align="end">{t("Promo days")}</Th>
            <Th align="end">{t("Revenue / promo day (SAR)")}</Th>
          </Thead>
          <Tbody>
            {data?.promos.map((p) => (
              <Tr key={p.promotion}>
                <Td first>
                  <NameCell name={tv(p.promotion)} max={220} />
                </Td>
                <Td align="end">{money(p.revenue)}</Td>
                <Td align="end">{money(p.discount)}</Td>
                <Td align="end">{pct(p.share)}</Td>
                <Td align="end">{int(p.days)}</Td>
                <Td align="end" className="font-medium">{money(p.perDay)}</Td>
              </Tr>
            ))}
          </Tbody>
        </DataTable>
      </ChartCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={
            catDrill.drilled
              ? catRows.length > 1
                ? t("{product} has the best margin in {category}", { product: tv(catRows[0].name), category: tv(catDrill.parent) })
                : t("{category} margin by product", { category: tv(catDrill.parent) })
              : catHi && catLo
                ? t("{a} margins beat {b}", { a: tc("def", catHi.category), b: tc("def", catLo.category) })
                : "Margin % by category"
          }
          subtitle={catDrill.drilled ? "Margin % by product, highest first" : "Margin % by category, highest first"}
          loading={isPending}
          empty={!data?.catMargin.length}
        >
          <HierDrillBar drill={catDrill} rootLabel="All categories" childLabel="products" />
          <DrillState loading={catDrill.loading} error={catDrill.error} empty={!catRows.length}>
            <BarList
              narrow={!catDrill.drilled}
              highlightTop
              domain={1}
              valueHeader="Margin %"
              secondHeader="Revenue (SAR)"
              onRowClick={catDrill.drilled ? undefined : catDrill.open}
              rows={catRows.map((c) => ({
                key: c.name,
                label: tv(c.name),
                value: c.margin ?? 0,
                valueText: pct(c.margin),
                second: short(c.revenue),
              }))}
            />
          </DrillState>
        </ChartCard>

        <ChartCard
          title={peakCell ? t("{category} peaks in the {daypart}", { category: tv(peakCell.category), daypart: isRtl() ? tv(peakCell.daypart) : peakCell.daypart.toLowerCase() }) : "Units by category and daypart"}
          subtitle="Units sold by category × daypart"
          loading={isPending}
          empty={!data?.heat.length}
        >
          <Heatmap
            rows={heatCats}
            cols={data?.dayparts ?? []}
            value={(r, c) => heatIndex.get(`${r}|${c}`) ?? null}
            format={(v) => compact(v)}
            timeAxis
            colLabel={tv}
          />
        </ChartCard>
      </div>
    </div>
  );
}
