import { Badge } from "@incorta/ui/components/badge";
import { cn } from "@incorta/ui/lib/utils";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";

import { getActions, type Filters, type Rag } from "../../lib/api/dashboard.functions";
import { money, num, pct, periodText, sar, signedPct } from "../../lib/format";
import { t, tv } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";
import { BarList } from "./bar-list";
import { DataTable, NameCell, Tbody, Td, Th, Thead, Tr } from "./data-table";
import { C, ChartCard, ErrorNote, Legend, NewBadge, RegionDot, Takeaways } from "./ui";

const RAG_CLASS: Record<Rag, string> = {
  red: "bg-[#FBE7E2] text-bad-text",
  amber: "bg-warning text-warning-foreground",
  green: "bg-[#E4F4EC] text-good-text",
};

function RagCell({ flag, children }: { flag: Rag | null; children: React.ReactNode }) {
  return (
    <Td align="center">
      <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums", flag ? RAG_CLASS[flag] : "text-secondary-foreground")}>
        {children}
      </span>
    </Td>
  );
}

export function ActionsTab({ filters }: { filters: Filters }) {
  const { data, isPending, error } = useQuery({
    queryKey: ["actions", filters],
    queryFn: () => getActions({ data: filters }),
    placeholderData: keepPreviousData,
  });
  const { lang } = useLang();
  if (error) return <ErrorNote error={error} />;

  const alerts = data?.alerts[lang] ?? [];
  const momentum = data?.momentum ?? [];
  const falling = momentum.filter((m) => m.momentum < 0).length;
  const net = data?.network;

  return (
    <div className="space-y-6">
      <Takeaways items={data?.takeaways} loading={isPending} />

      <ChartCard
        title={data ? t("{n} issues flagged — these 5 matter most", { n: data.alertCount }) : "Priority alerts"}
        subtitle="Ranked by how far each metric sits beyond its threshold · with a suggested owner"
        loading={isPending}
        empty={!alerts.length}
      >
        <ol className="divide-y divide-border">
          {alerts.map((a, i) => (
            <li key={a.title} className="flex items-start gap-3 py-2.5">
              <span
                className={cn(
                  "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  i < 2 ? "bg-[#FBE7E2] text-bad-text" : "bg-warning text-warning-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">{a.title}</span>
                  <Badge variant="outline" className="text-[10px]">
                    {t(a.area)}
                  </Badge>
                </div>
                <p className="text-sm text-secondary-foreground">{a.detail}</p>
              </div>
              <span className="hidden shrink-0 text-xs text-secondary-foreground sm:block">{a.owner}</span>
            </li>
          ))}
        </ol>
      </ChartCard>

      <div className="grid gap-6 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-7"
          title="Branch scorecard: most red flags first"
          subtitle={t("{period} · thresholds vs network: SPLH ±15%, waste & lost ±3 pp, cover shifts ±25%, labour >45% / <30%", { period: periodText(data?.period ?? "2026 YTD") })}
          loading={isPending}
          empty={!data?.scorecard.length}
        >
          <DataTable maxHeight={520}>
            <Thead>
              <Th first>{t("Branch")}</Th>
              <Th align="end">{t("Sales (SAR)")}</Th>
              <Th align="center">{t("YoY")}</Th>
              <Th align="center">{t("Labour %")}</Th>
              <Th align="center">{t("SPLH (SAR)")}</Th>
              <Th align="center">{t("Waste %")}</Th>
              <Th align="center">{t("Lost %")}</Th>
              <Th align="center">{t("Cover %")}</Th>
              <Th align="center">{t("4-wk")}</Th>
            </Thead>
            <Tbody>
              {data?.scorecard.map((s) => (
                <Tr key={s.branch}>
                  <Td first>
                    <NameCell
                      name={tv(s.branch)}
                      max={180}
                      marker={<RegionDot region={s.region} />}
                      sub={
                        s.reds > 0 ? (
                          <span className="inline-flex items-center gap-1 text-bad-text">
                            <AlertTriangle className="size-3" aria-hidden />
                            {t("{n} red", { n: s.reds })}
                          </span>
                        ) : null
                      }
                    />
                  </Td>
                  <Td align="end">{money(s.sales)}</Td>
                  {s.isNew ? (
                    <Td align="center">
                      <NewBadge />
                    </Td>
                  ) : (
                    <RagCell flag={s.flags.yoy}>{signedPct(s.yoy)}</RagCell>
                  )}
                  <RagCell flag={s.flags.labour}>{pct(s.labour)}</RagCell>
                  <RagCell flag={s.flags.splh}>{num(s.splh, 0)}</RagCell>
                  <RagCell flag={s.flags.waste}>{pct(s.waste)}</RagCell>
                  <RagCell flag={s.flags.lost}>{pct(s.lost)}</RagCell>
                  <RagCell flag={s.flags.cover}>{pct(s.cover)}</RagCell>
                  <RagCell flag={s.flags.momentum}>{signedPct(s.momentum)}</RagCell>
                </Tr>
              ))}
            </Tbody>
          </DataTable>
          <p className="mt-2 text-xs text-secondary-foreground">
            {t("Network: SPLH {splh} · Waste {waste} · Lost {lost} · Cover shifts {cover}. Lost % is a current customer snapshot.", {
              splh: sar(net?.splh),
              waste: pct(net?.waste),
              lost: pct(net?.lost),
              cover: pct(net?.cover),
            })}
          </p>
        </ChartCard>

        <ChartCard
          className="xl:col-span-5"
          title={momentum.length ? t("{a} of {b} branches slowed in the last 4 weeks", { a: falling, b: momentum.length }) : "Recent momentum"}
          subtitle="Sales 1–28 Nov 2026 vs 4–31 Oct 2026 (equal 28-day windows)"
          loading={isPending}
          empty={!momentum.length}
        >
          <Legend
            items={[
              { label: t("Growing"), color: C.good },
              { label: t("Slowing"), color: C.bad },
            ]}
          />
          <div className="mt-3">
            <BarList
              diverging
              narrow
              valueHeader="4-week change"
              rows={momentum.map((m) => ({
                key: m.branch,
                label: tv(m.branch),
                value: m.momentum,
                valueText: signedPct(m.momentum),
                valueTone: m.momentum >= 0 ? "good" : "bad",
                color: m.momentum >= 0 ? C.good : C.bad,
              }))}
            />
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
