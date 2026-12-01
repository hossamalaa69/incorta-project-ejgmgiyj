import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@incorta/ui/components/card";
import { Skeleton } from "@incorta/ui/components/skeleton";
import { cn } from "@incorta/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Lightbulb } from "lucide-react";
import { useId, useMemo, type ReactNode } from "react";

import { getFilterOptions } from "../../lib/api/dashboard.functions";
import { int, isZero, num, pct, sar, signedPct, signedPp } from "../../lib/format";
import { isRtl, t, tv, type Lang } from "../../lib/i18n";
import { useLang } from "../../lib/lang-context";

/* Chart colours (theme.css). Regions, years and segments keep one colour on every tab. */
export const C = {
  sales: "var(--chart-sales)",
  sales2: "var(--chart-sales-2)",
  good: "var(--chart-good)",
  bad: "var(--chart-bad)",
  context: "var(--chart-context)",
  track: "var(--track)",
};

/** Bar styling shared by every chart: 6px corners, light track behind horizontal bars. */
export const BAR_RADIUS = 6;
export const BAR_TRACK = { fill: "var(--track)", radius: BAR_RADIUS };
export const BAR_LABEL = "fill-foreground text-[11px] font-semibold";

const REGION_VARS: [string, string][] = [
  ["central", "var(--region-central)"],
  ["western", "var(--region-western)"],
  ["eastern", "var(--region-eastern)"],
  ["southern", "var(--region-southern)"],
  ["northern", "var(--region-northern)"],
];
export function regionColor(region: string | undefined) {
  const r = (region ?? "").toLowerCase();
  return REGION_VARS.find(([k]) => r.includes(k))?.[1] ?? C.context;
}

/** Year lines: 2026 YTD gold, 2025 warm grey, 2024 light (dashed). */
export const YEAR_STYLE: Record<string, { color: string; width: number; dash?: string }> = {
  "2026": { color: "var(--year-2026)", width: 3 },
  "2025": { color: "var(--year-2025)", width: 2 },
  "2024": { color: "var(--year-2024)", width: 2, dash: "5 4" },
};
export function yearStyle(year: string) {
  return YEAR_STYLE[year.slice(0, 4)] ?? { color: C.context, width: 2 };
}

/** Customer segments, good → bad. */
const SEGMENT_VARS: [string, string][] = [
  ["champion", "var(--seg-champions)"],
  ["loyal", "var(--seg-loyal)"],
  ["new", "var(--seg-new)"],
  ["regular", "var(--seg-regular)"],
  ["risk", "var(--seg-at-risk)"],
  ["lost", "var(--seg-lost)"],
];
export const SEGMENT_ORDER = ["Champions", "Loyal", "New", "Regular", "At Risk", "Lost"];
export function segmentColor(segment: string | undefined) {
  const s = (segment ?? "").toLowerCase();
  return SEGMENT_VARS.find(([k]) => s.includes(k))?.[1] ?? C.context;
}
export function segmentRank(segment: string) {
  const s = segment.toLowerCase();
  const i = SEGMENT_VARS.findIndex(([k]) => s.includes(k));
  return i < 0 ? 99 : i;
}

/** Categorical series (channels, categories, dayparts): gold, copper, then the region hues. */
export const SERIES = [
  "var(--chart-sales)",
  "var(--chart-sales-2)",
  "var(--region-western)",
  "var(--region-eastern)",
  "var(--region-northern)",
  "var(--region-southern)",
  "var(--chart-context)",
];

/** Value-axis width: Arabic units ("100 ألف", "1.5 مليون") need more room than "100K". */
export const yw = (n: number) => (isRtl() ? n + 22 : n);

/** Small uppercase label used on cards, filters and tables. */
export const LABEL = "text-[11px] font-semibold tracking-[0.08em] text-label uppercase";

/* -------------------------------------------------------------------------- */
/* Takeaways                                                                  */
/* -------------------------------------------------------------------------- */

const NUMBER_RE = String.raw`(?<![\w.])[⁦⁨]*[+\-−]?(?:SAR\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:[KMB]\b|%|٪|pp\b|×|x\b))?(?:\s?(?:مليون|ألف|مليار))?(?:\s?(?:ر\.س|⃁))?(?:\s?(?:نقطة مئوية|نقطة))?[⁩]*`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Bold-gold every number, quoted phrase and known name (branches, regions, channels, categories). */
function Highlighted({ text, names }: { text: string; names: string[] }) {
  const parts = useMemo(() => {
    const alts = [String.raw`"[^"]+"`, ...names.map(escapeRe), NUMBER_RE];
    const re = new RegExp(`(${alts.join("|")})`, "g");
    return text.split(re);
  }, [text, names]);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 && p ? (
          <strong key={i} className="font-semibold text-gold-text">
            {p}
          </strong>
        ) : (
          p
        ),
      )}
    </>
  );
}

