import { Button } from "@incorta/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@incorta/ui/components/native-select";
import { cn } from "@incorta/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";

import { getFilterOptions, type Filters } from "../../lib/api/dashboard.functions";
import { MONTHS, monthText } from "../../lib/format";
import { t, tv } from "../../lib/i18n";

type Key = keyof Filters;

export function FilterBar({
  filters,
  onChange,
  showChannel,
  showCategory,
  showTime = true,
}: {
  filters: Filters;
  onChange: (patch: Partial<Filters>) => void;
  showChannel: boolean;
  showCategory: boolean;
  /** False on tabs with a fixed time window (forecast, ramp-up). */
  showTime?: boolean;
}) {
  const { data } = useQuery({ queryKey: ["filter-options"], queryFn: () => getFilterOptions(), staleTime: 30 * 60_000 });

  const branches = (data?.branches ?? []).filter((b) => !filters.region || b.region === filters.region);
  const active = (["year", "month", "region", "branch", "channel", "category"] as Key[]).some((k) => filters[k]);

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {showTime ? (
        <>
      <Field label={t("Year")}>
        <Select value={filters.year} onChange={(year) => onChange({ year })} all={t("All years")}>
          {data?.years.map((y) => (
            <NativeSelectOption key={y} value={y}>
              {y === "2026" ? `2026 (${t("YTD")})` : y}
            </NativeSelectOption>
          ))}
        </Select>
      </Field>
      <Field label={t("Month")}>
        <Select value={filters.month} onChange={(month) => onChange({ month })} all={t("All months")}>
          {MONTHS.map((m) => (
            <NativeSelectOption key={m} value={m}>
              {monthText(m)}
            </NativeSelectOption>
          ))}
        </Select>
      </Field>
        </>
      ) : null}
      <Field label={t("Region")}>
        <Select
          value={filters.region}
          onChange={(region) => onChange({ region, branch: undefined })}
          all={t("All regions")}
        >
          {data?.regions.map((r) => (
            <NativeSelectOption key={r} value={r}>
              {tv(r)}
            </NativeSelectOption>
          ))}
        </Select>
      </Field>
      <Field label={t("Branch")}>
        <Select value={filters.branch} onChange={(branch) => onChange({ branch })} all={t("All branches")} wide>
          {branches.map((b) => (
            <NativeSelectOption key={b.name} value={b.name}>
              {tv(b.name)}
            </NativeSelectOption>
          ))}
        </Select>
      </Field>
      {showChannel ? (
        <Field label={t("Channel")}>
          <Select value={filters.channel} onChange={(channel) => onChange({ channel })} all={t("All channels")}>
            {data?.channels.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {tv(c)}
              </NativeSelectOption>
            ))}
          </Select>
        </Field>
      ) : null}
      {showCategory ? (
        <Field label={t("Category")}>
          <Select value={filters.category} onChange={(category) => onChange({ category })} all={t("All categories")}>
            {data?.categories.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {tv(c)}
              </NativeSelectOption>
            ))}
          </Select>
        </Field>
      ) : null}
      {active ? (
        <Button
          variant="ghost"
          className="h-11 cursor-pointer rounded-full px-4 text-secondary-foreground transition-colors duration-200 hover:bg-card hover:text-foreground"
          onClick={() =>
            onChange({
              year: undefined,
              month: undefined,
              region: undefined,
              branch: undefined,
              channel: undefined,
              category: undefined,
            })
          }
        >
          <RotateCcw className="size-3.5" strokeWidth={1.5} aria-hidden /> {t("Reset")}
        </Button>
      ) : null}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex h-11 min-w-0 cursor-pointer items-center rounded-full border border-border bg-card ps-4 shadow-[0_1px_2px_rgba(43,33,27,0.04)] transition-colors duration-200 focus-within:border-gold hover:border-[#D9CBB5]">
      <span className="shrink-0 text-[11px] font-semibold tracking-[0.08em] text-label uppercase">{label}</span>
      {children}
    </label>
  );
}

function Select({
  value,
  onChange,
  all,
  wide,
  children,
}: {
  value?: string;
  onChange: (v: string | undefined) => void;
  all: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <NativeSelect
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
      className={cn(
        "min-w-0 [&_select]:h-10 [&_select]:cursor-pointer [&_select]:rounded-full [&_select]:border-0 [&_select]:bg-transparent [&_select]:pl-2 [&_select]:pr-9 rtl:[&_select]:pr-2 rtl:[&_select]:pl-9 [&_select]:text-base [&_select]:font-medium [&_select]:text-foreground [&_select]:shadow-none [&_select]:focus-visible:ring-0 sm:[&_select]:text-sm [&_svg]:right-3.5 [&_svg]:text-icon rtl:[&_svg]:right-auto rtl:[&_svg]:left-3.5",
        wide ? "w-[180px]" : "w-[132px]",
      )}
    >
      <NativeSelectOption value="">{all}</NativeSelectOption>
      {children}
    </NativeSelect>
  );
}
