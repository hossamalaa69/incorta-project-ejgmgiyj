import { Tooltip, TooltipContent, TooltipTrigger } from "@incorta/ui/components/tooltip";
import { cn } from "@incorta/ui/lib/utils";
import type { CSSProperties, ReactNode } from "react";

import { isRtl, t } from "../../lib/i18n";
import { C, LABEL } from "./ui";

/**
 * Horizontal bar ranking as an HTML grid — [label | bar track | value | second].
 * Text never sits on the plot, and the grid mirrors with the page direction:
 * in Arabic the label is on the right and the bar grows right-to-left.
 */
export type BarRow = {
  key: string;
  /** Display text, already translated. */
  label: string;
  value: number;
  valueText: string;
  valueTone?: Tone;
  second?: string;
  secondTone?: Tone;
  color?: string;
  prefix?: ReactNode;
  /** Stacked bar: segments are drawn in order and `value` is ignored for the width. */
  segments?: { value: number; color: string }[];
  /** Extra tooltip lines under the full name. */
  tip?: string[];
};
type Tone = "good" | "bad" | "muted";

const TONE: Record<Tone, string> = {
  good: "text-good-text",
  bad: "text-bad-text",
  muted: "text-secondary-foreground",
};
const ARABIC = /[؀-ۿ]/;

export function BarList({
  rows,
  color = C.sales,
  highlightTop,
  domain,
  diverging,
  narrow,
  valueHeader,
  secondHeader,
  onRowClick,
  scrollAfter = 15,
}: {
  rows: BarRow[];
  color?: string;
  /** Top row in full colour, the rest at 70%. */
  highlightTop?: boolean;
  /** Fixed scale end (e.g. 1 for percentages). */
  domain?: number;
  /** Signed values: positive bars grow toward the value, negative toward the label. */
  diverging?: boolean;
  /** 150px label column for narrow cards (200px otherwise). */
  narrow?: boolean;
  valueHeader?: string;
  secondHeader?: string;
  onRowClick?: (key: string) => void;
  scrollAfter?: number;
}) {
  const rtl = isRtl();
  const hasSecond = rows.some((r) => r.second != null) || secondHeader != null;
  const size = (r: BarRow) => (r.segments ? r.segments.reduce((s, x) => s + Math.max(0, x.value), 0) : r.value);

  let lo = 0;
  let hi = 0;
  for (const r of rows) {
    const v = size(r);
    if (Number.isFinite(v)) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  // Only a mix of signs needs a zero line; one-signed rankings grow from the label side.
  const mixed = !!diverging && lo < 0 && hi > 0;
  if (!mixed) {
    hi = Math.max(hi, -lo);
    lo = 0;
  }
  if (domain != null) hi = Math.max(hi, domain);
  const span = hi - lo || 1;
  const zero = (-lo / span) * 100;

  const grid: CSSProperties = {
    gridTemplateColumns: `minmax(0, min(var(--bl-label), 36%)) minmax(0, 1fr) var(--bl-value)${hasSecond ? " var(--bl-second)" : ""}`,
  };
  const gridVars = cn(
    narrow ? "[--bl-label:150px]" : "[--bl-label:200px]",
    "[--bl-value:76px] [--bl-second:60px] sm:[--bl-value:90px] sm:[--bl-second:70px]",
  );

  return (
    <div className={cn("flex flex-col gap-2", gridVars, rows.length > scrollAfter && "max-h-[600px] overflow-y-auto pe-1")}>
      {valueHeader || secondHeader ? (
        <div className={cn("grid items-end gap-x-3 px-1", LABEL, "rtl:tracking-normal")} style={grid}>
          <span />
          <span />
          <span className="text-end whitespace-nowrap">{valueHeader ? t(valueHeader) : null}</span>
          {hasSecond ? <span className="text-end whitespace-nowrap">{secondHeader ? t(secondHeader) : null}</span> : null}
        </div>
      ) : null}
      {rows.map((r, i) => {
        const v = size(r);
        const w = Number.isFinite(v) ? (Math.abs(v) / span) * 100 : 0;
        const start = mixed ? (v < 0 ? zero - w : zero) : 0;
        const fill = r.color ?? color;
        const dim = highlightTop && i > 0 ? 0.7 : 1;
        const labelLtr = !ARABIC.test(r.label);
        const cells = (
          <>
            <span className="flex min-w-0 items-center gap-2">
              {r.prefix}
              <span
                dir={labelLtr ? "ltr" : undefined}
                className="min-w-0 flex-1 truncate text-[13px] text-foreground"
                style={{ textAlign: rtl ? "right" : "left" }}
              >
                {r.label}
              </span>
            </span>
            <span className="relative h-5 overflow-hidden rounded-[6px] bg-track">
              {mixed ? (
                <span className="absolute inset-y-0 w-px bg-border" style={{ insetInlineStart: `${zero}%` }} />
              ) : null}
              {r.segments ? (
                <span className="absolute inset-y-0 flex overflow-hidden rounded-[6px]" style={{ insetInlineStart: 0, width: `${w}%` }}>
                  {r.segments.map((s, j) => (
                    <span key={j} className="h-full" style={{ width: `${(Math.max(0, s.value) / (v || 1)) * 100}%`, background: s.color }} />
                  ))}
                </span>
              ) : (
                <span
                  className="absolute inset-y-0 rounded-[6px] transition-[width] duration-500"
                  style={{ insetInlineStart: `${start}%`, width: `${w}%`, background: fill, opacity: dim }}
                />
              )}
            </span>
            <span className={cn("text-end text-[13px] font-semibold whitespace-nowrap tabular-nums text-foreground", r.valueTone && TONE[r.valueTone])}>
              <bdi>{r.valueText}</bdi>
            </span>
            {hasSecond ? (
              <span className={cn("text-end text-xs whitespace-nowrap tabular-nums", TONE[r.secondTone ?? "muted"])}>
                <bdi>{r.second ?? ""}</bdi>
              </span>
            ) : null}
          </>
        );
        const rowClass = "grid min-h-8 w-full items-center gap-x-3 rounded-md px-1 text-start";
        return (
          <Tooltip key={r.key}>
            <TooltipTrigger
              render={
                onRowClick ? (
                  <button
                    type="button"
                    className={cn(rowClass, "cursor-pointer hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none")}
                    style={grid}
                    onClick={() => onRowClick(r.key)}
                  />
                ) : (
                  <div className={cn(rowClass, "hover:bg-muted/60")} style={grid} />
                )
              }
            >
              {cells}
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[min(320px,calc(100vw-2rem))]">
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold">{r.label}</span>
                <span className="tabular-nums">
                  <bdi>{r.valueText}</bdi>
                  {r.second ? (
                    <>
                      {" · "}
                      <bdi>{r.second}</bdi>
                    </>
                  ) : null}
                </span>
                {r.tip?.map((l) => (
                  <span key={l} className="tabular-nums">
                    <bdi>{l}</bdi>
                  </span>
                ))}
              </div>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
