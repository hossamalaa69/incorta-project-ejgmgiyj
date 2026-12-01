import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@incorta/ui/components/chart";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getShiftPlanner } from "../../lib/api/planning.functions";
import { num } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { BarList } from "./bar-list";
import { DataTable, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, serviceHours, ErrorNote, Heatmap, KpiCard, KPI_GRID, KpiSkeleton, Legend, RegionDot, Takeaways, yw } from "./ui";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

type Slot = { day: string; hour: number; perStaff: number | null; ordersPerBranch: number; staffPerBranch: number; change: number | null };

function SlotTable({ rows, tone }: { rows: Slot[]; tone: "bad" | "context" }) {
  return (
    <DataTable>
      <Thead>
        <Th first>{t("Slot")}</Th>
        <Th align="end">{t("Orders / staff-hr")}</Th>
        <Th align="end">{t("Staff on floor")}</Th>
        <Th align="end">{t("Suggested (staff)")}</Th>
      </Thead>
      <Tbody>
        {rows.map((r) => (
          <Tr key={`${r.day}${r.hour}`}>
            <Td first className="font-medium">
              {tv(r.day)} <bdi className="tabular-nums">{hh(r.hour)}</bdi>
            </Td>
            <Td align="end" className={tone === "bad" ? "text-bad-text" : "text-secondary-foreground"}>
              {num(r.perStaff, 1)}
            </Td>
            <Td align="end">{num(r.staffPerBranch, 1)}</Td>
            <Td align="end">
              <bdi>{r.change != null ? `${r.change > 0 ? "+" : r.change < 0 ? "−" : ""}${num(Math.abs(r.change), 1)}` : "—"}</bdi>
            </Td>
          </Tr>
        ))}
      </Tbody>
    </DataTable>
  );
}

export function ShiftTab({ filters }: { filters: Filters }) {
  const { lang } = useLang();
  const { data, isPending, error } = useQuery({
    queryKey: ["shifts", filters],
    queryFn: () => getShiftPlanner({ data: filters }),
    placeholderData: keepPreviousData,
  });
  if (error) return <ErrorNote error={error} />;

  const hours = serviceHours(data?.hours ?? []);
  const cellMap = new Map((data?.cells ?? []).map((c) => [`${c.day}|${hh(c.hour)}`, c]));
  const byHour = data?.byHour ?? [];
  const branches = data?.branches ?? [];
  const best = branches[0];
  const worst = branches[branches.length - 1];

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <div className={KPI_GRID}>
        {isPending || !data ? <KpiSkeleton count={5} /> : data.kpis[lang].map(({ key, ...k }) => <KpiCard key={key} {...k} compareLabel="LY" />)}
      </div>

      <ChartCard
        title="Workload per staff-hour: darker cells are the most stretched"
        subtitle={t("Orders ÷ rostered staff-hours by weekday and hour · typical slot = {v} · shifts are approximated to whole hours", { v: num(data?.median, 1) })}
        loading={isPending}
        empty={!hours.length}
      >
        <Heatmap
          rows={DAYS}
          cols={hours.map(hh)}
          timeAxis
          colLabel={(c) => c.slice(0, 2)}
          value={(r, c) => cellMap.get(`${r}|${c}`)?.perStaff ?? null}
          format={(v) => num(v, 1)}
        />
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Staffing follows the shift pattern, not the order curve"
          subtitle="Average per branch for each hour of the day: orders vs staff on the floor"
          loading={isPending}
          empty={!byHour.length}
        >
          <Legend
            items={[
              { label: t("Orders per branch-hour"), color: C.sales },
              { label: t("Staff on floor"), color: C.context },
            ]}
          />
          <ChartContainer config={{ orders: { label: t("Orders"), color: C.sales }, staff: { label: t("Staff"), color: C.context } }} className="mt-2 aspect-auto h-[280px] w-full">
            <LineChart data={byHour} margin={{ left: 0, right: 0, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="hour" tickLine={false} axisLine={false} tickFormatter={(v) => String(v).slice(0, 2)} interval={1} />
              <YAxis yAxisId="o" tickLine={false} axisLine={false} width={yw(32)} />
              <YAxis yAxisId="s" orientation="right" tickLine={false} axisLine={false} width={yw(28)} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v, n) => `${t(n === "orders" ? "Orders" : "Staff")}: ${num(Number(v), 1)}`} />} />
              <Line type="monotone" yAxisId="o" dataKey="orders" stroke="var(--color-orders)" strokeWidth={2.5} dot={false} />
              <Line yAxisId="s" dataKey="staff" stroke="var(--color-staff)" strokeWidth={2} strokeDasharray="5 4" dot={false} type="stepAfter" />
            </LineChart>
          </ChartContainer>
        </ChartCard>

        <ChartCard
          title={best && worst ? t("{a} serves {x}× more orders per labour hour than {b}", { a: tv(best.branch), x: num(best.value / worst.value, 1), b: tv(worst.branch) }) : "Orders per labour hour by branch"}
          subtitle="Total orders ÷ total labour hours · dot colour = region"
          loading={isPending}
          empty={!branches.length}
        >
          <BarList
            narrow
            highlightTop
            valueHeader="Orders / labour hr"
            rows={branches.map((b) => ({
              key: b.branch,
              label: tv(b.branch),
              prefix: <RegionDot region={b.region} />,
              value: b.value,
              valueText: num(b.value, 2),
              tip: [tv(b.region)],
            }))}
          />
        </ChartCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard
          title="Add cover here: the 6 most stretched slots"
          subtitle="Suggested = staff per branch to add to reach the typical workload"
          loading={isPending}
          empty={!data?.under.length}
        >
          <SlotTable rows={data?.under ?? []} tone="bad" />
        </ChartCard>
        <ChartCard
          title="Trim here: the 6 quietest staffed slots"
          subtitle="Suggested = staff per branch that could move to busier hours"
          loading={isPending}
          empty={!data?.over.length}
        >
          <SlotTable rows={data?.over ?? []} tone="context" />
        </ChartCard>
      </div>
    </div>
  );
}
