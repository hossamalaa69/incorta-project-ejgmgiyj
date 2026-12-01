import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@incorta/ui/components/chart";
import { cn } from "@incorta/ui/lib/utils";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";

import { getOverview, type Filters } from "../../lib/api/dashboard.functions";
import { compact, monthName, MONTHS, pct, periodText, sar, sarTick, short, signedPct } from "../../lib/format";
import { isRtl, t, tv } from "../../lib/i18n";
import { clickable, drillTitle, DrillState, endDot, HierDrillBar, partialDot, periodName, periodTick, rowAt, TimeDrillBar, useHierDrill, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { C, ChartCard, ErrorNote, KpiCard, NewBadge, KPI_GRID, KpiSkeleton, Legend, RegionDot, SERIES, Takeaways, yearStyle, yw } from "./ui";


type Overview = Awaited<ReturnType<typeof getOverview>>;
type CardProps = { data: Overview | undefined; filters: Filters; loading: boolean };

const YEAR_NOTE = "Click a year to see its months, a month to see its days.";

export function OverviewTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["overview", filters],
    queryFn: () => getOverview({ data: filters }),
    placeholderData: keepPreviousData,
  });
  if (error) return <ErrorNote error={error} />;

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? (
          <KpiSkeleton count={8} />
        ) : (
          data.kpis.map(({ key, ...k }) => <KpiCard key={key} {...k} compareLabel={data.priorLabel ? "LY" : null} />)
        )}
      </div>
      <p className="-mt-2 text-xs text-secondary-foreground">
        {t("KPIs: {period} vs the same dates a year earlier (1 Jan – 28 Nov for 2026). Rates show change in percentage points.", {
          period: periodText(data?.period ?? "2026 YTD"),
        })}
      </p>

      <div className="grid gap-6 lg:grid-cols-12">
        <SalesByYearCard data={data} filters={filters} loading={isPending} />
        <RegionCard data={data} filters={filters} loading={isPending} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={data?.top5[0] ? t("{branch} grows fastest", { branch: tv(data.top5[0].branch) }) : "Fastest-growing branches"}
          subtitle={t("Top 5 branches by Sales YoY % · {period}", { period: periodText(data?.period) })}
          loading={isPending}
          empty={!data?.top5.length}
        >
          <GrowthBars rows={data?.top5 ?? []} />
          <NewNote names={data?.newBranches} />
        </ChartCard>
        <ChartCard
          title={data?.bottom5[0] ? t("{branch} lags the network", { branch: tv(data.bottom5[0].branch) }) : "Slowest branches"}
          subtitle={t("Bottom 5 branches by Sales YoY % · {period}", { period: periodText(data?.period) })}
          loading={isPending}
          empty={!data?.bottom5.length}
        >
          <GrowthBars rows={data?.bottom5 ?? []} />
          <NewNote names={data?.newBranches} />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChannelCard data={data} filters={filters} loading={isPending} />
        <LoyaltyCard data={data} filters={filters} loading={isPending} />
      </div>
    </div>
  );
}

/** New branches have no full prior year, so they sit outside the YoY ranking. */
function NewNote({ names }: { names?: string[] }) {
  if (!names?.length) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-secondary-foreground">
      <NewBadge />
      {t(names.length === 1 ? "{names} is excluded (no full prior year)." : "{names} are excluded (no full prior year).", { names: names.map(tv).join(isRtl() ? "، " : ", ") })}
    </p>
  );
}

