import { Button } from "@incorta/ui/components/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { Input } from "@incorta/ui/components/input";
import { toast } from "@incorta/ui/components/sonner";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getForecast, setTargets } from "../../lib/api/planning.functions";
import { isZero, money, monthText, pct, sar, sarTick, signedPct } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { clickable, drillTitle, DrillState, partialDot, periodName, periodTick, rowAt, TimeDrillBar, useTimeDrill } from "./drill";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, KpiCard, KPI_GRID, KpiSkeleton, Legend, RegionDot, Takeaways, yw } from "./ui";

export function ForecastTab({ filters }: { filters: Filters }) {
  const qc = useQueryClient();
  const { lang } = useLang();
  const { data, isPending, error } = useQuery({
    queryKey: ["forecast", filters],
    queryFn: () => getForecast({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [uplift, setUplift] = useState("5");
  const save = useMutation({
    mutationFn: (items: { branch: string; target: number | null }[]) => setTargets({ data: { items } }),
    onSuccess: (r) => {
      setEdits({});
      toast.success(t(r.saved === 1 ? "Saved 1 target" : "Saved {n} targets", { n: r.saved }));
      void qc.invalidateQueries({ queryKey: ["forecast"] });
    },
    onError: () => toast.error(t("Could not save targets")),
  });
  const fd = useTimeDrill({ spec: "branchSales", filters: { region: filters.region, branch: filters.branch }, root: "month", ly: "ly" });
  if (error) return <ErrorNote error={error} />;

  const branches = data?.branches ?? [];
  const growth = [...branches].filter((b) => b.vsLy != null).sort((a, b) => (b.vsLy ?? 0) - (a.vsLy ?? 0));
  const declining = growth.filter((b) => (b.vsLy ?? 0) < 0).length;
  const dirty = Object.keys(edits).length;
  const series = (n: unknown) => t(n === "ly" ? "2025" : n === "actual" ? "2026 actual" : "2026 forecast");

  const display = (b: (typeof branches)[number]) => edits[b.branch] ?? (b.target != null ? String(Math.round(b.target)) : "");
  const applyUplift = () => {
    const x = Number(uplift);
    if (!Number.isFinite(x)) return;
    const next: Record<string, string> = {};
    for (const b of branches) if (b.lyFull) next[b.branch] = String(Math.round(b.lyFull * (1 + x / 100)));
    setEdits(next);
  };
  const submit = () => {
    const items = Object.entries(edits).map(([branch, raw]) => {
      const n = Number(raw.replace(/[, ]/g, ""));
      return { branch, target: raw.trim() && Number.isFinite(n) && n > 0 ? n : null };
    });
    if (items.length) save.mutate(items);
  };

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={5} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} compareLabel="2025" />)}
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-7"
          title={drillTitle(fd, "Branch Sales", "Year-end forecast closes the gap to last year's December peak")}
          subtitle={
            fd.drilled
              ? "Daily Branch Sales 2026 vs the same day in 2025 · forecast is monthly only"
              : "Monthly sales · Nov 2026 = 28 actual days + forecast · forecast = 2025 late-year pattern × last-12-week growth"
          }
          loading={isPending}
        >
          <TimeDrillBar drill={fd} hint="Click a month to see its days." />
          <Legend
            items={[
              { label: "2025", color: "var(--year-2025)" },
              { label: t("2026 actual"), color: "var(--year-2026)" },
              ...(fd.drilled ? [] : [{ label: t("2026 forecast"), color: C.sales, dashed: true }]),
            ]}
          />
          <ChartContainer
            config={{ ly: { label: "2025", color: "var(--year-2025)" }, actual: { label: t("2026 actual"), color: C.sales }, forecast: { label: t("2026 forecast"), color: C.sales } }}
            className={cn("mt-2 aspect-auto h-[280px] w-full", clickable(fd.canDrill))}
          >
            {fd.drilled ? (
              <DrillState loading={fd.loading} error={fd.error} empty={!fd.rows?.length}>
                <LineChart data={fd.rows} margin={{ left: 4, right: 12, top: 8 }}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="period" tickLine={false} axisLine={false} tickFormatter={periodTick} minTickGap={6} />
                  <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
                  <ChartTooltip
                    content={<ChartTooltipContent labelFormatter={(l) => periodName(String(l))} formatter={(v, n) => `${series(n)}: ${sar(Number(v))}`} />}
                  />
                  <Line type="monotone" dataKey="ly" stroke="var(--color-ly)" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="actual" stroke="var(--color-actual)" strokeWidth={3} dot={partialDot(C.sales, 2.5, { rows: fd.rows, key: "actual", format: sar })} />
                </LineChart>
              </DrillState>
            ) : (
            <LineChart
              data={data?.trend}
              margin={{ left: 4, right: 12, top: 8 }}
              onClick={(st) => {
                const i = data?.trend.indexOf(rowAt(st, data?.trend)!);
                if (i != null && i >= 0) fd.toMonth(`2026-${String(i + 1).padStart(2, "0")}`);
              }}
            >
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickFormatter={monthText} />
              <YAxis tickFormatter={sarTick} tickLine={false} axisLine={false} width={yw(44)} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(l) => monthText(String(l))} formatter={(v, n) => `${series(n)}: ${sar(Number(v))}`} />} />
              <Line type="monotone" dataKey="ly" stroke="var(--color-ly)" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="actual" stroke="var(--color-actual)" strokeWidth={3} dot={partialDot(C.sales, 2.5, { rows: data?.trend, key: "actual", format: sar })} />
              <Line type="monotone" dataKey="forecast" stroke="var(--color-forecast)" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 3, fill: "var(--card)" }} />
            </LineChart>
            )}
          </ChartContainer>
        </ChartCard>

        <ChartCard
          className="xl:col-span-5"
          title={growth.length ? t("{a} of {b} branches will finish above 2025", { a: growth.length - declining, b: growth.length }) : "Forecast vs 2025 by branch"}
          subtitle="2026 full-year forecast vs 2025 full year"
          loading={isPending}
          empty={!growth.length}
        >
          <BarList
            diverging
            narrow
            valueHeader="vs 2025"
            rows={growth.map((b) => ({
              key: b.branch,
              label: tv(b.branch),
              value: b.vsLy ?? 0,
              valueText: signedPct(b.vsLy),
              valueTone: (b.vsLy ?? 0) >= 0 ? "good" : "bad",
              color: (b.vsLy ?? 0) >= 0 ? C.good : C.bad,
            }))}
          />
        </ChartCard>
      </div>

      <ChartCard
        title="Branch targets: furthest behind first"
        subtitle="Enter each branch's 2026 sales target (SAR) — targets are saved in this app and shared with everyone who can see the branch"
        loading={isPending}
        empty={!branches.length}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-secondary-foreground">{t("Fill all: 2025 +")}</span>
            <Input value={uplift} onChange={(e) => setUplift(e.target.value)} inputMode="decimal" className="h-8 w-16 text-base sm:text-sm" aria-label={t("Uplift percent")} />
            <span className="text-xs text-secondary-foreground">{lang === "ar" ? "٪" : "%"}</span>
            <Button variant="outline" size="sm" onClick={applyUplift}>
              {t("Apply")}
            </Button>
            <Button size="sm" onClick={submit} disabled={!dirty || save.isPending}>
              {save.isPending ? t("Saving…") : dirty ? t("Save {n}", { n: dirty }) : t("Saved")}
            </Button>
          </div>
        }
      >
        <DataTable maxHeight={560}>
          <Thead>
            <Th first>{t("Branch")}</Th>
            <Th align="end">{t("YTD (SAR)")}</Th>
            <Th align="end">{t("Forecast (SAR)")}</Th>
            <Th align="end">{t("vs 2025")}</Th>
            <Th align="end">{t("Target (SAR)")}</Th>
            <Th align="center">{t("Attain.")}</Th>
            <Th align="end">{t("Need / day (SAR)")}</Th>
            <Th align="end">{t("Now / day (SAR)")}</Th>
          </Thead>
          <Tbody>
            {branches.map((b) => (
              <Tr key={b.branch}>
                <Td first>
                  <NameCell
                    name={tv(b.branch)}
                    max={200}
                    marker={<RegionDot region={b.region} />}
                    sub={b.method === "run-rate" ? t("run-rate forecast (no full prior year)") : undefined}
                  />
                </Td>
                <Td align="end">{money(b.ytd)}</Td>
                <Td align="end">{money(b.forecast)}</Td>
                <Td align="end" className={b.vsLy == null || isZero(b.vsLy) ? "text-secondary-foreground" : b.vsLy < 0 ? "text-bad-text" : "text-good-text"}>
                  {signedPct(b.vsLy)}
                </Td>
                <Td align="end">
                  <Input
                    value={display(b)}
                    onChange={(e) => setEdits((s) => ({ ...s, [b.branch]: e.target.value }))}
                    inputMode="numeric"
                    placeholder="—"
                    aria-label={t("Target for {branch}", { branch: tv(b.branch) })}
                    className={cn("ms-auto h-8 w-28 text-end text-base tabular-nums sm:text-sm", edits[b.branch] != null && "border-primary")}
                  />
                </Td>
                <Td align="center">
                  {b.attainment != null ? (
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
                        b.attainment >= 1 ? "bg-[#E4F4EC] text-good-text" : b.attainment >= 0.95 ? "bg-warning text-warning-foreground" : "bg-[#FBE7E2] text-bad-text",
                      )}
                    >
                      {pct(b.attainment, 0)}
                    </span>
                  ) : (
                    <span className="text-secondary-foreground">—</span>
                  )}
                </Td>
                <Td align="end">{b.needPerDay != null ? money(b.needPerDay) : "—"}</Td>
                <Td align="end">{money(b.runRate)}</Td>
              </Tr>
            ))}
          </Tbody>
        </DataTable>
        <p className="mt-2 text-xs text-secondary-foreground">
          {t("Need / day = sales required per day over the last {n} days of 2026 to hit target; Now / day = average of the last 28 days.", { n: data?.remainingDays ?? 33 })}
        </p>
      </ChartCard>
    </div>
  );
}