export function Takeaways({ items: raw, loading }: { items?: string[] | Record<Lang, string[]>; loading?: boolean }) {
  const { lang } = useLang();
  const items = raw == null ? undefined : Array.isArray(raw) ? raw : raw[lang];
  // Same key as the filter bar, so this is served from cache.
  const { data: opts } = useQuery({ queryKey: ["filter-options"], queryFn: () => getFilterOptions(), staleTime: 30 * 60_000 });
  const names = useMemo(
    () =>
      [...(opts?.branches.map((b) => b.name) ?? []), ...(opts?.regions ?? []), ...(opts?.channels ?? []), ...(opts?.categories ?? [])]
        .map((n) => tv(n))
        .filter((n) => n.length > 2)
        .sort((a, b) => b.length - a.length),
    [opts, lang],
  );
  return (
    <section className="rounded-2xl border border-border border-s-4 border-s-gold bg-card p-5 shadow-card sm:p-6">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-full bg-[#F7EFE1] text-gold-text">
          <Lightbulb className="size-4" strokeWidth={1.5} aria-hidden />
        </span>
        <h2 className="text-sm font-semibold text-foreground">{t("Key takeaways")}</h2>
      </div>
      {loading || !items ? (
        <div className="space-y-2">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-10/12" />
          <Skeleton className="h-4 w-9/12" />
        </div>
      ) : (
        <ol className="grid gap-3 text-sm leading-relaxed text-foreground lg:grid-cols-3 lg:gap-6">
          {items.slice(0, 3).map((text, i) => (
            <li key={text} className="flex gap-3">
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-[11px] font-semibold text-label">
                {i + 1}
              </span>
              <span>
                <Highlighted text={text} names={names} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* KPI cards                                                                  */
/* -------------------------------------------------------------------------- */

export type KpiFormat = "sar" | "int" | "pct" | "num";
export function formatValue(v: number | null | undefined, f: KpiFormat) {
  if (f === "sar") return sar(v);
  if (f === "int") return int(v);
  if (f === "pct") return pct(v);
  return num(v);
}

/** Grid for a row of KPI cards: 4 per row on wide screens. */
export const KPI_GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:gap-6";

function Sparkline({ values }: { values: (number | null)[] }) {
  const id = useId();
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v != null);
  if (pts.length < 2) return null;
  const W = 88;
  const H = 40;
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const x = (i: number) => 2 + (i / Math.max(1, values.length - 1)) * (W - 6);
  const y = (v: number) => (max === min ? H / 2 : 4 + (1 - (v - min) / (max - min)) * (H - 8));
  const line = pts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const area = `${line} L${x(pts[pts.length - 1].i).toFixed(1)},${H} L${x(pts[0].i).toFixed(1)},${H} Z`;
  const last = pts[pts.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0 overflow-visible" role="img" aria-label={t("Last 12 months trend")}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--gold)" stopOpacity={0.25} />
          <stop offset="100%" stopColor="var(--gold)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--gold)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last.i)} cy={y(last.v)} r={3} fill="var(--gold)" stroke="#fff" strokeWidth={1.5} />
    </svg>
  );
}

export function KpiCard({
  label,
  value,
  format,
  change,
  prev,
  higherIsBetter = true,
  note,
  compareLabel,
  spark,
}: {
  label: string;
  value: number | null;
  format: KpiFormat;
  changeText?: string;
  change?: "pct" | "pp" | "none";
  prev?: number | null;
  higherIsBetter?: boolean;
  note?: string;
  compareLabel?: string | null;
  spark?: (number | null)[];
}) {
  const diff = value != null && prev != null ? value - prev : null;
  const rel = value != null && prev != null && prev !== 0 ? value / prev - 1 : null;
  const up = diff != null && diff > 0;
  // A change that rounds to 0.0 is shown neutral grey, never as a −0.0 decline.
  const flat = diff == null || isZero(change === "pp" ? diff : rel);
  const good = flat ? null : up === higherIsBetter;
  // Recomputed here so the text follows the active language (the server's copy is English).
  const changeText =
    change === "pp" ? (diff != null ? signedPp(diff) : "—") : signedPct(rel);
  return (
    <div className="flex min-w-0 items-end justify-between gap-3 rounded-2xl border border-border bg-card p-5 shadow-card transition-shadow duration-200 hover:shadow-[0_14px_36px_rgba(43,33,27,0.10)] lg:p-6">
      <div className="min-w-0 space-y-2">
        <div className={cn(LABEL, "truncate")}>{t(label)}</div>
        <div className="text-[28px] leading-none font-semibold tracking-tight whitespace-nowrap text-foreground tabular-nums 2xl:text-[32px]">
          {formatValue(value, format)}
        </div>
        {change && change !== "none" && changeText && changeText !== "—" ? (
          <div
            className={cn(
              "flex items-center gap-1 text-xs font-semibold whitespace-nowrap tabular-nums",
              good === true && "text-good-text",
              good === false && "text-bad-text",
              good === null && "text-secondary-foreground",
            )}
          >
            <span aria-hidden>{flat ? "■" : up ? "▲" : "▼"}</span>
            {changeText}
            {compareLabel ? <span className="font-normal text-secondary-foreground">{compareLabel === "LY" ? t("vs LY") : t("vs {period}", { period: compareLabel })}</span> : null}
          </div>
        ) : (
          <div className="truncate text-xs text-secondary-foreground">{t(note ?? "No prior period")}</div>
        )}
      </div>
      {spark ? <Sparkline values={spark} /> : null}
    </div>
  );
}

export function KpiSkeleton({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-[122px] rounded-2xl" />
      ))}
    </>
  );
}

export function ChartCard({
  title,
  subtitle,
  action,
  children,
  className,
  loading,
  empty,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  loading?: boolean;
  empty?: boolean;
}) {
  return (
    <Card className={cn("min-w-0 gap-5 border-0 ring-border", className)}>
      <CardHeader>
        <CardTitle className="text-base leading-snug font-semibold text-foreground">{t(title)}</CardTitle>
        {subtitle ? <CardDescription className="text-xs leading-relaxed text-secondary-foreground">{typeof subtitle === "string" ? t(subtitle) : subtitle}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent className="noir-fade min-w-0">
        {loading ? (
          <Skeleton className="h-[260px] w-full rounded-xl" />
        ) : empty ? (
          <div className="flex h-[200px] items-center justify-center text-sm text-secondary-foreground">
            {t("No data for the current filters")}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export function Delta({ value, higherIsBetter = true, pp }: { value: number | null; higherIsBetter?: boolean; pp?: boolean }) {
  if (value == null) return <span className="text-secondary-foreground">—</span>;
  const good = isZero(value) ? null : value > 0 === higherIsBetter;
  return (
    <span className={cn("tabular-nums font-semibold", good === true && "text-good-text", good === false && "text-bad-text")}>
      {pp ? signedPp(value) : signedPct(value)}
    </span>
  );
}

/** Soft pill for a conditional table value: mint = good, coral = bad. */
export function Pill({ tone, children, className }: { tone: "good" | "bad" | "neutral"; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
        tone === "good" && "bg-[#E4F4EC] text-good-text",
        tone === "bad" && "bg-[#FBE7E2] text-bad-text",
        tone === "neutral" && "bg-muted text-secondary-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Signed change as a pill (green when the move is good). */
export function DeltaPill({ value, higherIsBetter = true, pp }: { value: number | null; higherIsBetter?: boolean; pp?: boolean }) {
  if (value == null) return <span className="text-secondary-foreground">—</span>;
  const good = isZero(value) ? null : value > 0 === higherIsBetter;
  return (
    <Pill tone={good === null ? "neutral" : good ? "good" : "bad"}>
      {pp ? signedPp(value) : signedPct(value)}
    </Pill>
  );
}

/** Shown instead of a YoY % for branches opened during the comparison window. */
export function NewBadge() {
  return <Pill tone="neutral" className="border border-dashed border-border">{t("New branch")}</Pill>;
}

export function RegionDot({ region }: { region: string }) {
  return <span className="inline-block size-2.5 shrink-0 rounded-full" style={{ background: regionColor(region) }} aria-hidden />;
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-secondary-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          {i.dashed ? (
            <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: i.color }} />
          ) : (
            <span className="inline-block size-2.5 rounded-full" style={{ background: i.color }} />
          )}
          {tv(i.label)}
        </span>
      ))}
    </div>
  );
}

/** Heat-map cell colour: sequential ivory (#FAF6EF) → gold (#B08A4F). */
export function heatColor(t: number) {
  return `color-mix(in srgb, #B08A4F ${Math.round(Math.max(0, Math.min(1, t)) * 100)}%, #FAF6EF)`;
}

/**
 * Simple CSS-grid heatmap: rows × columns, cell shade by value. Row labels sit
 * on the reading-start side. With `timeAxis`, columns (hours, dayparts) always
 * run chronologically left → right, also in Arabic.
 */
export function Heatmap({
  rows,
  cols,
  value,
  format,
  colLabel,
  timeAxis,
}: {
  rows: string[];
  cols: string[];
  value: (row: string, col: string) => number | null;
  format: (v: number) => string;
  colLabel?: (c: string) => string;
  timeAxis?: boolean;
}) {
  let max = 0;
  let min = Number.POSITIVE_INFINITY;
  for (const r of rows)
    for (const c of cols) {
      const v = value(r, c);
      if (v != null) {
        max = Math.max(max, v);
        min = Math.min(min, v);
      }
    }
  if (!Number.isFinite(min)) min = 0;
  // Wide grids (hours) shrink to fit the card: values show once each cell has room.
  const dense = cols.length > 10;
  // Arabic time axis: lay the grid out left-to-right and put the labels last (= right, the start side).
  const flip = !!timeAxis && isRtl();
  const labelCol = `minmax(0,${dense ? "4.5rem" : "7rem"})`;
  const cellCols = `repeat(${cols.length}, minmax(0,1fr))`;
  const label = (c: string) => (colLabel ? colLabel(c) : c);
  const corner = <div aria-hidden />;
  return (
    <div className="@container w-full min-w-0">
      <div
        dir={flip ? "ltr" : undefined}
        className={cn("grid w-full", dense ? "gap-0.5 text-[10px]" : "gap-1 text-[11px]")}
        style={{ gridTemplateColumns: flip ? `${cellCols} ${labelCol}` : `${labelCol} ${cellCols}` }}
      >
        {flip ? null : corner}
        {cols.map((c) => (
          <div key={c} className="truncate pb-1 text-center font-semibold text-label tabular-nums ltr:uppercase" title={label(c)}>
            <bdi>{label(c)}</bdi>
          </div>
        ))}
        {flip ? corner : null}
        {rows.map((r) => {
          const rowLabel = (
            <div dir={flip ? "rtl" : undefined} className="flex min-w-0 items-center pe-1.5 font-medium text-foreground">
              <span className="truncate text-start" title={tv(r)}>
                <bdi>{tv(r)}</bdi>
              </span>
            </div>
          );
          return (
            <div key={r} className="contents">
              {flip ? null : rowLabel}
              {cols.map((c) => {
                const v = value(r, c);
                const t = v != null && max > min ? (v - min) / (max - min) : v != null ? 1 : 0;
                return (
                  <div
                    key={c}
                    title={`${tv(r)} · ${label(c)}: ${v != null ? format(v) : "—"}`}
                    className={cn(
                      "flex min-w-0 items-center justify-center overflow-hidden rounded text-foreground tabular-nums transition-transform duration-200 hover:scale-[1.06]",
                      dense ? "h-7" : "h-8 rounded-md",
                    )}
                    style={{ background: v != null ? heatColor(t) : "#FAF6EF" }}
                  >
                    {v ? <span className={cn("truncate", dense && "hidden @2xl:inline")}>{format(v)}</span> : ""}
                  </div>
                );
              })}
              {flip ? rowLabel : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Café hours for hour heat maps: 06:00 → 23:00, then 00:00 and 01:00, in time order. */
export function serviceHours(hours: number[]): number[] {
  const order = (h: number) => (h < 6 ? h + 24 : h);
  return [...new Set(hours)].filter((h) => h >= 6 || h <= 1).sort((a, b) => order(a) - order(b));
}

export function ErrorNote({ error }: { error: unknown }) {
  return (
    <div className="rounded-2xl border border-destructive-border bg-card p-5 text-sm text-destructive shadow-card">
      {t("Couldn't load this tab: {reason}", { reason: error instanceof Error ? error.message : t("unknown error") })}
    </div>
  );
}

/** Horizontal 100% bar (replaces donuts): one segment per part, with share labels and a value legend. */
export function ShareBar({
  items,
  format,
  totalLabel,
}: {
  items: { label: string; value: number; color: string }[];
  format: (v: number) => string;
  totalLabel?: string;
}) {
  const total = items.reduce((s, x) => s + (x.value > 0 ? x.value : 0), 0);
  if (!total) return null;
  return (
    <div className="noir-fade">
      {totalLabel ? (
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <span className={LABEL}>{t(totalLabel)}</span>
          <span className="text-xl font-semibold tabular-nums whitespace-nowrap">{format(total)}</span>
        </div>
      ) : null}
      <div className="flex h-7 w-full overflow-hidden rounded-md bg-track" role="img" aria-label={items.map((x) => `${tv(x.label)} ${pct(x.value / total, 0)}`).join(", ")}>
        {items.map((x) => {
          const share = x.value / total;
          return share > 0 ? (
            <div
              key={x.label}
              className="h-full border-e-2 border-card transition-[width] duration-200 last:border-e-0"
              style={{ width: `${share * 100}%`, background: x.color }}
              title={`${tv(x.label)}: ${format(x.value)} (${pct(share, 1)})`}
            />
          ) : null;
        })}
      </div>
      <ul className="mt-4 space-y-2">
        {items.map((x) => (
          <li key={x.label} className="flex items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: x.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-secondary-foreground" title={tv(x.label)}>
              {tv(x.label)}
            </span>
            <span className="font-semibold tabular-nums">{format(x.value)}</span>
            <span className="w-11 text-end text-xs tabular-nums text-secondary-foreground">{pct(x.value / total, 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