function GrowthBars({ rows }: { rows: { branch: string; region: string; yoy: number | null; sales: number }[] }) {
  return (
    <BarList
      diverging
      valueHeader="YoY %"
      secondHeader="Sales (SAR)"
      rows={rows.map((r) => ({
        key: r.branch,
        label: tv(r.branch),
        prefix: <RegionDot region={r.region} />,
        value: r.yoy ?? 0,
        valueText: signedPct(r.yoy),
        valueTone: (r.yoy ?? 0) >= 0 ? "good" : "bad",
        color: (r.yoy ?? 0) >= 0 ? C.good : C.bad,
        second: short(r.sales),
        tip: [tv(r.region)],
      }))}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Drillable cards                                                            */
/* -------------------------------------------------------------------------- */

const tipLabel = (l: unknown) => periodName(String(l));

/** Clickable dot on a year's line: opens that month's days. */
function yearDot(year: string, color: string, onPick: (year: string, month: number) => void) {
  function ActiveDot(p: { cx?: number; cy?: number; payload?: { m?: number } }) {
    if (p.cx == null || p.cy == null) return <g />;
    const m = p.payload?.m;
    return (
      <g className="cursor-pointer" onClick={() => m && onPick(year, m)}>
        <circle cx={p.cx} cy={p.cy} r={12} fill="transparent" />
        <circle cx={p.cx} cy={p.cy} r={5} fill={color} stroke="var(--card)" strokeWidth={2} />
      </g>
    );
  }
  return ActiveDot;
}

function SalesByYearCard({ data, filters, loading }: CardProps) {
  const d = useTimeDrill({ spec: "sales", filters, root: "year" });
  const years = [...new Set(data?.monthly.map((m) => m.year) ?? [])];
  const monthly = MONTHS.map((_, i) => {
    const row: Record<string, string | number | null> = { label: monthName(i + 1), m: i + 1 };
    for (const y of years) row[y] = data?.monthly.find((x) => x.year === y && x.month === i + 1)?.sales ?? null;
    return row;
  });
  const yearColor = (y: string) => yearStyle(y).color;
  const lineConfig: ChartConfig = Object.fromEntries(years.map((y) => [y, { label: periodName(y), color: yearColor(y) }]));
  const sales = data?.kpis.find((k) => k.key === "sales");
  const salesChange = sales?.prev ? sales.value! / sales.prev - 1 : null;
  const insight =
    salesChange != null
      ? t(salesChange >= 0 ? "Sales up {pct} on last year" : "Sales down {pct} on last year", { pct: pct(Math.abs(salesChange)) })
      : "Monthly sales by year";
  const drillYear = d.path.year ?? d.path.month?.slice(0, 4);
  const color = drillYear && years.includes(drillYear) ? yearColor(drillYear) : C.sales;
  const pick = (year: string, m: number) => d.setPath({ year, month: `${year}-${String(m).padStart(2, "0")}` });

  return (
    <ChartCard
      className="lg:col-span-7"
      title={drillTitle(d, "Total Sales", insight)}
      subtitle={d.drilled ? (d.level === "day" ? "Total Sales per day" : "Total Sales per month") : "Total Sales by month, one line per year · Nov 2026 (partial) excluded"}
      loading={loading}
      empty={!data?.monthly.length}
    >
      <TimeDrillBar drill={d} hint="" />
      {d.drilled ? (
        <DrillState loading={d.loading} error={d.error} empty={!d.rows?.length}>
          <Legend items={[{ label: periodName(drillYear ?? ""), color }]} />
          <ChartContainer config={{ sales: { label: t("Total Sales"), color } }} className={cn("mt-2 aspect-auto h-[260px] w-full", clickable(d.canDrill))}>
            <LineChart data={d.rows} margin={{ left: 4, right: 12, top: 8 }} onClick={(s) => d.drill(rowAt(s, d.rows)?.period)}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={periodTick} minTickGap={8} />
              <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={tipLabel} formatter={(v) => sar(Number(v))} />} />
              <Line type="monotone" dataKey="sales" stroke="var(--color-sales)" strokeWidth={3} dot={partialDot(color, 3, { rows: d.rows, key: "sales", format: (v) => sar(v) })} />
            </LineChart>
          </ChartContainer>
        </DrillState>
      ) : (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary-foreground">
            {years.map((y) => (
              <button key={y} type="button" onClick={() => d.toYear(y)} className="flex cursor-pointer items-center gap-1.5 transition-colors duration-200 hover:text-foreground">
                {yearStyle(y).dash ? (
                  <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: yearColor(y) }} />
                ) : (
                  <span className="inline-block size-2.5 rounded-full" style={{ background: yearColor(y) }} />
                )}
                {periodName(y)}
              </button>
            ))}
          </div>
          <ChartContainer config={lineConfig} className="mt-2 aspect-auto h-[260px] w-full">
            <ComposedChart data={monthly} margin={{ left: 4, right: 16, top: 24 }}>
              <defs>
                <linearGradient id="ytd-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--gold)" stopOpacity={0.25} />
                  <stop offset="100%" stopColor="var(--gold)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${periodName(String(n))}: ${sar(Number(v))}`} />} />
              {years.includes("2026") ? (
                <Area type="monotone" dataKey="2026" fill="url(#ytd-fill)" stroke="none" tooltipType="none" activeDot={false} isAnimationActive={false} />
              ) : null}
              {years.map((y) => {
                const st = yearStyle(y);
                const latest = y === years[years.length - 1];
                return (
                  <Line
                    type="monotone"
                    key={y}
                    dataKey={y}
                    stroke={`var(--color-${y})`}
                    strokeWidth={st.width}
                    strokeDasharray={st.dash}
                    dot={latest ? endDot(st.color, { rows: monthly, key: y, format: (v) => sar(v) }) : false}
                    activeDot={yearDot(y, yearColor(y), pick)}
                    connectNulls={false}
                  />
                );
              })}
            </ComposedChart>
          </ChartContainer>
        </>
      )}
      <p className="mt-1 text-xs text-secondary-foreground">{t(YEAR_NOTE)}</p>
    </ChartCard>
  );
}

