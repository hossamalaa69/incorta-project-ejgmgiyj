import { Button } from "@incorta/ui/components/button";
import { cn } from "@incorta/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { MouseHandlerDataParam } from "recharts";

import type { Filters } from "../../lib/api/dashboard.functions";
import { getHierDrill, getTimeDrill, type HierSpecId, type TimeLevel, type TimeRow, type TimeSpecId } from "../../lib/api/drill.functions";
import { monthName, monthShort, PARTIAL_MONTH, partialText } from "../../lib/format";
import { t, tv } from "../../lib/i18n";

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

/** The data row under a chart-level click (Recharts passes the active index). */
export function rowAt<T>(state: MouseHandlerDataParam | null | undefined, rows: readonly T[] | undefined): T | undefined {
  const i = state?.activeTooltipIndex ?? state?.activeIndex;
  if (i == null || !rows) return undefined;
  return rows[Number(i)];
}

/** "2025" → "2025", "2025-05" → "May 2025", "2025-05-03" → "3 May 2025"; 2026 is YTD, Nov 2026 partial. */
export function periodName(p: string) {
  if (p.length === 4) return p === "2026" ? `2026 ${t("YTD")}` : p;
  const y = p.slice(0, 4);
  const m = monthName(Number(p.slice(5, 7)));
  if (p.length === 7) return p === PARTIAL_MONTH ? `${m} ${y} (${partialText()})` : `${m} ${y}`;
  return `${Number(p.slice(8, 10))} ${m} ${y}`;
}

/** Compact axis tick for a period at its level. */
export function periodTick(p: string) {
  if (p.length === 4) return p === "2026" ? `2026 ${t("YTD")}` : p;
  if (p.length === 7) return monthShort(p);
  return String(Number(p.slice(8, 10)));
}

const NEXT: Record<TimeLevel, string> = { year: "{period} by year", month: "{period} by month", day: "{period} by day" };

/* -------------------------------------------------------------------------- */
/* Time drill: Year → Month → Day                                             */
/* -------------------------------------------------------------------------- */

export type TimePath = { year?: string; month?: string };

export interface TimeDrillOptions {
  spec: TimeSpecId;
  filters: Filters;
  /** Level of the chart before any drilling. */
  root: "year" | "month";
  /** Lowest level of the view (monthly views stop at month). */
  lowest?: "month" | "day";
  series?: string[];
  total?: { key: string; in?: string[] };
  ly?: string;
}

export function useTimeDrill(o: TimeDrillOptions) {
  const lowest = o.lowest ?? "day";
  // Changing a global filter returns the chart to its top level.
  const fk = JSON.stringify(o.filters);
  const [state, setState] = useState<{ fk: string; path: TimePath }>({ fk, path: {} });
  const path = state.fk === fk ? state.path : {};
  const setPath = (p: TimePath) => setState({ fk, path: p });

  const level: TimeLevel = path.month ? "day" : path.year ? "month" : o.root;
  const drilled = level !== o.root;
  const query = useQuery({
    queryKey: ["time-drill", o.spec, o.filters, path, o.series, o.total, o.ly],
    queryFn: () => getTimeDrill({ data: { spec: o.spec, filters: o.filters, year: path.year, month: path.month, series: o.series, total: o.total, ly: o.ly } }),
    enabled: drilled,
    staleTime: 5 * 60_000,
  });

  const canDrill = level === "year" || (level === "month" && lowest === "day");
  const toYear = (year: string) => setPath({ year });
  const toMonth = (month: string) => {
    if (lowest === "day" && /^\d{4}-\d{2}$/.test(month)) setPath({ year: o.root === "year" ? month.slice(0, 4) : undefined, month });
  };
  /** Drill one level down from a clicked period (yyyy or yyyy-MM). */
  const drill = (period: string | undefined) => {
    if (!period || !canDrill) return;
    if (level === "year") toYear(period.slice(0, 4));
    else toMonth(period.slice(0, 7));
  };
  const back = () => setPath(path.month && o.root === "year" ? { year: path.year } : {});

  return {
    path,
    level,
    root: o.root,
    lowest,
    drilled,
    canDrill,
    drill,
    toYear,
    toMonth,
    back,
    setPath,
    rows: (drilled ? query.data?.rows : undefined) as TimeRow[] | undefined,
    series: drilled ? query.data?.series : undefined,
    loading: drilled && query.isPending,
    error: drilled ? query.error : null,
    /** "2025 by month", "May 2025 by day" — the drilled period for titles. */
    periodTitle: drilled ? t(NEXT[level], { period: periodName(path.month ?? path.year!) }) : null,
    hasPartial: (drilled ? query.data?.rows : undefined)?.some((r) => r.partial) ?? false,
  };
}

