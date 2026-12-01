import { cn } from "@incorta/ui/lib/utils";
import type { KeyboardEvent, ReactNode } from "react";

/**
 * One <table> for header and body, so both share column widths and the column
 * order follows the page direction (first column on the right in Arabic).
 * Wide tables scroll inside the card with the first column frozen; tall ones
 * keep the header pinned.
 */
type Align = "start" | "end" | "center";

const ALIGN: Record<Align, string> = {
  start: "text-start",
  end: "text-end tabular-nums",
  center: "text-center",
};

export function DataTable({ children, maxHeight, className }: { children: ReactNode; maxHeight?: number; className?: string }) {
  return (
    <div className={cn("relative w-full overflow-auto overscroll-x-contain rounded-lg border border-border", className)} style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full border-separate border-spacing-0 text-sm">{children}</table>
    </div>
  );
}

export function Thead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  );
}

export function Tbody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

/** Header cell: 11px muted label, uppercase in English only, never wraps. */
export function Th({ children, align = "start", first, title }: { children?: ReactNode; align?: Align; first?: boolean; title?: string }) {
  return (
    <th
      scope="col"
      title={title}
      className={cn(
        "sticky top-0 z-20 h-10 border-b border-border bg-card px-3 py-2 align-middle text-[11px] font-semibold whitespace-nowrap text-label ltr:uppercase ltr:tracking-[0.06em]",
        ALIGN[align],
        first && "start-0 z-30",
      )}
    >
      {children}
    </th>
  );
}

export function Tr({ children, onClick, selected, label }: { children: ReactNode; onClick?: () => void; selected?: boolean; label?: string }) {
  const keyDown = onClick
    ? (e: KeyboardEvent) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }
    : undefined;
  return (
    <tr
      className={cn("group/row", onClick && "cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring", selected && "is-selected")}
      onClick={onClick}
      onKeyDown={keyDown}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      aria-selected={onClick ? !!selected : undefined}
    >
      {children}
    </tr>
  );
}

/** Body cell: 40px min row, 12px padding, light divider, row hover. */
export function Td({ children, align = "start", first, className, title }: { children?: ReactNode; align?: Align; first?: boolean; className?: string; title?: string }) {
  return (
    <td
      title={title}
      className={cn(
        "h-10 border-b border-border/60 bg-card px-3 py-2 align-middle whitespace-nowrap transition-colors group-hover/row:bg-muted group-[.is-selected]/row:bg-muted group-last/row:border-b-0",
        ALIGN[align],
        first && "sticky start-0 z-10",
        className,
      )}
    >
      {children}
    </td>
  );
}

/**
 * Name column: single line truncated with "…" (full text on hover), optional
 * muted second line aligned under the name, optional leading marker.
 */
export function NameCell({ name, sub, marker, max = 200 }: { name: string; sub?: ReactNode; marker?: ReactNode; max?: number }) {
  return (
    <div className="flex min-w-0 items-center gap-2" style={{ maxWidth: max }}>
      {marker}
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium text-foreground" title={name}>
          <bdi>{name}</bdi>
        </div>
        {sub != null && sub !== "" ? <div className="truncate text-[11px] leading-4 text-secondary-foreground">{sub}</div> : null}
      </div>
    </div>
  );
}

/** Plain text column cell content: single line, truncated with a tooltip. */
export function TextCell({ text, max = 160 }: { text: string; max?: number }) {
  return (
    <div className="truncate" style={{ maxWidth: max }} title={text}>
      <bdi>{text}</bdi>
    </div>
  );
}
