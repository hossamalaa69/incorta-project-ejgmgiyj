import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ReferenceDot, XAxis, YAxis } from "recharts";

import { getOperations, type Filters } from "../../lib/api/dashboard.functions";
import { compact, int, monthLabel, monthShort, pct, PARTIAL_MONTH, periodText, sar, short } from "../../lib/format";
import { t, tc, tv } from "../../lib/i18n";
import { DrillState, endDot, HierDrillBar, useHierDrill } from "./drill";
import { BarList } from "./bar-list";
import { C, ChartCard, ErrorNote, KpiCard, KPI_GRID, KpiSkeleton, Legend, SERIES, ShareBar, Takeaways, yw } from "./ui";

const SHIFT_COLOR: Record<string, string> = {
  Morning: "var(--chart-sales-2)",
  Evening: "var(--chart-sales)",
  Night: "#6E6157",
};
const PAY_COLOR: Record<string, string> = {
  Mada: "var(--chart-sales)",
  "Apple Pay": "var(--chart-sales-2)",
  "Credit Card": "var(--region-western)",
  Cash: "var(--chart-context)",
  "Loyalty Points": "var(--region-northern)",
};

export function OperationsTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["operations", filters],
    queryFn: () => getOperations({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const supDrill = useHierDrill<{ name: string; onTime: number | null; late: number }>("supplierOnTime", filters);
  if (error) return <ErrorNote error={error} />;
  const supRows = (supDrill.drilled ? supDrill.rows : data?.suppliers.map((x) => ({ name: x.supplier, onTime: x.onTime, late: x.late }))) ?? [];

  const topWaste = data?.topWaste[0];
  const topReason = data?.reasons[0];
  const reasonTotal = data?.reasons.reduce((s, r) => s + r.cost, 0) ?? 0;
  const worstSupplier = data?.suppliers[0];
  const monthly = data?.monthly ?? [];
  const partial = monthly.find((m) => m.month === PARTIAL_MONTH);
  const full = monthly.filter((m) => m.month !== PARTIAL_MONTH);
  const firstW = full[0];
  const lastW = full[full.length - 1];
  const topHours = data?.hours[0];
  const topPay = data?.payments[0];
  // Donut keeps at most 5 slices; any extra methods fold into "Other".
  const pays = data?.payments ?? [];
  const pie =
    pays.length > 5
      ? [
          ...pays.slice(0, 4),
          pays.slice(4).reduce((o, p) => ({ method: "Other", value: o.value + p.value, share: o.share + p.share }), { method: "Other", value: 0, share: 0 }),
        ]
      : pays;

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? (
          <KpiSkeleton count={6} />
        ) : (
          data.kpis.map(({ key, ...k }) => <KpiCard key={key} {...k} compareLabel="LY" />)
        )}
      </div>
      <p className="-mt-2 text-xs text-secondary-foreground">
        {t("KPIs: {period} vs the same period a year earlier. Waste Rate % covers stocked items only.", { period: periodText(data?.period ?? "2026 YTD") })}
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={topWaste ? t("{branch} wastes {pct} of stock", { branch: tv(topWaste.branch), pct: pct(topWaste.rate) }) : "Highest waste branches"}
          subtitle="Top 10 branches by Waste Rate % · bar values: waste rate, then waste cost"
          loading={isPending}
          empty={!data?.topWaste.length}
        >
          <BarList
            highlightTop
            color={C.bad}
            valueHeader="Waste Rate %"
            secondHeader="Waste cost (SAR)"
            rows={(data?.topWaste ?? []).map((r) => ({
              key: r.branch,
              label: tv(r.branch),
              value: r.rate ?? 0,
              valueText: pct(r.rate),
              second: short(r.cost),
            }))}
          />
        </ChartCard>

        <ChartCard
          title={topReason ? t("“{reason}” drives {pct} of waste cost", { reason: tv(topReason.reason), pct: pct(reasonTotal ? topReason.cost / reasonTotal : null, 0) }) : "Waste cost by reason"}
          subtitle="Total Waste Cost by reason (waste events)"
          loading={isPending}
          empty={!data?.reasons.length}
        >
          <BarList
            highlightTop
            color={C.bad}
            valueHeader="Waste cost (SAR)"
            secondHeader="Share"
            rows={(data?.reasons ?? []).map((r) => ({
              key: r.reason,
              label: tv(r.reason),
              value: r.cost,
              valueText: short(r.cost),
              second: pct(reasonTotal ? r.cost / reasonTotal : null, 0),
            }))}
          />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title={
            firstW && lastW
              ? t((lastW.waste ?? 0) <= (firstW.waste ?? 0) ? "Waste rate eased to {w} as sell-through hit {s}" : "Waste rate rose to {w} as sell-through hit {s}", {
                  w: pct(lastW.waste),
                  s: pct(lastW.sellThrough),
                })
              : "Waste rate vs sell-through"
          }
          subtitle="Waste Rate % (left axis, 0–40%) and Sell-through % (right axis, 0–100%) by month · Nov 2026 (partial) as hollow dots"
          loading={isPending}
          empty={!monthly.length}
        >
          <Legend
            items={[
              { label: t("Waste Rate % (left axis)"), color: C.bad },
              { label: t("Sell-through % (right axis)"), color: C.good },
            ]}
          />
          <ChartContainer
            config={{ waste: { label: t("Waste Rate %"), color: C.bad }, sellThrough: { label: t("Sell-through %"), color: C.good } }}
            className="mt-2 aspect-auto h-[260px] w-full cursor-default"
          >
            <LineChart data={monthly} margin={{ top: 16, right: 8, left: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickFormatter={monthShort} tick={{ fontSize: 10 }} minTickGap={12} />
              <YAxis yAxisId="l" tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={[0, 0.4]} ticks={[0, 0.1, 0.2, 0.3, 0.4]} allowDataOverflow={false} tick={{ fill: C.bad }} />
              <YAxis yAxisId="r" orientation="right" tickFormatter={(v) => pct(Number(v), 0)} tickLine={false} axisLine={false} width={yw(40)} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tick={{ fill: C.good }} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => monthLabel(String(l))} formatter={(v, n) => `${t(n === "waste" ? "Waste Rate %" : "Sell-through %")}: ${pct(Number(v))}`} />} />
              <Line yAxisId="r" type="monotone" dataKey="sellThrough" stroke="var(--color-sellThrough)" strokeWidth={2.5} dot={endDot(C.good, { rows: monthly, key: "sellThrough", format: (v) => pct(v) })} />
              <Line yAxisId="l" type="monotone" dataKey="waste" stroke="var(--color-waste)" strokeWidth={2.5} dot={endDot(C.bad, { rows: monthly, key: "waste", format: (v) => pct(v) })} />
              {partial ? (
                <>
                  <ReferenceDot yAxisId="l" x={partial.month} y={partial.waste ?? 0} r={4} fill="var(--card)" stroke={C.bad} strokeWidth={2} />
                  <ReferenceDot yAxisId="r" x={partial.month} y={partial.sellThrough ?? 0} r={4} fill="var(--card)" stroke={C.good} strokeWidth={2} />
                </>
              ) : null}
            </LineChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={
            supDrill.drilled
              ? supRows[0]
                ? t("{product} is {supplier}'s least punctual product", { product: tv(supRows[0].name), supplier: tv(supDrill.parent) })
                : t("{supplier} on-time by product", { supplier: tv(supDrill.parent) })
              : worstSupplier
                ? t("{supplier} is late most often", { supplier: tv(worstSupplier.supplier) })
                : "On-time delivery by supplier"
          }
          subtitle={supDrill.drilled ? "On-time Delivery % by product, worst first · bar values: on-time %, then late deliveries" : "On-time Delivery % by supplier, worst first · bar values: on-time %, then late deliveries"}
          loading={isPending}
          empty={!data?.suppliers.length}
        >
          <HierDrillBar drill={supDrill} rootLabel="All suppliers" childLabel="products" />
          <DrillState loading={supDrill.loading} error={supDrill.error} empty={!supRows.length}>
          <BarList
            domain={1}
            valueHeader="On-time %"
            secondHeader="Late"
            onRowClick={supDrill.drilled ? undefined : supDrill.open}
            rows={supRows.map((r) => {
              const tone = (r.onTime ?? 1) < 0.9 ? "bad" : (r.onTime ?? 0) >= 0.95 ? "good" : undefined;
              return {
                key: r.name,
                label: tv(r.name),
                value: r.onTime ?? 0,
                valueText: pct(r.onTime),
                valueTone: tone,
                color: tone === "bad" ? C.bad : tone === "good" ? C.good : C.context,
                second: int(r.late),
                tip: [t("{n} late", { n: int(r.late) })],
              };
            })}
          />
          </DrillState>
          <Legend
            items={[
              { label: t("< {v} on time", { v: pct(0.9, 0) }), color: C.bad },
              { label: `${pct(0.9, 0)}–${pct(0.95, 0)}`, color: C.context },
              { label: `≥ ${pct(0.95, 0)}`, color: C.good },
            ]}
          />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-7"
          title={topHours ? t("{branch} logs the most labour hours", { branch: tv(String(topHours.branch)) }) : "Labour hours by branch and shift"}
          subtitle="Total Hours by branch, stacked by shift type"
          loading={isPending}
          empty={!data?.hours.length}
        >
          <Legend items={(data?.shiftTypes ?? []).map((s, i) => ({ label: tc("shift", s), color: SHIFT_COLOR[s] ?? SERIES[i] }))} />
          <div className="mt-3">
            <BarList
              valueHeader="Hours"
              rows={(data?.hours ?? []).map((r) => {
                const row = r as Record<string, unknown>;
                const parts = (data?.shiftTypes ?? []).map((s, i) => ({ s, value: Number(row[s] ?? 0), color: SHIFT_COLOR[s] ?? SERIES[i] }));
                const total = parts.reduce((a, x) => a + x.value, 0);
                return {
                  key: String(r.branch),
                  label: tv(String(r.branch)),
                  value: total,
                  valueText: compact(total),
                  segments: parts,
                  tip: parts.map((x) => `${tc("shift", x.s)}: ${t("{n} h", { n: int(x.value) })}`),
                };
              })}
            />
          </div>
        </ChartCard>

        <ChartCard
          className="lg:col-span-5"
          title={topPay ? t("{method} leads payments; cash is {pct}", { method: tv(topPay.method), pct: pct(data?.cashShare, 0) }) : "Payment mix"}
          subtitle="Payment value by method"
          loading={isPending}
          empty={!data?.payments.length}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-border bg-muted/50 p-3">
              <div className="text-[11px] font-medium tracking-wide text-secondary-foreground uppercase">{t("Cash share")}</div>
              <div className="text-xl font-semibold tabular-nums">{pct(data?.cashShare)}</div>
            </div>
            <div className="rounded-lg border border-border bg-muted/50 p-3">
              <div className="text-[11px] font-medium tracking-wide text-secondary-foreground uppercase">{t("Refund %")}</div>
              <div className="text-xl font-semibold tabular-nums">{pct(data?.refund, 2)}</div>
            </div>
          </div>
          <div className="mt-5">
            <ShareBar totalLabel="Payment value" format={sar} items={pie.map((p, i) => ({ label: p.method, value: p.value, color: PAY_COLOR[p.method] ?? SERIES[i] }))} />
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
