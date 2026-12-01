import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { NativeSelect, NativeSelectOption } from "@incorta/ui/components/native-select";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CartesianGrid,
  Cell,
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

import type { Filters } from "../../lib/api/dashboard.functions";
import { getCampaigns } from "../../lib/api/planning.functions";
import { dateText, isZero, money, monthName, num, sar, sarTick, signedPct } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { endDot } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, KpiCard, Pill, KPI_GRID, KpiSkeleton, Legend, Takeaways, yw } from "./ui";

const shortDate = (d: string) => {
  const [, m, day] = d.split("-");
  return `${Number(day)} ${monthName(Number(m))}`;
};

export function CampaignsTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["campaigns", filters],
    queryFn: () => getCampaigns({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const [picked, setPicked] = useState<string>();
  const { lang } = useLang();
  if (error) return <ErrorNote error={error} />;

  const campaigns = data?.campaigns ?? [];
  const ranked = campaigns
    .map((c) => ({ name: c.name, value: c.adjLift ?? c.lift }))
    .filter((c): c is { name: string; value: number } => c.value != null)
    .sort((a, b) => b.value - a.value);
  const points = campaigns.filter((c) => c.incremental != null && c.discount > 0).map((c) => ({ name: c.name, x: c.discount, y: c.incremental as number }));
  const maxX = Math.max(1, ...points.map((p) => p.x));
  const paidBack = points.filter((p) => p.y >= p.x).length;
  const sel = campaigns.find((c) => c.name === picked) ?? campaigns[0];

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={5} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} />)}
      </div>
      <p className="-mt-2 text-xs text-secondary-foreground">
        {t(
          "Lift compares daily sales during each campaign with the 28 days before, adjusted for the same period's pattern last year. Year/Month filters pick campaigns by start date. Ramadan moves ~11 days a year, so its seasonal adjustment is approximate.",
        )}
      </p>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title={ranked[0] ? t("{name} lifted daily sales the most", { name: tv(ranked[0].name) }) : "Sales lift by campaign"}
          subtitle="Seasonality-adjusted change in daily sales during the campaign"
          loading={isPending}
          empty={!ranked.length}
        >
          <BarList
            diverging
            valueHeader="Lift"
            rows={ranked.map((c) => ({
              key: c.name,
              label: tv(c.name),
              value: c.value,
              valueText: signedPct(c.value),
              valueTone: c.value >= 0 ? "good" : "bad",
              color: c.value >= 0 ? C.good : C.bad,
            }))}
          />
        </ChartCard>

        <ChartCard
          title={points.length ? t("{a} of {b} campaigns earned back more than they gave away", { a: paidBack, b: points.length }) : "Discount vs extra sales"}
          subtitle="Each dot = a campaign · above the dashed line = extra sales exceeded discount"
          loading={isPending}
          empty={!points.length}
        >
          <Legend
            items={[
              { label: t("Paid back"), color: C.good },
              { label: t("Did not pay back"), color: C.bad },
              { label: t("Break-even"), color: C.context, dashed: true },
            ]}
          />
          <ChartContainer config={{ y: { label: t("Extra sales") } }} className="mt-2 aspect-auto h-[300px] w-full">
            <ScatterChart margin={{ left: 4, right: 16, top: 8, bottom: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis type="number" dataKey="x" name={t("Discount")} tickFormatter={sarTick} tickLine={false} axisLine={false} domain={[0, "auto"]} />
              <YAxis type="number" dataKey="y" name={t("Extra sales")} tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(48)} />
              <ZAxis range={[70, 70]} />
              <ReferenceLine
                segment={[
                  { x: 0, y: 0 },
                  { x: maxX, y: maxX },
                ]}
                stroke={C.context}
                strokeDasharray="5 4"
              />
              <ReferenceLine y={0} stroke="var(--border)" />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    hideIndicator
                    labelFormatter={(_l, p) => tv(p?.[0]?.payload?.name ?? "")}
                    formatter={(v, n) => `${n === "x" || n === t("Discount") ? t("Discount") : t("Extra sales")}: ${sar(Number(v))}`}
                  />
                }
              />
              <Scatter data={points}>
                {points.map((p) => (
                  <Cell key={p.name} fill={p.y >= p.x ? C.good : C.bad} />
                ))}
              </Scatter>
            </ScatterChart>
          </ChartContainer>
        </ChartCard>
      </div>

      <ChartCard
        title={sel ? t("{name}: {pct} vs expected", { name: tv(sel.name), pct: signedPct(sel.adjLift ?? sel.lift) }) : "Campaign day by day"}
        subtitle="Daily sales 3 weeks before to 2 weeks after · shaded = campaign days · grey = same weekdays last year"
        loading={isPending}
        empty={!sel}
        action={
          campaigns.length ? (
            <NativeSelect size="sm" value={sel?.name ?? ""} onChange={(e) => setPicked(e.target.value)} className="w-[220px] max-w-[calc(100vw-4rem)] bg-card" aria-label={t("Campaign")}>
              {campaigns.map((c) => (
                <NativeSelectOption key={c.name} value={c.name}>
                  {tv(c.name)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : null
        }
      >
        <Legend
          items={[
            { label: t("This year"), color: C.sales },
            { label: t("Last year"), color: "var(--year-2025)" },
          ]}
        />
        <ChartContainer config={{ sales: { label: t("Sales"), color: C.sales }, ly: { label: t("Last year"), color: "var(--year-2025)" } }} className="mt-2 aspect-auto h-[280px] w-full">
          <LineChart data={sel?.series} margin={{ left: 4, right: 12, top: 8 }}>
            <CartesianGrid vertical={false} />
            {sel ? <ReferenceArea x1={sel.start} x2={sel.end} fill={C.sales} fillOpacity={0.08} /> : null}
            <XAxis dataKey="date" tickLine={false} axisLine={false} tickFormatter={(v) => shortDate(String(v))} minTickGap={24} />
            <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(48)} />
            <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => dateText(String(l))} formatter={(v, n) => `${t(n === "sales" ? "Sales" : "Last year")}: ${sar(Number(v))}`} />} />
            <Line type="monotone" dataKey="ly" stroke="var(--color-ly)" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="sales" stroke="var(--color-sales)" strokeWidth={3} dot={endDot(C.sales, { rows: sel?.series, key: "sales", format: sar })} />
          </LineChart>
        </ChartContainer>
      </ChartCard>

      <ChartCard title="Campaign ledger: most recent first" subtitle="Return = extra sales per SAR of discount (above 1.0 pays back)" loading={isPending} empty={!campaigns.length}>
        <DataTable>
          <Thead>
            <Th first>{t("Campaign")}</Th>
            <Th>{t("Dates")}</Th>
            <Th align="end">{t("Promo revenue (SAR)")}</Th>
            <Th align="end">{t("Discount (SAR)")}</Th>
            <Th align="end">{t("Raw lift")}</Th>
            <Th align="center">{t("Adj. lift")}</Th>
            <Th align="end">{t("Extra sales (SAR)")}</Th>
            <Th align="center">{t("Return")}</Th>
          </Thead>
          <Tbody>
            {campaigns.map((c) => (
              <Tr key={c.name} onClick={() => setPicked(c.name)} selected={c.name === sel?.name} label={tv(c.name)}>
                <Td first>
                  <NameCell name={tv(c.name)} max={200} />
                </Td>
                <Td className="text-secondary-foreground">
                  <bdi>
                    {dateText(c.start)} – {dateText(c.end)}
                  </bdi>{" "}
                  ({t("{n}d", { n: c.days })})
                </Td>
                <Td align="end">{money(c.revenue)}</Td>
                <Td align="end">{money(c.discount)}</Td>
                <Td align="end">{signedPct(c.lift)}</Td>
                <Td align="center">
                  <span className="inline-flex items-center gap-0.5">
                    <Pill tone={c.adjLift == null || isZero(c.adjLift) ? "neutral" : c.adjLift > 0 ? "good" : "bad"}>{signedPct(c.adjLift)}</Pill>
                    <span className="inline-block w-1.5 text-secondary-foreground">{!c.seasonal ? "*" : ""}</span>
                  </span>
                </Td>
                <Td align="end">{money(c.incremental)}</Td>
                <Td align="center">
                  {c.returnPerSar != null ? (
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
                        c.returnPerSar >= 1 ? "bg-[#E4F4EC] text-good-text" : "bg-[#FBE7E2] text-bad-text",
                      )}
                    >
                      <bdi>{num(c.returnPerSar, 1)}×</bdi>
                    </span>
                  ) : (
                    <span className="text-secondary-foreground">—</span>
                  )}
                </Td>
              </Tr>
            ))}
          </Tbody>
        </DataTable>
        <p className="mt-2 text-xs text-secondary-foreground">{t("* No prior-year data for this window, so the lift is not seasonality-adjusted.")}</p>
      </ChartCard>
    </div>
  );
}
