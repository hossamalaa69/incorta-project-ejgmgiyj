import { cn } from "@incorta/ui/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getBasket } from "../../lib/api/planning.functions";
import { dateText, int, num, pct, PARTIAL_MONTH, sar, short } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { clickable, drillTitle, DrillState, partialDot, periodName, periodTick, rowAt, TimeDrillBar, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, TextCell, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, Heatmap, KpiCard, KPI_GRID, KpiSkeleton, Takeaways, yw } from "./ui";

/** Lift bands: ≥ 1.2 green, 0.9–1.2 neutral, < 0.9 grey. */
function liftTone(lift: number | null) {
  if (lift == null) return "text-secondary-foreground";
  if (lift >= 1.2) return "text-good-text";
  return lift < 0.9 ? "text-secondary-foreground" : "text-foreground";
}

export function BasketTab({ filters }: { filters: Filters }) {
  const { lang } = useLang();
  const { data, isPending, error } = useQuery({
    queryKey: ["basket", filters],
    queryFn: () => getBasket({ data: filters }),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
  const td = useTimeDrill({ spec: "itemsPerOrder", filters: { ...filters, year: undefined, month: undefined }, root: "month" });
  if (error) return <ErrorNote error={error} />;

  const pairs = (data?.topPairs ?? []).map((p) => ({ ...p, label: `${tv(p.from)} + ${tv(p.to)}` }));
  const attach = data?.attach ?? [];
  const lowAttach = attach[attach.length - 1];
  const sizes = data?.sizes ?? [];
  const trend = data?.ipoTrend ?? [];
  const lastFull = [...trend].reverse().find((t) => t.month !== PARTIAL_MONTH);
  const firstT = trend[0];
  const ipoRows: Record<string, unknown>[] | undefined = td.drilled ? td.rows : trend;
  const cats = data?.cats ?? [];
  const matrix = new Map((data?.catMatrix ?? []).map((r) => [r.cat, r.values]));
  const window = data ? `${dateText(data.window.from)} – ${dateText(data.window.to)}` : "";
  const bundles = data?.bundles.pairs ?? [];
  const strongCount = bundles.filter((b) => (b.lift ?? 0) >= 1.2).length;
  const bundleWindow = data ? `${dateText(data.bundles.window.from)} – ${dateText(data.bundles.window.to)}` : "";

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={4} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} />)}
      </div>
      <p className="-mt-2 text-xs text-secondary-foreground">
        {t("Bundle candidates cover the full selected period; the other basket charts read every order line in {window} (the selected month, or the last 28 days of the selected year).", { window: window || t("the window") })}
        {data?.capped ? ` ${t("Very large selection — the oldest orders beyond 150K lines were left out.")}` : ""}
      </p>

      <ChartCard
        title={
          bundles.length
            ? strongCount
              ? t("{n} drink + food pairs sell together more than chance — bundle candidates", { n: strongCount })
              : t("{pair} is the most common drink + food pair", { pair: `${tv(bundles[0].from)} + ${tv(bundles[0].to)}` })
            : "Bundle candidates"
        }
        subtitle={t("Top 15 drink + food pairs by orders together (min 30) · {window} · take-rate = share of Product A orders that add Product B · lift = how much more often than chance", { window: bundleWindow })}
        loading={isPending}
        empty={!bundles.length}
      >
        {data && !data.bundles.strong ? (
          <p className="mb-3 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm text-secondary-foreground">
            {t("No strong bundle signal in this period — pairs below are bought together about as often as chance.")}
          </p>
        ) : null}
        <DataTable>
          <Thead>
            <Th first>{t("Product A")}</Th>
            <Th>{t("Product B")}</Th>
            <Th align="end">{t("Orders together")}</Th>
            <Th align="end">{t("Take-rate %")}</Th>
            <Th align="end">{t("Lift")}</Th>
          </Thead>
          <Tbody>
            {bundles.map((b) => (
              <Tr key={`${b.from}|${b.to}`}>
                <Td first>
                  <NameCell name={tv(b.from)} max={180} />
                </Td>
                <Td>
                  <TextCell text={tv(b.to)} max={180} />
                </Td>
                <Td align="end">{int(b.orders)}</Td>
                <Td align="end">{pct(b.confidence, 0)}</Td>
                <Td align="end" className={cn("font-semibold", liftTone(b.lift))}>
                  <bdi>{b.lift == null ? "—" : `${num(b.lift, 2)}×`}</bdi>
                </Td>
              </Tr>
            ))}
          </Tbody>
        </DataTable>
        <p className="mt-2 text-xs text-secondary-foreground">{t("Lift: green = 1.2× or more · neutral = 0.9–1.2× · grey = below 0.9×")}</p>
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={pairs[0] ? t("{pair} is the most common pair", { pair: pairs[0].label }) : "Most common product pairs"}
          subtitle="Top 12 pairs by orders containing both · bar values: orders, then take-rate"
          loading={isPending}
          empty={!pairs.length}
        >
          <BarList
            highlightTop
            valueHeader="Orders"
            secondHeader="Take-rate"
            rows={pairs.map((p) => ({
              key: p.label,
              label: p.label,
              value: p.orders,
              valueText: short(p.orders),
              second: pct(p.confidence, 0),
              tip: [t("lift {x}×", { x: num(p.lift, 2) })],
            }))}
          />
        </ChartCard>

        <ChartCard
          title="Which categories end up in the same order"
          subtitle="Row = orders containing that category · cell = share that also contain the column category"
          loading={isPending}
          empty={!cats.length}
        >
          <Heatmap rows={cats} cols={cats} colLabel={tv} value={(r, c) => matrix.get(r)?.[c] ?? null} format={(v) => pct(v, 0)} />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <ChartCard
          title={lowAttach ? t("{channel} has the lowest food attach — {pct}", { channel: tv(lowAttach.channel), pct: pct(lowAttach.rate, 0) }) : "Food attach rate by channel"}
          subtitle="Orders with a drink that also include food or retail"
          loading={isPending}
          empty={!attach.length}
        >
          <BarList
            narrow
            highlightTop
            valueHeader="Attach rate"
            secondHeader="Orders"
            rows={attach.map((a) => ({
              key: a.channel,
              label: tv(a.channel),
              value: a.rate ?? 0,
              valueText: pct(a.rate, 0),
              second: short(a.orders),
            }))}
          />
        </ChartCard>

        <ChartCard
          title={sizes.length > 1 ? t("Each extra item adds about {v} to the ticket", { v: sar(((sizes[sizes.length - 1].aov ?? 0) - (sizes[0].aov ?? 0)) / Math.max(1, sizes.length - 1)) }) : "Order value by basket size"}
          subtitle="Average order value by items in the order · bar values: orders"
          loading={isPending}
          empty={!sizes.length}
        >
          <ChartContainer config={{ aov: { label: t("AOV"), color: C.sales } }} className="aspect-auto h-[240px] w-full">
            <BarChart data={sizes} margin={{ top: 20, left: 0, right: 8 }}>
              <XAxis dataKey="size" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
              <YAxis hide />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => t("{n} items", { n: String(l) })} formatter={(v, _n, item) => `${sar(Number(v), 1)} · ${t("{n} orders", { n: int(item.payload.orders) })}`} hideIndicator />} />
              <Bar dataKey="aov" fill="var(--color-aov)" radius={6}>
                <LabelList dataKey="aov" position="top" className="fill-foreground text-[11px]" formatter={(v) => sar(Number(v), 0)} />
              </Bar>
            </BarChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={drillTitle(td, "Items per order", firstT && lastFull ? t("Items per order moved from {a} to {b}", { a: num(firstT.ipo, 2), b: num(lastFull.ipo, 2) }) : "Items per order trend")}
          subtitle={td.drilled ? "Items per order by day" : "Monthly since Jan 2025 · Nov 2026 = partial (hollow)"}
          loading={isPending}
          empty={!trend.length}
        >
          <TimeDrillBar drill={td} />
          <DrillState loading={td.loading} error={td.error} empty={td.drilled && !td.rows?.length}>
          <ChartContainer config={{ ipo: { label: t("Items per order"), color: C.sales } }} className={cn("aspect-auto h-[220px] w-full", clickable(td.canDrill))}>
            <LineChart
              data={ipoRows}
              margin={{ left: 0, right: 12, top: 8 }}
              onClick={(st) => {
                const r = rowAt(st, ipoRows) as { month?: string; period?: string } | undefined;
                td.drill(r?.period ?? r?.month);
              }}
            >
              <CartesianGrid vertical={false} />
              <XAxis dataKey={td.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={(v) => periodTick(String(v))} minTickGap={td.drilled ? 6 : 20} />
              <YAxis tickLine={false} axisLine={false} width={yw(36)} domain={["auto", "auto"]} tickFormatter={(v) => num(Number(v), 2)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v) => num(Number(v), 2)} hideIndicator />} />
              <Line
                dataKey="ipo"
                stroke="var(--color-ipo)"
                strokeWidth={2.5}
                dot={
                  td.drilled
                    ? partialDot(C.sales)
                    : (p: { cx?: number; cy?: number; payload?: { month: string } }) =>
                        p.payload?.month === PARTIAL_MONTH ? (
                          <circle key="partial" cx={p.cx} cy={p.cy} r={4} fill="var(--card)" stroke={C.sales} strokeWidth={2} />
                        ) : (
                          <g key={p.payload?.month} />
                        )
                }
              />
            </LineChart>
          </ChartContainer>
          </DrillState>
        </ChartCard>
      </div>
    </div>
  );
}
