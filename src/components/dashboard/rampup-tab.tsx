import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getRampUp } from "../../lib/api/planning.functions";
import { dateText, money, num, pct, sar, sarTick } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { clickable, drillTitle, DrillState, periodName, periodTick, rowAt, TimeDrillBar, useTimeDrill } from "./drill";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, KpiCard, KPI_GRID, KpiSkeleton, Legend, RegionDot, SERIES, Takeaways, yw } from "./ui";

/** Compare a new branch's ratio to the established benchmark; lower labour % is better. */
function VsCell({ value, bench, format, lowerIsBetter }: { value: number | null; bench: number | null; format: (n: number | null) => string; lowerIsBetter?: boolean }) {
  const better = value != null && bench != null ? (lowerIsBetter ? value <= bench : value >= bench) : null;
  return (
    <Td align="end" className={cn(better === true && "text-good-text", better === false && "text-bad-text")}>
      {format(value)}
    </Td>
  );
}

export function RampUpTab({ filters }: { filters: Filters }) {
  const { lang } = useLang();
  const { data, isPending, error } = useQuery({
    queryKey: ["rampup", filters],
    queryFn: () => getRampUp({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const cd = useTimeDrill({
    spec: "branchAvgDaily",
    filters: { region: filters.region },
    root: "month",
    series: data?.branches.map((b) => b.branch) ?? [],
    total: { key: "Established", in: data?.established.names ?? [] },
  });
  if (error) return <ErrorNote error={error} />;

  const branches = data?.branches ?? [];
  const color = (b: string) => SERIES[Math.max(0, branches.findIndex((x) => x.branch === b)) % SERIES.length];
  const est = data?.established;
  const leader = [...branches].filter((b) => b.monthsTo80 != null).sort((a, b) => (a.monthsTo80 ?? 99) - (b.monthsTo80 ?? 99))[0];
  const legend = branches.map((b) => ({ label: tv(b.branch), color: color(b.branch) }));
  const calRows: Record<string, unknown>[] | undefined = cd.drilled ? cd.rows : data?.calendar;
  const config = Object.fromEntries(branches.map((b) => [b.branch, { label: tv(b.branch), color: color(b.branch) }]));

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={4} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} />)}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={leader ? t("{branch} hit 80% of an established branch fastest — month {n}", { branch: tv(leader.branch), n: leader.monthsTo80 }) : "Ramp-up by months since opening"}
          subtitle="Ramp index = branch's average daily sales ÷ established branches' average, same calendar month · full months only"
          loading={isPending}
          empty={!data?.curves.length}
        >
          <Legend items={[...legend, { label: t("{a} / {b} of established", { a: pct(0.8, 0), b: pct(1, 0) }), color: C.context, dashed: true }]} />
          <ChartContainer config={config} className="mt-2 aspect-auto h-[300px] w-full">
            <LineChart data={data?.curves} margin={{ left: 4, right: 12, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="idx" tickLine={false} axisLine={false} tickFormatter={(v) => t("M{n}", { n: v })} />
              <YAxis tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(44)} domain={[0, "auto"]} />
              <ReferenceLine y={0.8} stroke={C.context} strokeDasharray="4 4" />
              <ReferenceLine y={1} stroke={C.context} strokeDasharray="4 4" />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(_l, p) => t("Month {n} since opening", { n: p?.[0]?.payload?.idx ?? "" })} formatter={(v, n) => `${tv(String(n))}: ${pct(Number(v), 0)}`} />} />
              {branches.map((b) => (
                <Line type="monotone" key={b.branch} dataKey={b.branch} stroke={color(b.branch)} strokeWidth={2.2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={drillTitle(cd, "Avg daily sales", "New branches still trade below the established average day")}
          subtitle={
            cd.drilled
              ? "Daily sales per branch vs the established average · established = branches open since Jan 2024"
              : "Average daily sales by month · established = branches open since Jan 2024 · Nov 2026 excluded (partial)"
          }
          loading={isPending}
          empty={!data?.calendar.length}
        >
          <TimeDrillBar drill={cd} hint="Click a month to see its days." />
          <Legend items={[{ label: t("Established avg"), color: C.context }, ...legend]} />
          <DrillState loading={cd.loading} error={cd.error} empty={cd.drilled && !cd.rows?.length}>
          <ChartContainer
            config={{ Established: { label: t("Established avg"), color: C.context }, ...config }}
            className={cn("mt-2 aspect-auto h-[280px] w-full", clickable(cd.canDrill))}
          >
            <LineChart
              data={calRows}
              margin={{ left: 4, right: 12, top: 8 }}
              onClick={(st) => {
                const r = rowAt(st, calRows) as { month?: string; period?: string } | undefined;
                cd.drill(r?.period ?? r?.month);
              }}
            >
              <CartesianGrid vertical={false} />
              <XAxis dataKey={cd.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={(v) => periodTick(String(v))} minTickGap={cd.drilled ? 6 : 24} />
              <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v, n) => `${n === "Established" ? t("Established avg") : tv(String(n))}: ${t("{v} a day", { v: sar(Number(v)) })}`} />} />
              <Line type="monotone" dataKey="Established" stroke={C.context} strokeWidth={2.5} dot={false} />
              {branches.map((b) => (
                <Line type="monotone" key={b.branch} dataKey={b.branch} stroke={color(b.branch)} strokeWidth={2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ChartContainer>
          </DrillState>
        </ChartCard>
      </div>

      <ChartCard
        title="New branch scorecard: newest first"
        subtitle={t("Efficiency is 2026 YTD; green/red = better/worse than the {n} established branches", { n: est?.count ?? "" })}
        loading={isPending}
        empty={!branches.length}
      >
        <DataTable>
          <Thead>
            <Th first>{t("Branch")}</Th>
            <Th>{t("Opened")}</Th>
            <Th align="end">{t("Months")}</Th>
            <Th align="end">{t("Index (Oct)")}</Th>
            <Th align="end">{t("To {pct}", { pct: pct(0.8, 0) })}</Th>
            <Th align="end">{t("2026 sales (SAR)")}</Th>
            <Th align="end">{t("Labour %")}</Th>
            <Th align="end">{t("SPLH (SAR)")}</Th>
            <Th align="end">{t("AOV (SAR)")}</Th>
          </Thead>
          <Tbody>
            {branches.map((b) => (
              <Tr key={b.branch}>
                <Td first>
                  <NameCell name={tv(b.branch)} sub={tv(b.type)} max={200} marker={<RegionDot region={b.region} />} />
                </Td>
                <Td className="text-secondary-foreground">{dateText(b.opened)}</Td>
                <Td align="end">{b.monthsOpen}</Td>
                <Td align="end" className={(b.latestIndex ?? 0) >= 0.8 ? "text-good-text" : "text-bad-text"}>
                  {pct(b.latestIndex, 0)}
                </Td>
                <Td align="end">{b.monthsTo80 != null ? t("M{n}", { n: b.monthsTo80 }) : t("not yet")}</Td>
                <Td align="end">{money(b.ytdSales)}</Td>
                <VsCell value={b.labour} bench={est?.labour ?? null} format={(n) => pct(n)} lowerIsBetter />
                <VsCell value={b.splh} bench={est?.splh ?? null} format={(n) => num(n, 0)} />
                <VsCell value={b.aov} bench={est?.aov ?? null} format={(n) => num(n, 1)} />
              </Tr>
            ))}
          </Tbody>
        </DataTable>
        <p className="mt-2 text-xs text-secondary-foreground">
          {t("Established benchmark: Labour {labour} · SPLH {splh} · AOV {aov}.", { labour: pct(est?.labour), splh: num(est?.splh, 0), aov: sar(est?.aov, 1) })}
        </p>
      </ChartCard>
    </div>
  );
}
