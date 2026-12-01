import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getSuppliers } from "../../lib/api/planning.functions";
import { int, isZero, money, num, pct, sar, short, signedPct, signedPp } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { clickable, drillTitle, DrillState, endDot, HierDrillBar, periodName, periodTick, rowAt, TimeDrillBar, useHierDrill, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, Heatmap, KpiCard, KPI_GRID, KpiSkeleton, Legend, Takeaways, yw } from "./ui";

const GRADE_CLASS: Record<string, string> = {
  A: "bg-[#E4F4EC] text-good-text",
  B: "bg-[#E4F4EC] text-good-text",
  C: "bg-warning text-warning-foreground",
  D: "bg-[#FBE7E2] text-bad-text",
};

export function SuppliersTab({ filters }: { filters: Filters }) {
  const { lang } = useLang();
  const { data, isPending, error } = useQuery({
    queryKey: ["suppliers", filters],
    queryFn: () => getSuppliers({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const td = useTimeDrill({
    spec: "supplierOnTime",
    filters: { ...filters, year: undefined, month: undefined },
    root: "month",
    series: data?.worst ?? [],
    total: { key: "Network" },
  });
  const spendDrill = useHierDrill<{ name: string; spend: number }>("supplierSpend", filters);
  const unitDrill = useHierDrill<{ name: string; cur: number | null; prev: number | null; change: number | null }>("categoryUnitCost", filters);
  if (error) return <ErrorNote error={error} />;

  const suppliers = data?.suppliers ?? [];
  const spend = data?.spend ?? [];
  const top = spend[0];
  const spendTotal = spend.reduce((s, x) => s + (x.spend ?? 0), 0);
  const worst = data?.worst ?? [];
  const unit = data?.unitCost ?? [];
  const rising = unit.filter((u) => (u.change ?? 0) > 0).length;
  const trendRows: Record<string, unknown>[] | undefined = td.drilled ? td.rows : data?.trend;
  const spendRows = (spendDrill.drilled ? spendDrill.rows : spend.map((x) => ({ name: x.supplier, spend: x.spend ?? 0 }))) ?? [];
  const unitRows = (unitDrill.drilled ? unitDrill.rows : unit.map((u) => ({ name: u.category, cur: u.cur, prev: u.prev, change: u.change }))) ?? [];
  const heat = new Map((data?.heatRows ?? []).map((r) => [r.supplier, r.values]));
  const lineConfig = {
    Network: { label: t("Network"), color: C.sales },
    ...Object.fromEntries(worst.map((w) => [w, { label: tv(w), color: C.bad }])),
  };

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={5} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} compareLabel="LY" />)}
      </div>

      <ChartCard
        title={suppliers[0] ? t("{supplier} needs a performance review", { supplier: tv(suppliers[0].supplier) }) : "Supplier scorecard"}
        subtitle="Worst on-time first · grade A ≥ 95%, B 90–95%, C 85–90%, D < 85% · on-time change vs the same period last year"
        loading={isPending}
        empty={!suppliers.length}
      >
        <DataTable>
          <Thead>
            <Th first>{t("Supplier")}</Th>
            <Th align="center">{t("Grade")}</Th>
            <Th align="end">{t("On-time")}</Th>
            <Th align="end">{t("vs LY")}</Th>
            <Th align="end">{t("Late")}</Th>
            <Th align="end">{t("Avg delay (days)")}</Th>
            <Th align="end">{t("Spend (SAR)")}</Th>
            <Th align="end">{t("PO lines")}</Th>
          </Thead>
          <Tbody>
            {suppliers.map((s) => {
              const d = s.onTime != null && s.onTimePrev != null ? s.onTime - s.onTimePrev : null;
              return (
                <Tr key={`${s.supplier}|${s.category}`}>
                  <Td first>
                    <NameCell name={tv(s.supplier)} sub={tv(s.category)} max={200} />
                  </Td>
                  <Td align="center">
                    {s.grade ? <span className={cn("inline-flex w-8 justify-center rounded-full py-0.5 text-xs font-semibold", GRADE_CLASS[s.grade])}>{s.grade}</span> : "—"}
                  </Td>
                  <Td align="end">{pct(s.onTime)}</Td>
                  <Td align="end" className={d == null || isZero(d) ? "text-secondary-foreground" : d > 0 ? "text-good-text" : "text-bad-text"}>
                    {signedPp(d)}
                  </Td>
                  <Td align="end">{int(s.late)}</Td>
                  <Td align="end">{num(s.delay, 1)}</Td>
                  <Td align="end">{money(s.spend)}</Td>
                  <Td align="end">{int(s.lines)}</Td>
                </Tr>
              );
            })}
          </Tbody>
        </DataTable>
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={drillTitle(td, "On-time Delivery %", worst.length ? "The two weakest suppliers trail the network every month" : "On-time delivery trend")}
          subtitle={td.drilled ? "On-time delivery rate by PO date" : "Monthly on-time delivery rate · Nov 2026* = partial"}
          loading={isPending}
          empty={!data?.trend.length}
        >
          <TimeDrillBar drill={td} />
          <Legend items={[{ label: t("Network"), color: C.sales }, ...worst.map((w, i) => ({ label: tv(w), color: C.bad, dashed: i === 1 }))]} />
          <DrillState loading={td.loading} error={td.error} empty={td.drilled && !td.rows?.length}>
          <ChartContainer config={lineConfig} className={cn("mt-2 aspect-auto h-[260px] w-full", clickable(td.canDrill))}>
            <LineChart
              data={trendRows}
              margin={{ left: 0, right: 12, top: 8 }}
              onClick={(st) => {
                const r = rowAt(st, trendRows) as { month?: string; period?: string } | undefined;
                td.drill(r?.period ?? r?.month);
              }}
            >
              <CartesianGrid vertical={false} />
              <XAxis dataKey={td.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={(v) => periodTick(String(v))} minTickGap={td.drilled ? 6 : 24} />
              <YAxis tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={["auto", 1]} />
              <ReferenceLine y={0.95} stroke={C.good} strokeDasharray="3 3" />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v, n) => `${n === "Network" ? t("Network") : tv(String(n))}: ${pct(Number(v))}`} />} />
              <Line type="monotone" dataKey="Network" stroke={C.sales} strokeWidth={3} dot={endDot(C.sales, { rows: trendRows, key: "Network", format: (v) => pct(v) })} />
              {worst.map((w, i) => (
                <Line type="monotone" key={w} dataKey={w} stroke={C.bad} strokeWidth={1.8} strokeDasharray={i === 1 ? "5 4" : undefined} dot={false} connectNulls />
              ))}
            </LineChart>
          </ChartContainer>
          </DrillState>
          <p className="mt-1 text-xs text-secondary-foreground">{t("Green dashed line = {pct} target (grade A).", { pct: pct(0.95, 0) })}</p>
        </ChartCard>

        <ChartCard
          title={
            spendDrill.drilled
              ? spendRows[0]
                ? t("{product} is the biggest buy from {supplier}", { product: tv(spendRows[0].name), supplier: tv(spendDrill.parent) })
                : t("{supplier} spend by product", { supplier: tv(spendDrill.parent) })
              : top
                ? t("{supplier} takes {pct} of purchase spend", { supplier: tv(top.supplier), pct: pct((top.spend ?? 0) / (spendTotal || 1), 0) })
                : "Purchase spend by supplier"
          }
          subtitle={spendDrill.drilled ? "Purchase value by product in the selected period" : "Purchase value by supplier in the selected period"}
          loading={isPending}
          empty={!spend.length}
        >
          <HierDrillBar drill={spendDrill} rootLabel="All suppliers" childLabel="products" />
          <DrillState loading={spendDrill.loading} error={spendDrill.error} empty={!spendRows.length}>
          <BarList
            highlightTop
            valueHeader="Purchase value (SAR)"
            secondHeader="Share"
            onRowClick={spendDrill.drilled ? undefined : spendDrill.open}
            rows={spendRows.map((r, _i, all) => {
              const total = all.reduce((a, x) => a + x.spend, 0);
              return { key: r.name, label: tv(r.name), value: r.spend, valueText: short(r.spend), second: pct(total ? r.spend / total : null, 0) };
            })}
          />
          </DrillState>
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Where each supplier is late: on-time rate by region"
          subtitle="Lighter cells = more late deliveries in that region"
          loading={isPending}
          empty={!data?.heatRows.length}
        >
          <Heatmap rows={suppliers.map((s) => s.supplier)} cols={data?.regions ?? []} colLabel={tv} value={(r, c) => heat.get(r)?.[c] ?? null} format={(v) => pct(v, 0)} />
        </ChartCard>

        <ChartCard
          title={
            unitDrill.drilled
              ? unitRows[0]
                ? t("{product} saw the biggest cost change in {category}", { product: tv(unitRows[0].name), category: tv(unitDrill.parent) })
                : t("{category} unit cost by product", { category: tv(unitDrill.parent) })
              : unit.length
                ? t("Unit cost rose in {a} of {b} categories", { a: rising, b: unit.length })
                : "Unit cost change by category"
          }
          subtitle="Average cost per unit purchased vs the same period last year · red = more expensive"
          loading={isPending}
          empty={!unit.length}
        >
          <HierDrillBar drill={unitDrill} rootLabel="All categories" childLabel="products" />
          <DrillState loading={unitDrill.loading} error={unitDrill.error} empty={!unitRows.length}>
          <BarList
            diverging
            valueHeader="Change"
            secondHeader="Per unit (SAR)"
            onRowClick={unitDrill.drilled ? undefined : unitDrill.open}
            rows={unitRows.map((u) => ({
              key: u.name,
              label: tv(u.name),
              value: u.change ?? 0,
              valueText: signedPct(u.change),
              valueTone: (u.change ?? 0) > 0 ? "bad" : "good",
              color: (u.change ?? 0) > 0 ? C.bad : C.good,
              second: u.cur == null ? "—" : num(u.cur, 2),
              tip: [t("{a} → {b} per unit", { a: sar(u.prev, 2), b: sar(u.cur, 2) })],
            }))}
          />
          </DrillState>
        </ChartCard>
      </div>
    </div>
  );
}
