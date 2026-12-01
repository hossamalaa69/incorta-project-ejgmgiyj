import { cn } from "@incorta/ui/lib/utils";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ReferenceDot, XAxis, YAxis } from "recharts";

import { getCustomers, type Filters } from "../../lib/api/dashboard.functions";
import { compact, int, money, pct, PARTIAL_MONTH, sar, sarFull, short } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { clickable, drillTitle, DrillState, endDot, HierDrillBar, partialDot, periodName, periodTick, rowAt, TimeDrillBar, useHierDrill, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, TextCell, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, KpiCard, KPI_GRID, KpiSkeleton, Legend, RegionDot, segmentColor, segmentRank, ShareBar, Takeaways, yw } from "./ui";

const TIER_COLOR: Record<string, string> = {
  Platinum: "#2B211B",
  Gold: "var(--gold)",
  Silver: "var(--chart-context)",
  Bronze: "var(--copper)",
};
const GENDER_COLOR: Record<string, string> = { M: "var(--chart-sales)", F: "var(--chart-sales-2)" };
const GENDER_LABEL: Record<string, string> = { M: "Male", F: "Female" };

export function CustomersTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["customers", filters.region, filters.branch, filters.year, filters.month, filters.channel],
    queryFn: () => getCustomers({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const segDrill = useHierDrill<{ name: string; customers: number; avgSpend: number | null }>("segmentTier", filters);
  const lostDrill = useHierDrill<{ name: string; lost: number | null; customers: number }>("regionLost", filters);
  const loyDrill = useTimeDrill({ spec: "loyaltyPct", filters, root: "month" });
  if (error) return <ErrorNote error={error} />;

  const k = data?.kpis;
  const champ = data?.segments.find((s) => s.segment === "Champions");
  const topTier = data?.tiers[0];
  const tierTotal = data?.tiers.reduce((s, x) => s + x.customers, 0) ?? 0;
  const topBand = [...(data?.ageBands ?? [])].sort(
    (a, b) =>
      (data?.genders ?? []).reduce((s, g) => s + Number(b[g] ?? 0), 0) - (data?.genders ?? []).reduce((s, g) => s + Number(a[g] ?? 0), 0),
  )[0];
  const worstRegion = data?.lostRegion[0];
  const worstBranches = data?.lostBranch.slice(0, 10) ?? [];
  const loyalty = data?.loyaltyMonth ?? [];
  const lastFull = [...loyalty].reverse().find((l) => l.month !== PARTIAL_MONTH);
  const partial = loyalty.find((l) => l.month === PARTIAL_MONTH);
  const segRows = (segDrill.drilled ? segDrill.rows : [...(data?.segments ?? [])].sort((a, b) => segmentRank(a.segment) - segmentRank(b.segment)).map((x) => ({ name: x.segment, customers: x.customers, avgSpend: x.avgSpend }))) ?? [];
  const lostRows = (lostDrill.drilled ? lostDrill.rows : data?.lostRegion) ?? [];
  const loyRows: Record<string, unknown>[] | undefined = loyDrill.drilled ? loyDrill.rows : loyalty;

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !k ? (
          <KpiSkeleton count={5} />
        ) : (
          <>
            <KpiCard label="Customers" value={k.customers} format="int" note="Loyalty members" />
            <KpiCard label="Avg Lifetime Spend" value={k.avgSpend} format="sar" note="Per customer" />
            <KpiCard label="Avg Visits" value={k.avgVisits} format="num" note="Per customer" />
            <KpiCard label="Lost Customer %" value={k.lost} format="pct" note="Current snapshot" />
            <KpiCard label="At-Risk %" value={k.atRisk} format="pct" note="Current snapshot" />
          </>
        )}
      </div>
      <p className="-mt-2 text-xs text-secondary-foreground">
        {t("Customer metrics are a current snapshot by home region / home branch; Year, Month and Channel filters apply only to the Loyalty Order % trend.")}
      </p>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-7"
          title={
            segDrill.drilled
              ? segRows[0]
                ? t("Most {segment} customers are {tier}", { segment: tv(segDrill.parent), tier: tv(segRows[0].name) })
                : t("{segment} by loyalty tier", { segment: tv(segDrill.parent) })
              : champ
                ? t("Champions spend {v} each — protect them", { v: sarFull(champ.avgSpend) })
                : "Customers by RFM segment"
          }
          subtitle={segDrill.drilled ? "Customers by loyalty tier · bar values: Avg Lifetime Spend" : "Customers by RFM segment (Champions → Lost) · bar values: Avg Lifetime Spend"}
          loading={isPending}
          empty={!data?.segments.length}
        >
          <HierDrillBar drill={segDrill} rootLabel="All segments" childLabel="loyalty tiers" />
          <DrillState loading={segDrill.loading} error={segDrill.error} empty={!segRows.length}>
          <ChartContainer config={{ customers: { label: t("Customers") } }} className={cn("aspect-auto h-[260px] w-full", clickable(!segDrill.drilled))}>
            <BarChart data={segRows} margin={{ top: 24 }} onClick={(st) => !segDrill.drilled && segDrill.open(rowAt(st, segRows)?.name)}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11 }} tickFormatter={tv} />
              <YAxis tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(l) => tv(String(l))}
                    formatter={(v, _n, item) => t("{n} customers · avg spend {v}", { n: int(Number(v)), v: sarFull(item.payload.avgSpend) })}
                    hideIndicator
                  />
                }
              />
              <Bar dataKey="customers" radius={[6, 6, 0, 0]} maxBarSize={72}>
                {segRows.map((x) => <Cell key={x.name} fill={segmentColor(segDrill.parent ?? x.name)} />)}
                <LabelList dataKey="avgSpend" position="top" className="fill-foreground text-[11px] font-medium" formatter={(v) => sarFull(Number(v))} />
              </Bar>
            </BarChart>
          </ChartContainer>
          </DrillState>
        </ChartCard>

        <ChartCard
          className="lg:col-span-5"
          title={topTier ? t("{tier} is the largest tier ({pct})", { tier: tv(topTier.tier), pct: pct(tierTotal ? topTier.customers / tierTotal : null, 0) }) : "Customers by loyalty tier"}
          subtitle="Customers by loyalty tier"
          loading={isPending}
          empty={!data?.tiers.length}
        >
          <ShareBar
            totalLabel="Total customers"
            format={(v) => int(v)}
            items={(data?.tiers ?? []).map((x) => ({ label: x.tier, value: x.customers ?? 0, color: TIER_COLOR[x.tier] ?? C.context }))}
          />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <ChartCard
          title={topBand ? t("{band} is the core age band", { band: String(topBand.band) }) : "Customers by age band and gender"}
          subtitle="Customers by age band × gender"
          loading={isPending}
          empty={!data?.ageBands.length}
        >
          <Legend items={(data?.genders ?? []).map((g) => ({ label: GENDER_LABEL[g] ?? g, color: GENDER_COLOR[g] ?? C.context }))} />
          <ChartContainer config={{}} className="mt-2 aspect-auto h-[250px] w-full">
            <BarChart data={data?.ageBands} margin={{ top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="band" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={(v) => compact(Number(v))} tickLine={false} axisLine={false} width={yw(40)} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${t(GENDER_LABEL[String(n)] ?? String(n))}: ${int(Number(v))}`} />} />
              {data?.genders.map((g) => (
                <Bar key={g} dataKey={g} fill={GENDER_COLOR[g] ?? C.context} radius={[6, 6, 0, 0]} />
              ))}
            </BarChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={
            lostDrill.drilled
              ? lostRows[0]
                ? t("{branch} loses the most in {region}", { branch: tv(lostRows[0].name), region: tv(lostDrill.parent) })
                : t("{region} lost % by branch", { region: tv(lostDrill.parent) })
              : worstRegion
                ? t("{region} loses the most customers", { region: tv(worstRegion.name) })
                : "Lost % by home region"
          }
          subtitle={lostDrill.drilled ? "Lost Customer % by home branch, worst first" : "Lost Customer % by home region, worst first"}
          loading={isPending}
          empty={!data?.lostRegion.length}
        >
          <HierDrillBar drill={lostDrill} rootLabel="All regions" childLabel="branches" />
          <DrillState loading={lostDrill.loading} error={lostDrill.error} empty={!lostRows.length}>
          <BarList
            narrow
            highlightTop
            color={C.bad}
            valueHeader="Lost %"
            secondHeader="Customers"
            onRowClick={lostDrill.drilled ? undefined : lostDrill.open}
            rows={lostRows.map((r) => ({
              key: r.name,
              label: tv(r.name),
              prefix: <RegionDot region={lostDrill.parent ?? r.name} />,
              value: r.lost ?? 0,
              valueText: pct(r.lost),
              second: short(r.customers),
            }))}
          />
          </DrillState>
        </ChartCard>

        <ChartCard
          title={worstBranches[0] ? t("{branch} has the highest churn", { branch: tv(worstBranches[0].name) }) : "Lost % by home branch"}
          subtitle="Lost Customer % by home branch · 10 worst"
          loading={isPending}
          empty={!worstBranches.length}
        >
          <BarList
            narrow
            highlightTop
            color={C.bad}
            valueHeader="Lost %"
            rows={worstBranches.map((r) => ({ key: r.name, label: tv(r.name), value: r.lost ?? 0, valueText: pct(r.lost) }))}
          />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-5"
          title={drillTitle(loyDrill, "Loyalty Order %", lastFull ? t("Loyalty orders reach {pct} of orders", { pct: pct(lastFull.loyalty, 0) }) : "Loyalty Order % by month")}
          subtitle={loyDrill.drilled ? "Loyalty Order % by day · Nov 2026 (partial) shown as a hollow dot" : "Loyalty Order % by month · Nov 2026 (partial) shown as a hollow dot"}
          loading={isPending}
          empty={!loyalty.length}
        >
          <TimeDrillBar drill={loyDrill} />
          <DrillState loading={loyDrill.loading} error={loyDrill.error} empty={!loyRows?.length}>
          <ChartContainer
            config={{ loyalty: { label: t("Loyalty Order %"), color: C.sales } }}
            className={cn("aspect-auto h-[250px] w-full", clickable(loyDrill.canDrill))}
          >
            <LineChart
              data={loyRows}
              margin={{ top: 8, right: 12 }}
              onClick={(st) => {
                const r = rowAt(st, loyRows) as { month?: string; period?: string } | undefined;
                loyDrill.drill(r?.period ?? r?.month);
              }}
            >
              <CartesianGrid vertical={false} />
              <XAxis dataKey={loyDrill.drilled ? "period" : "month"} tickLine={false} axisLine={false} tickFormatter={periodTick} tick={{ fontSize: 10 }} minTickGap={12} />
              <YAxis tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={["auto", "auto"]} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v) => pct(Number(v))} hideIndicator />} />
              <Line type="monotone" dataKey="loyalty" stroke="var(--color-loyalty)" strokeWidth={2.5} dot={loyDrill.drilled ? partialDot(C.sales, 3, { rows: loyRows, key: "loyalty", format: (v) => pct(v) }) : endDot(C.sales, { rows: loyRows, key: "loyalty", format: (v) => pct(v) })} />
              {partial && !loyDrill.drilled ? (
                <ReferenceDot x={partial.month} y={partial.loyalty ?? 0} r={5} fill="var(--card)" stroke={C.sales} strokeWidth={2} />
              ) : null}
            </LineChart>
          </ChartContainer>
          </DrillState>
        </ChartCard>

        <ChartCard
          className="lg:col-span-7"
          title={t("{n} opted-in At-Risk customers to win back", { n: int(data?.winbackCount) })}
          subtitle={t("At Risk, marketing opt-in = Yes · worth {v} lifetime · top 25 by lifetime spend", { v: sar(data?.winbackValue) })}
          loading={isPending}
          empty={!data?.winback.length}
        >
          <DataTable maxHeight={300}>
            <Thead>
              <Th first>{t("Customer")}</Th>
              <Th>{t("Tier")}</Th>
              <Th>{t("Home branch")}</Th>
              <Th>{t("Last order")}</Th>
              <Th align="end">{t("Days since")}</Th>
              <Th align="end">{t("Visits")}</Th>
              <Th align="end">{t("Lifetime spend (SAR)")}</Th>
            </Thead>
            <Tbody>
              {data?.winback.map((w) => (
                <Tr key={w.id}>
                  <Td first>
                    <NameCell name={String(w.id)} max={140} />
                  </Td>
                  <Td>
                    <TextCell text={tv(w.tier)} max={110} />
                  </Td>
                  <Td>
                    <TextCell text={tv(w.branch)} max={170} />
                  </Td>
                  <Td className="text-secondary-foreground">{/^\d{4}-\d{2}-\d{2}/.test(String(w.lastOrder)) ? periodName(String(w.lastOrder).slice(0, 10)) : w.lastOrder}</Td>
                  <Td align="end">{int(w.recency)}</Td>
                  <Td align="end">{int(w.visits)}</Td>
                  <Td align="end" className="font-medium">{money(w.spend)}</Td>
                </Tr>
              ))}
            </Tbody>
          </DataTable>
        </ChartCard>
      </div>
    </div>
  );
}