function RegionCard({ data, filters, loading }: CardProps) {
  const h = useHierDrill<{ name: string; sales: number; yoy: number | null }>("regionSales", filters);
  const top = data?.regions[0];
  const rows = h.drilled ? h.rows : data?.regions.map((r) => ({ name: r.region, sales: r.sales, yoy: r.yoy }));
  const lead = h.rows?.[0];
  return (
    <ChartCard
      className="lg:col-span-5"
      title={
        h.drilled
          ? lead
            ? t("{branch} leads {region}", { branch: tv(lead.name), region: tv(h.parent) })
            : t("{region} branches", { region: tv(h.parent) })
          : top
            ? t("{region} leads regional sales", { region: tv(top.region) })
            : "Sales by region"
      }
      subtitle={t("Total Sales {period} · bar values: sales, then YoY %", { period: periodText(data?.period) })}
      loading={loading}
      empty={!data?.regions.length}
    >
      <HierDrillBar drill={h} rootLabel="All regions" childLabel="branches" />
      <DrillState loading={h.loading} error={h.error} empty={!rows?.length}>
        <BarList
          narrow={!h.drilled}
          highlightTop
          valueHeader="Sales (SAR)"
          secondHeader="YoY %"
          onRowClick={h.drilled ? undefined : h.open}
          rows={(rows ?? []).map((r) => ({
            key: r.name,
            label: tv(r.name),
            prefix: <RegionDot region={h.parent ?? r.name} />,
            value: r.sales,
            valueText: short(r.sales),
            second: r.yoy == null ? "—" : signedPct(r.yoy),
            secondTone: r.yoy == null ? "muted" : r.yoy >= 0 ? "good" : "bad",
          }))}
        />
      </DrillState>
    </ChartCard>
  );
}

function ChannelCard({ data, filters, loading }: CardProps) {
  const d = useTimeDrill({ spec: "channelShare", filters, root: "year" });
  const channels = data?.channels ?? [];
  const color = (c: string) => SERIES[Math.max(0, channels.indexOf(c)) % SERIES.length];
  const latest = data?.channelByYear[data.channelByYear.length - 1];
  const top = channels[0];
  const rows: Record<string, unknown>[] | undefined = d.drilled
    ? d.rows
    : data?.channelByYear.map((r) => ({ ...r, period: String(r.year).slice(0, 4) }));
  return (
    <ChartCard
      title={drillTitle(d, "Channel share of sales", top && latest ? t("{channel} drives {pct} of sales", { channel: tv(top), pct: pct(Number(latest[top]), 0) }) : "Sales mix by channel")}
      subtitle={{ year: "Share of Total Sales by channel, per year", month: "Share of Total Sales by channel, per month", day: "Share of Total Sales by channel, per day" }[d.level]}
      loading={loading}
      empty={!data?.channelByYear.length}
    >
      <TimeDrillBar drill={d} hint="" />
      <Legend items={channels.map((c) => ({ label: c, color: color(c) }))} />
      <DrillState loading={d.loading} error={d.error} empty={!rows?.length}>
        <ChartContainer
          config={Object.fromEntries(channels.map((c) => [c, { label: tv(c), color: color(c) }]))}
          className={cn("mt-2 aspect-auto h-[250px] w-full", clickable(d.canDrill))}
        >
          <BarChart data={rows} margin={{ top: 8 }} onClick={(s) => d.drill(rowAt(s, rows)?.period as string | undefined)}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={periodTick} minTickGap={4} />
            <YAxis tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={[0, 1]} />
            <ChartTooltip content={<ChartTooltipContent labelFormatter={tipLabel} formatter={(v, n) => `${tv(String(n))}: ${pct(Number(v))}`} />} />
            {channels.map((c) => (
              <Bar key={c} dataKey={c} stackId="a" fill={color(c)} maxBarSize={72}>
                {d.level !== "day" ? (
                  <LabelList dataKey={c} position="center" className="fill-foreground text-[11px] font-semibold" formatter={(v) => (Number(v) >= 0.08 ? pct(Number(v), 0) : "")} />
                ) : null}
              </Bar>
            ))}
          </BarChart>
        </ChartContainer>
      </DrillState>
      <p className="mt-1 text-xs text-secondary-foreground">{t(YEAR_NOTE)}</p>
    </ChartCard>
  );
}