export type TimeDrill = ReturnType<typeof useTimeDrill>;

/** Title for a drilled chart: "Total Sales — 2025 by month"; the insight title otherwise. */
export function drillTitle(d: { periodTitle: string | null }, measure: string, insight: string) {
  return d.periodTitle ? `${t(measure)} — ${d.periodTitle}` : t(insight);
}

/** Breadcrumb + Back, and a one-line hint on how to drill. */
export function TimeDrillBar({ drill: d, hint }: { drill: TimeDrill; hint?: string }) {
  const crumbs: { label: string; path: TimePath | null }[] = [{ label: t(d.root === "year" ? "All years" : "All months"), path: {} }];
  if (d.path.year && d.root === "year") crumbs.push({ label: periodName(d.path.year), path: { year: d.path.year } });
  if (d.path.month) crumbs.push({ label: periodName(d.path.month), path: { year: d.root === "year" ? d.path.year : undefined, month: d.path.month } });
  const defaultHint =
    d.level === "year"
      ? d.lowest === "day"
        ? t("Click a year to see its months, a month to see its days.")
        : t("Click a year to see its months.")
      : d.level === "month" && d.lowest === "day"
        ? t("Click a month to see its days.")
        : null;
  return (
    <Crumbs
      crumbs={crumbs.map((c, i) => ({ label: c.label, onClick: i < crumbs.length - 1 && c.path ? () => d.setPath(c.path!) : undefined }))}
      onBack={d.drilled ? d.back : undefined}
      hint={d.drilled ? (d.canDrill ? defaultHint : null) : hint ? t(hint) : defaultHint}
      partial={d.hasPartial ? t("* Nov 2026 is partial (data to 28 Nov).") : null}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Non-time hierarchies                                                       */
/* -------------------------------------------------------------------------- */

export function useHierDrill<R extends Record<string, unknown>>(spec: HierSpecId, filters: Filters) {
  const fk = JSON.stringify(filters);
  const [state, setState] = useState<{ fk: string; parent?: string }>({ fk });
  const parent = state.fk === fk ? state.parent : undefined;
  const query = useQuery({
    queryKey: ["hier-drill", spec, filters, parent],
    queryFn: () => getHierDrill({ data: { spec, filters, parent: parent! } }),
    enabled: !!parent,
    staleTime: 5 * 60_000,
  });
  return {
    parent,
    drilled: !!parent,
    open: (p: string | undefined) => p && setState({ fk, parent: p }),
    back: () => setState({ fk }),
    rows: (parent ? query.data?.rows : undefined) as R[] | undefined,
    loading: !!parent && query.isPending,
    error: parent ? query.error : null,
  };
}

export type HierDrill = ReturnType<typeof useHierDrill>;

export function HierDrillBar({ drill: d, rootLabel, childLabel }: { drill: HierDrill; rootLabel: string; childLabel: string }) {
  return (
    <Crumbs
      crumbs={[{ label: t(rootLabel), onClick: d.drilled ? d.back : undefined }, ...(d.parent ? [{ label: tv(d.parent) }] : [])]}
      onBack={d.drilled ? d.back : undefined}
      hint={d.drilled ? null : t("Click a bar to see its {child}.", { child: t(childLabel) })}
    />
  );
}

/* -------------------------------------------------------------------------- */

function Crumbs({
  crumbs,
  onBack,
  hint,
  partial,
}: {
  crumbs: { label: string; onClick?: () => void }[];
  onBack?: () => void;
  hint?: string | null;
  partial?: string | null;
}) {
  return (
    <div className="mb-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-secondary-foreground">
        {crumbs.length > 1
          ? crumbs.map((c, i) => (
              <span key={`${c.label}-${i}`} className="flex items-center gap-1">
                {i > 0 ? <ChevronRight className="size-3 rtl:rotate-180" aria-hidden /> : null}
                {c.onClick ? (
                  <button type="button" onClick={c.onClick} className="cursor-pointer text-hyperlink hover:underline">
                    {c.label}
                  </button>
                ) : (
                  <span className="font-medium text-foreground">{c.label}</span>
                )}
              </span>
            ))
          : null}
        {hint ? <span className={cn(crumbs.length > 1 && "ms-1")}>{crumbs.length > 1 ? `· ${hint}` : hint}</span> : null}
        {partial ? <span className="ms-1">{partial}</span> : null}
      </div>
      {onBack ? (
        <Button size="xs" variant="outline" onClick={onBack} className="cursor-pointer">
          <ArrowLeft className="size-3 rtl:rotate-180" aria-hidden /> {t("Back")}
        </Button>
      ) : null}
    </div>
  );
}

type DotProps = { cx?: number; cy?: number; index?: number; value?: unknown; payload?: { partial?: boolean } };

/** Index of the last row with a value for `key` (the line's end point). */
function lastIndex(rows: readonly Record<string, unknown>[] | undefined, key: string) {
  if (!rows) return -1;
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i]?.[key] != null) return i;
  return -1;
}

