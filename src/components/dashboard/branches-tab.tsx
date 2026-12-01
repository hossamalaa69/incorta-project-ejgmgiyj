import { Badge } from "@incorta/ui/components/badge";
import { Button } from "@incorta/ui/components/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

import { getBranches, getDrill, type Filters } from "../../lib/api/dashboard.functions";
import { int, money, monthLabel, monthName, monthShort, num, PARTIAL_MONTH, pct, periodText, sar, sarFull, sarTick, short, signedPct } from "../../lib/format";
import { isRtl, t, tv } from "../../lib/i18n";
import { clickable, drillTitle, DrillState, endDot, partialDot, periodName, periodTick, rowAt, TimeDrillBar, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, TextCell, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, DeltaPill, ErrorNote, NewBadge, Pill, Heatmap, Legend, RegionDot, regionColor, SERIES, serviceHours, Takeaways, yw } from "./ui";

export function BranchesTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["branches", filters],
    queryFn: () => getBranches({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const worstDrill = useTimeDrill({
    spec: "sales",
    filters: { region: filters.region, branch: data?.worst?.branch ?? "", channel: filters.channel },
    root: "month",
    ly: "y2025",
  });
  if (error) return <ErrorNote error={error} />;

  const regions = [...new Set(data?.table.map((r) => r.region) ?? [])].sort();
  const weekdays = [...new Map([...(data?.heatmap ?? [])].sort((a, b) => a.weekdayNo - b.weekdayNo).map((h) => [h.weekday, h.weekdayNo])).keys()];
  const hours = serviceHours(data?.heatmap.map((h) => h.hour) ?? []).map(String);
  const heatIndex = new Map(data?.heatmap.map((h) => [`${h.weekday}|${h.hour}`, h.orders]));
  const highLabour = data?.table.filter((r) => (r.labour ?? 0) > 0.45).length ?? 0;
  const top = data?.table[0];
  const topType = data?.types[0];
  const worst = data?.worst;
  const trend = (worst?.trend ?? []).filter((r) => !r.partial).map((r) => ({ ...r, label: monthName(Number(r.month)) }));
  const trendRows: Record<string, unknown>[] = worstDrill.drilled ? (worstDrill.rows ?? []).map((r) => ({ ...r, y2026: r.sales })) : trend;

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className="grid gap-6 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-5"
          title={top ? t("{branch} tops branch sales", { branch: tv(top.branch) }) : "Branch sales ranking"}
          subtitle={t("Branch Sales · {period} · dot colour = region", { period: periodText(data?.period) })}
          loading={isPending}
          empty={!data?.table.length}
        >
          <Legend items={regions.map((r) => ({ label: r, color: regionColor(r) }))} />
          <div className="mt-3">
            <BarList
              highlightTop
              valueHeader="Sales (SAR)"
              rows={(data?.table ?? []).map((r) => ({
                key: r.branch,
                label: tv(r.branch),
                prefix: <RegionDot region={r.region} />,
                value: r.sales,
                valueText: short(r.sales),
                tip: [tv(r.region)],
              }))}
            />
          </div>
        </ChartCard>

        <ChartCard
          className="xl:col-span-7"
          title={t("{n} branches spend over 45% of sales on labour", { n: highLabour })}
          subtitle={
            <>
              {t("{period} · Labour Cost %:", { period: periodText(data?.period) })} <span className="text-bad-text">{t("red > {v}", { v: pct(0.45, 0) })}</span>
              {isRtl() ? "، " : ", "}
              <span className="text-good-text">{t("green < {v}", { v: pct(0.3, 0) })}</span>
            </>
          }
          loading={isPending}
          empty={!data?.table.length}
        >
          <DataTable maxHeight={640}>
            <Thead>
              <Th first>{t("Branch")}</Th>
              <Th>{t("Region")}</Th>
              <Th>{t("Type")}</Th>
              <Th align="end">{t("Sales (SAR)")}</Th>
              <Th align="center">{t("YoY")}</Th>
              <Th align="end">{t("AOV (SAR)")}</Th>
              <Th align="end">{t("Sales / Lab. Hr (SAR)")}</Th>
              <Th align="center">{t("Labour %")}</Th>
            </Thead>
            <Tbody>
              {data?.table.map((r) => (
                <Tr key={r.branch}>
                  <Td first>
                    <NameCell name={tv(r.branch)} max={180} />
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <RegionDot region={r.region} />
                      <TextCell text={tv(r.region)} max={120} />
                    </span>
                  </Td>
                  <Td className="text-secondary-foreground">
                    <TextCell text={tv(r.type)} max={140} />
                  </Td>
                  <Td align="end">{money(r.sales)}</Td>
                  <Td align="center">{r.isNew ? <NewBadge /> : <DeltaPill value={r.yoy} />}</Td>
                  <Td align="end">{num(r.aov)}</Td>
                  <Td align="end">{num(r.splh)}</Td>
                  <Td align="center">
                    <Pill tone={(r.labour ?? 0) > 0.45 ? "bad" : r.labour != null && r.labour < 0.3 ? "good" : "neutral"}>{pct(r.labour)}</Pill>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </DataTable>
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Low productivity drives high labour cost"
          subtitle="Sales per Labour Hour (x) vs Labour Cost % (y) · one dot per branch"
          loading={isPending}
          empty={!data?.table.length}
        >
          <Legend items={regions.map((r) => ({ label: r, color: regionColor(r) }))} />
          <ChartContainer config={{ labour: { label: t("Labour Cost %") } }} className="mt-2 aspect-auto h-[280px] w-full">
            <ScatterChart margin={{ top: 10, right: 16, bottom: 22, left: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis type="number" dataKey="splh" name={t("Sales / labour hr")} tickFormatter={(v) => num(Number(v), 0)} domain={["auto", "auto"]} label={{ value: t("Sales per Labour Hour (SAR)"), position: "insideBottom", offset: -14, fontSize: 11, fill: "var(--secondary-foreground)" }} />
              <YAxis type="number" dataKey="labour" name={t("Labour Cost %")} tickFormatter={(v) => pct(Number(v), 0)} width={yw(42)} domain={["auto", "auto"]} label={{ value: t("Labour Cost %"), angle: -90, position: "insideLeft", offset: 0, dx: -6, fontSize: 11, fill: "var(--secondary-foreground)", style: { textAnchor: "middle" } }} />
              <ZAxis range={[70, 70]} />
              <ReferenceLine y={0.45} stroke={C.bad} strokeDasharray="4 4" label={{ value: pct(0.45, 0), position: "insideTopLeft", fontSize: 10, fill: C.bad }} />
              <ReferenceLine y={0.3} stroke={C.good} strokeDasharray="4 4" label={{ value: pct(0.3, 0), position: "insideBottomLeft", fontSize: 10, fill: C.good }} />
              <ChartTooltip
                cursor={false}
                content={({ active, payload }) =>
                  active && payload?.[0] ? (
                    <TipBox
                      title={tv(payload[0].payload.branch)}
                      lines={[
                        t("{v} per labour hour", { v: sarFull(payload[0].payload.splh) }),
                        `${t("Labour Cost %")}: ${pct(payload[0].payload.labour)}`,
                      ]}
                    />
                  ) : null
                }
              />
              {regions.map((rg) => (
                <Scatter key={rg} data={data?.table.filter((r) => r.region === rg)} fill={regionColor(rg)} />
              ))}
            </ScatterChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={drillTitle(
            worstDrill,
            worst ? t("{branch} sales", { branch: tv(worst.branch) }) : "Branch sales",
            worst ? t("{branch} has slid since May 2026", { branch: tv(worst.branch) }) : "Worst-trending branch",
          )}
          subtitle={
            worstDrill.drilled
              ? "Daily sales vs the same day last year"
              : worst
                ? t("Monthly sales 2026 vs 2025 · May–Oct {pct} YoY · Nov 2026 (partial) excluded", { pct: signedPct(worst.growth) })
                : "Lowest May–Oct 2026 growth vs 2025"
          }
          loading={isPending}
          empty={!trend.length}
        >
          <TimeDrillBar drill={worstDrill} hint="Click a month to see its days." />
          <Legend
            items={[
              { label: "2026", color: "var(--year-2026)" },
              { label: "2025", color: "var(--year-2025)" },
            ]}
          />
          <ChartContainer
            config={{ y2026: { label: "2026", color: "var(--year-2026)" }, y2025: { label: "2025", color: "var(--year-2025)" } }}
            className={cn("mt-2 aspect-auto h-[240px] w-full", clickable(worstDrill.canDrill))}
          >
            {worstDrill.drilled ? (
              <DrillState loading={worstDrill.loading} error={worstDrill.error} empty={!trendRows.length}>
                <LineChart data={trendRows} margin={{ top: 12, right: 12 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={periodTick} minTickGap={6} />
                  <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
                  <ChartTooltip
                    content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v, n) => `${t(n === "y2026" ? "This year" : "Last year")}: ${sar(Number(v))}`} />}
                  />
                  <Line type="monotone" dataKey="y2025" stroke="var(--color-y2025)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="y2026" stroke="var(--color-y2026)" strokeWidth={3} dot={partialDot("var(--year-2026)", 3, { rows: trendRows, key: "y2026", format: sar })} />
                </LineChart>
              </DrillState>
            ) : (
              <LineChart
                data={trend}
                margin={{ top: 12, right: 12 }}
                onClick={(st) => {
                  const r = rowAt(st, trend);
                  if (r) worstDrill.toMonth(`2026-${r.month}`);
                }}
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} />
                <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
                <ReferenceArea x1={monthName(5)} x2={monthName(10)} fill="var(--chart-bad)" fillOpacity={0.06} label={{ value: t("Decline"), position: "insideTop", fontSize: 11, fill: C.bad }} />
                <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${n === "y2026" ? "2026" : "2025"}: ${sar(Number(v))}`} />} />
                <Line type="monotone" dataKey="y2025" stroke="var(--color-y2025)" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="y2026" stroke="var(--color-y2026)" strokeWidth={3} dot={endDot("var(--year-2026)", { rows: trend, key: "y2026", format: sar })} />
              </LineChart>
            )}
          </ChartContainer>
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-7"
          title={
            data?.heatmap.length
              ? (() => {
                  const peak = [...data.heatmap].sort((a, b) => b.orders - a.orders)[0];
                  return t("Orders peak {day} at {hour}:00", { day: tv(peak.weekday), hour: String(peak.hour).padStart(2, "0") });
                })()
              : "Orders by weekday and hour"
          }
          subtitle="Orders in thousands by weekday and hour, 06:00–01:00 (week starts Sunday)"
          loading={isPending}
          empty={!data?.heatmap.length}
        >
          <Heatmap
            rows={weekdays}
            cols={hours}
            value={(r, c) => heatIndex.get(`${r}|${c}`) ?? null}
            format={(v) => num(v / 1000, 1)}
            timeAxis
            colLabel={(c) => c.padStart(2, "0")}
          />
        </ChartCard>

        <ChartCard
          className="lg:col-span-5"
          title={topType ? t("{type} branches sell the most", { type: tv(String(topType.type)) }) : "Sales by branch type and daypart"}
          subtitle="Total Sales by branch type, stacked by daypart"
          loading={isPending}
          empty={!data?.types.length}
        >
          <Legend items={(data?.dayparts ?? []).map((d, i) => ({ label: d, color: SERIES[i] }))} />
          <ChartContainer
            config={Object.fromEntries((data?.dayparts ?? []).map((d, i) => [d, { label: tv(d), color: SERIES[i] }]))}
            className="mt-2 aspect-auto h-[250px] w-full"
          >
            <BarChart data={data?.types} margin={{ top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="type" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} tickFormatter={tv} />
              <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => tv(String(l))} formatter={(v, n) => `${tv(String(n))}: ${sar(Number(v))}`} />} />
              {data?.dayparts.map((d, i) => (
                <Bar key={d} dataKey={d} stackId="a" fill={SERIES[i]} maxBarSize={64} />
              ))}
            </BarChart>
          </ChartContainer>
        </ChartCard>
      </div>

      <DrillCard key={JSON.stringify(filters)} filters={filters} />
    </div>
  );
}

function TipBox({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs shadow-md">
      <div className="font-medium text-foreground">{title}</div>
      {lines.map((l) => (
        <div key={l} className="text-secondary-foreground">
          {l}
        </div>
      ))}
    </div>
  );
}

function DrillCard({ filters }: { filters: Filters }) {
  const [region, setRegion] = useState<string>();
  const [branch, setBranch] = useState<string>();
  const { data, isPending } = useQuery({
    queryKey: ["drill", filters, region, branch],
    queryFn: () => getDrill({ data: { ...filters, drillRegion: region, drillBranch: branch } }),
    placeholderData: keepPreviousData,
  });
  const days = useTimeDrill({ spec: "sales", filters: { ...filters, branch: branch ?? "" }, root: "month" });
  const level = days.drilled ? "day" : (data?.level ?? "region");
  const rows: { name: string; key: string; sales: number; partial?: boolean }[] = days.drilled
    ? (days.rows ?? []).map((r) => ({ name: r.period, key: r.period, sales: Number(r.sales ?? 0), partial: r.partial }))
    : (data?.rows ?? []).map((r) => (data?.level === "month" ? { ...r, name: monthLabel(r.key), partial: r.key === PARTIAL_MONTH } : r));
  const onClick = (key: string) => {
    if (level === "region") setRegion(key);
    else if (level === "branch") setBranch(key);
    else if (level === "month") days.toMonth(key);
  };
  const lead = rows[0];

  return (
    <ChartCard
      title={
        level === "day"
          ? `${t("Total Sales")} — ${days.periodTitle} · ${tv(branch)}`
          : level === "month"
          ? t("{branch}: monthly sales", { branch: tv(branch) })
          : lead
            ? level === "region"
              ? t("{region} leads regions", { region: tv(lead.name) })
              : t("{branch} leads {region}", { branch: tv(lead.name), region: tv(region) })
            : "Sales drill-down"
      }
      subtitle={
        <span className="flex flex-wrap items-center gap-1">
          <button type="button" className="cursor-pointer text-hyperlink hover:underline" onClick={() => (setRegion(undefined), setBranch(undefined))}>
            {t("All regions")}
          </button>
          {region ? (
            <>
              <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
              <button type="button" className="cursor-pointer text-hyperlink hover:underline" onClick={() => setBranch(undefined)}>
                {tv(region)}
              </button>
            </>
          ) : null}
          {branch ? (
            <>
              <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
              {days.drilled ? (
                <button type="button" className="cursor-pointer text-hyperlink hover:underline" onClick={() => days.setPath({})}>
                  {tv(branch)}
                </button>
              ) : (
                <span>{tv(branch)}</span>
              )}
            </>
          ) : null}
          {days.path.month ? (
            <>
              <ChevronRight className="size-3 rtl:rotate-180" aria-hidden />
              <span>{periodName(days.path.month)}</span>
            </>
          ) : null}
          <span className="ms-1">
            ·{" "}
            {t(
              level === "day"
                ? days.hasPartial
                  ? "Nov 2026 is partial"
                  : "daily sales"
                : level === "month"
                  ? "click a month to see its days · Nov 2026 is partial"
                  : "click a bar to drill down",
            )}
          </span>
        </span>
      }
      action={
        region ? (
          <Button
            size="sm"
            variant="outline"
            className="cursor-pointer"
            onClick={() => (days.drilled ? days.setPath({}) : branch ? setBranch(undefined) : setRegion(undefined))}
          >
            {t("Back")}
          </Button>
        ) : (
          <Badge variant="outline">{t("Region → Branch → Month → Day")}</Badge>
        )
      }
      loading={isPending || days.loading}
      empty={!rows.length}
    >
      <ChartContainer config={{ sales: { label: t("Total Sales"), color: C.sales } }} className={cn("aspect-auto h-[300px] w-full", clickable(level !== "day"))}>
        <BarChart
          data={rows}
          margin={{ top: 16, bottom: level === "month" ? 24 : level === "branch" ? 48 : 0 }}
          onClick={(st) => {
            const k = rowAt(st, rows)?.key;
            if (k) onClick(k);
          }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={false}
            interval={level === "day" ? "preserveStartEnd" : 0}
            angle={level === "region" || level === "day" ? 0 : -35}
            textAnchor={level === "region" || level === "day" ? "middle" : "end"}
            tick={{ fontSize: 10.5 }}
            tickFormatter={(v: string) =>
              level === "day" ? periodTick(v) : level === "month" ? monthShort(rows.find((r) => r.name === v)?.key ?? "") : tv(v)
            }
          />
          <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
          <ChartTooltip
            content={<ChartTooltipContent labelFormatter={(l) => (level === "day" ? periodName(String(l)) : tv(String(l)))} formatter={(v) => sar(Number(v))} hideIndicator />}
          />
          <Bar dataKey="sales" radius={[6, 6, 0, 0]}>
            {rows.map((r) => (
              <Cell
                key={r.key}
                fill={
                  level === "region"
                    ? regionColor(r.key)
                    : level === "branch"
                      ? regionColor(region)
                      : r.partial
                        ? C.context
                        : C.sales
                }
              />
            ))}
            {level === "region" || level === "branch" ? (
              <LabelList dataKey="sales" position="top" className="fill-foreground text-[10.5px]" formatter={(v) => sarTick(Number(v))} />
            ) : null}
          </Bar>
        </BarChart>
      </ChartContainer>
      {level === "month" ? (
        <p className="mt-1 text-xs text-secondary-foreground">{t("* Nov 2026 (partial, data to 28 Nov) shown in grey. {n} months.", { n: int(rows.length) })}</p>
      ) : null}
    </ChartCard>
  );
}