function LoyaltyCard({ data, filters, loading }: CardProps) {
  const d = useTimeDrill({ spec: "loyalty", filters, root: "year" });
  const first = data?.loyalty[0];
  const last = data?.loyalty[data.loyalty.length - 1];
  const rows: Record<string, unknown>[] | undefined = d.drilled ? d.rows : data?.loyalty.map((r) => ({ ...r, period: r.year.slice(0, 4) }));
  return (
    <ChartCard
      title={drillTitle(
        d,
        "Orders & Loyalty Order %",
        last && first
          ? t((last.loyalty ?? 0) >= (first.loyalty ?? 0) ? "Loyalty orders up from {a} to {b}" : "Loyalty orders down from {a} to {b}", { a: pct(first.loyalty, 0), b: pct(last.loyalty, 0) })
          : "Loyalty order share by year",
      )}
      subtitle={{ year: "Orders (columns) and Loyalty Order % (line) per year · 2026 is YTD", month: "Orders (columns) and Loyalty Order % (line) per month", day: "Orders (columns) and Loyalty Order % (line) per day" }[d.level]}
      loading={loading}
      empty={!data?.loyalty.length}
    >
      <TimeDrillBar drill={d} hint="" />
      <Legend
        items={[
          { label: "Orders", color: C.context },
          { label: "Loyalty Order %", color: C.sales },
        ]}
      />
      <DrillState loading={d.loading} error={d.error} empty={!rows?.length}>
        <ChartContainer
          config={{ orders: { label: t("Orders"), color: C.context }, loyalty: { label: t("Loyalty Order %"), color: C.sales } }}
          className={cn("mt-2 aspect-auto h-[250px] w-full", clickable(d.canDrill))}
        >
          <ComposedChart data={rows} margin={{ top: 16, right: 4 }} onClick={(s) => d.drill(rowAt(s, rows)?.period as string | undefined)}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={periodTick} minTickGap={4} />
            <YAxis yAxisId="l" tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} width={yw(48)} />
            <YAxis yAxisId="r" orientation="right" tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={[0, 1]} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={tipLabel}
                  formatter={(v, n) => (n === "loyalty" ? `${t("Loyalty Order %")}: ${pct(Number(v))}` : `${t("Orders")}: ${compact(Number(v))}`)}
                />
              }
            />
            <Bar yAxisId="l" dataKey="orders" fill="var(--color-orders)" radius={[6, 6, 0, 0]} maxBarSize={64} />
            <Line type="monotone" yAxisId="r" dataKey="loyalty" stroke="var(--color-loyalty)" strokeWidth={3} dot={d.level === "day" ? false : { r: 4 }}>
              {d.level === "year" ? (
                <LabelList dataKey="loyalty" position="top" className="fill-foreground text-[11px] font-semibold" formatter={(v) => pct(Number(v))} />
              ) : null}
            </Line>
          </ComposedChart>
        </ChartContainer>
      </DrillState>
      <p className="mt-1 text-xs text-secondary-foreground">{t(YEAR_NOTE)}</p>
    </ChartCard>
  );
}