export interface EndLabel {
  rows: readonly Record<string, unknown>[] | undefined;
  key: string;
  format: (v: number) => string;
}

function endMarker(p: DotProps, color: string, end: EndLabel) {
  const v = Array.isArray(p.value) ? p.value[1] : p.value;
  return (
    <g key={p.index}>
      <circle cx={p.cx} cy={p.cy} r={5} fill={p.payload?.partial ? "#fff" : color} stroke={p.payload?.partial ? color : "#fff"} strokeWidth={2} />
      <text x={p.cx! - 8} y={p.cy! - 10} textAnchor="end" className="fill-foreground text-[11px] font-semibold" paintOrder="stroke" stroke="#fff" strokeWidth={3}>
        {typeof v === "number" ? end.format(v) : ""}
      </text>
    </g>
  );
}

/** Line dot that is hollow on a partial period (Nov 2026 / 2026 YTD); optional labelled end point. */
export function partialDot(color: string, r = 3, end?: EndLabel) {
  function Dot(p: DotProps) {
    if (p.cx == null || p.cy == null) return <g key={p.index} />;
    if (end && p.index === lastIndex(end.rows, end.key)) return endMarker(p, color, end);
    return <circle key={p.index} cx={p.cx} cy={p.cy} r={r} fill={p.payload?.partial ? "var(--card)" : color} stroke={color} strokeWidth={1.5} />;
  }
  return Dot;
}

/** Only the latest point: a marker with its value label (hollow when partial). */
export function endDot(color: string, end: EndLabel) {
  function Dot(p: DotProps) {
    if (p.cx == null || p.cy == null || p.index !== lastIndex(end.rows, end.key)) return <g key={p.index} />;
    return endMarker(p, color, end);
  }
  return Dot;
}

/** Pointer only where a click does something (Recharts pins its wrapper to the default cursor inline). */
export function clickable(on: boolean) {
  return on ? "cursor-pointer [&_.recharts-wrapper]:cursor-pointer!" : "cursor-default";
}

export function DrillState({ loading, error, empty, children }: { loading: boolean; error: unknown; empty: boolean; children: ReactNode }) {
  if (loading) return <div className="h-[240px] w-full animate-pulse rounded-lg bg-muted" />;
  if (error) return <div className="flex h-[200px] items-center justify-center text-sm text-destructive">{t("Couldn't load this level. Go back and try again.")}</div>;
  if (empty) return <div className="flex h-[200px] items-center justify-center text-sm text-secondary-foreground">{t("No data for this period")}</div>;
  return <>{children}</>;
}
