import { useAuth, useUser } from "@incorta/auth/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@incorta/ui/components/tabs";
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { cn } from "@incorta/ui/lib/utils";
import { useEffect, useRef, type ComponentType } from "react";
import {
  BellRing,
  CalendarClock,
  Coffee,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Rocket,
  Settings2,
  ShoppingBasket,
  Store,
  Target,
  Truck,
  Users,
  UtensilsCrossed,
} from "lucide-react";
import { z } from "zod";

import { ActionsTab } from "../components/dashboard/actions-tab";
import { BasketTab } from "../components/dashboard/basket-tab";
import { BranchesTab } from "../components/dashboard/branches-tab";
import { CampaignsTab } from "../components/dashboard/campaigns-tab";
import { CustomersTab } from "../components/dashboard/customers-tab";
import { FilterBar } from "../components/dashboard/filter-bar";
import { ForecastTab } from "../components/dashboard/forecast-tab";
import { MenuTab } from "../components/dashboard/menu-tab";
import { OperationsTab } from "../components/dashboard/operations-tab";
import { OverviewTab } from "../components/dashboard/overview-tab";
import { RampUpTab } from "../components/dashboard/rampup-tab";
import { ShiftTab } from "../components/dashboard/shift-tab";
import { SuppliersTab } from "../components/dashboard/suppliers-tab";
import type { Filters } from "../lib/api/dashboard.functions";
import { saveLanguage } from "../lib/api/preferences.functions";
import { t, type Lang } from "../lib/i18n";
import { useLang } from "../lib/lang-context";

const TAB_IDS = [
  "overview",
  "branches",
  "menu",
  "customers",
  "operations",
  "actions",
  "forecast",
  "rampup",
  "basket",
  "shifts",
  "campaigns",
  "suppliers",
] as const;
type TabId = (typeof TAB_IDS)[number];

// sales = shows the Channel filter, product = shows the Category filter,
// time = shows Year/Month (off where the window is fixed), section = top-level nav group.
type Section = "analyze" | "plan";
type TabDef = {
  id: TabId;
  label: string;
  icon: ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;
  section: Section;
  sales: boolean;
  product: boolean;
  time?: boolean;
};
const TABS: TabDef[] = [
  { id: "overview", label: "Executive Overview", icon: LayoutDashboard, section: "analyze", sales: true, product: false },
  { id: "branches", label: "Branch Performance", icon: Store, section: "analyze", sales: true, product: false },
  { id: "menu", label: "Menu & Promotions", icon: UtensilsCrossed, section: "analyze", sales: false, product: true },
  { id: "customers", label: "Customers & Loyalty", icon: Users, section: "analyze", sales: false, product: false },
  { id: "operations", label: "Operations", icon: Settings2, section: "analyze", sales: false, product: false },
  { id: "actions", label: "Action Center", icon: BellRing, section: "analyze", sales: false, product: false },
  { id: "forecast", label: "Forecast & Targets", icon: Target, section: "plan", sales: false, product: false, time: false },
  { id: "rampup", label: "New Branch Ramp-up", icon: Rocket, section: "plan", sales: false, product: false, time: false },
  { id: "basket", label: "Product Basket", icon: ShoppingBasket, section: "plan", sales: true, product: false },
  { id: "shifts", label: "Shift Planner", icon: CalendarClock, section: "plan", sales: false, product: false },
  { id: "campaigns", label: "Campaign Results", icon: Megaphone, section: "plan", sales: false, product: false },
  { id: "suppliers", label: "Supplier Scorecard", icon: Truck, section: "plan", sales: false, product: true },
];
const SECTIONS: { id: Section; label: string; first: TabId }[] = [
  { id: "analyze", label: "Analyze", first: "overview" },
  { id: "plan", label: "Plan", first: "forecast" },
];

function SectionSwitch({ value, onChange }: { value: Section; onChange: (s: Section) => void }) {
  return (
    <div role="group" aria-label={t("Section")} className="flex shrink-0 gap-1 rounded-full bg-[#F5EEE3] p-1">
      {SECTIONS.map((s) => {
        const active = s.id === value;
        return (
          <button
            key={s.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(s.id)}
            className={cn(
              "h-9 cursor-pointer rounded-full px-4 text-[13px] transition-[background-color,color,box-shadow] duration-200 sm:px-5",
              active
                ? "bg-white font-semibold text-foreground shadow-[0_2px_6px_rgba(43,33,27,0.10)]"
                : "font-medium text-secondary-foreground hover:text-foreground",
            )}
          >
            {t(s.label)}
          </button>
        );
      })}
    </div>
  );
}

const LANG_OPTIONS: { id: Lang; label: string; name: string }[] = [
  { id: "en", label: "EN", name: "English" },
  { id: "ar", label: "ع", name: "العربية" },
];

/** EN | ع — switches instantly and saves the choice to the user's preferences. */
function LangToggle() {
  const { lang, setLang } = useLang();
  const save = useMutation({ mutationFn: (l: Lang) => saveLanguage({ data: { lang: l } }) });
  return (
    <div role="group" aria-label={t("Language")} className="flex shrink-0 gap-0.5 rounded-full bg-[#F5EEE3] p-1">
      {LANG_OPTIONS.map((o) => {
        const active = o.id === lang;
        return (
          <button
            key={o.id}
            type="button"
            lang={o.id}
            aria-pressed={active}
            aria-label={o.name}
            onClick={() => {
              if (active) return;
              setLang(o.id);
              save.mutate(o.id);
            }}
            className={cn(
              "h-9 min-w-10 cursor-pointer rounded-full px-2.5 text-[13px] transition-[background-color,color,box-shadow] duration-200",
              o.id === "ar" && "font-[IBM_Plex_Sans_Arabic] text-[15px]",
              active
                ? "bg-white font-semibold text-gold-text shadow-[0_2px_6px_rgba(43,33,27,0.10)]"
                : "font-medium text-secondary-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const SearchSchema = z.object({
  tab: z.enum(TAB_IDS).optional().catch(undefined),
  year: z.string().optional().catch(undefined),
  month: z.string().optional().catch(undefined),
  region: z.string().optional().catch(undefined),
  branch: z.string().optional().catch(undefined),
  channel: z.string().optional().catch(undefined),
  category: z.string().optional().catch(undefined),
});

const DESCRIPTION = "Sales, branch, menu, customer, operations and planning analytics for Noir Cafe.";

export const Route = createFileRoute("/")({
  validateSearch: SearchSchema,
  head: () => ({
    meta: [
      { title: "Noir Cafe Analytics" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Noir Cafe Analytics" },
      { property: "og:description", content: DESCRIPTION },
    ],
  }),
  component: Index,
});

// signOut() lands on the ungated /auth/signed-out page.
function UserChip() {
  const user = useUser();
  const { signOut } = useAuth();
  if (!user) return null;
  const name = user.name ?? user.sub;
  return (
    <div className="flex min-w-0 items-center gap-2 text-sm">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-xs font-semibold text-foreground">
        {initials(name)}
      </span>
      <span className="hidden max-w-[200px] truncate font-medium text-foreground sm:inline">{name}</span>
      <button
        type="button"
        onClick={() => void signOut()}
        aria-label={t("Sign out")}
        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-icon transition-colors duration-200 hover:bg-muted hover:text-foreground"
      >
        <LogOut className="size-4 rtl:rotate-180" strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}

function initials(name: string) {
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

function Index() {
  // Reading the language here re-renders the whole page on a switch.
  useLang();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const tabId: TabId = search.tab ?? "overview";
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[0];
  // The section always follows the open tab, so any link or drill into the other
  // section switches the control and highlights the right tab on its own.
  const section = tab.section;
  const sectionTabs = TABS.filter((t) => t.section === section);
  const lastTab = useRef<Record<Section, TabId>>({ analyze: "overview", plan: "forecast" });
  useEffect(() => {
    lastTab.current[section] = tabId;
  }, [section, tabId]);

  const openTab = (id: TabId) => void navigate({ search: (prev) => ({ ...prev, tab: id }), resetScroll: false });
  const openSection = (s: Section) => {
    if (s !== section) openTab(lastTab.current[s] ?? SECTIONS.find((x) => x.id === s)!.first);
  };

  const filters: Filters = {
    year: search.year,
    month: search.month,
    region: search.region,
    branch: search.branch,
    channel: search.channel,
    category: search.category,
  };
  // A hidden filter must not silently narrow the tab.
  const effective: Filters = {
    ...filters,
    channel: tab.sales ? filters.channel : undefined,
    category: tab.product ? filters.category : undefined,
    year: tab.time === false ? undefined : filters.year,
    month: tab.time === false ? undefined : filters.month,
  };

  const setFilters = (patch: Partial<Filters>) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true, resetScroll: false });

  return (
    <Tabs value={tabId} onValueChange={(v) => openTab(v as TabId)} className="min-h-screen gap-0 bg-background">
      <header className="border-b border-border bg-header">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 pb-3 sm:flex-nowrap sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-[#E9D3A8]">
              <Coffee className="size-5" strokeWidth={1.75} aria-hidden />
            </div>
            <div className="min-w-0 leading-tight">
              <h1 className="truncate font-display text-[22px] font-semibold text-foreground sm:text-[26px]">{t("Noir Cafe Analytics")}</h1>
              <div className="hidden truncate text-xs text-secondary-foreground sm:block">{t("1 Jan 2024 – 28 Nov 2026 · values in SAR")}</div>
            </div>
          </div>
          <div className="ms-auto flex shrink-0 items-center gap-2 sm:gap-3 lg:gap-4">
            <SectionSwitch value={section} onChange={openSection} />
            <LangToggle />
            <UserChip />
          </div>
        </div>
        <div className="mx-auto max-w-[1600px] px-2 sm:px-4 lg:px-6">
          <TabsList
            variant="line"
            aria-label={t(section === "analyze" ? "Analyze pages" : "Plan pages")}
            className="grid h-auto! w-full grid-cols-2 gap-0 p-0 sm:grid-cols-3 lg:flex lg:justify-start"
          >
            {sectionTabs.map((item) => (
              <TabsTrigger
                key={item.id}
                value={item.id}
                className="h-auto min-w-0 flex-none cursor-pointer rounded-none px-3 py-3 text-sm whitespace-nowrap text-secondary-foreground transition-colors duration-200 after:bottom-0! after:h-[3px]! after:rounded-full after:bg-gold! after:transition-opacity after:duration-200 hover:text-foreground data-active:font-semibold data-active:text-foreground min-[1200px]:px-[18px] min-[1200px]:py-[14px]"
              >
                <item.icon className="hidden size-4 text-gold min-[1200px]:block" strokeWidth={1.5} aria-hidden />
                <span className="truncate">{t(item.label)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
      </header>

      <div className="sticky top-0 z-30 border-b border-transparent bg-background/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-[1600px] px-4 py-3 sm:px-6 lg:px-8 lg:py-4">
          <FilterBar filters={filters} onChange={setFilters} showChannel={tab.sales} showCategory={tab.product} showTime={tab.time !== false} />
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1600px] px-4 pt-3 pb-6 sm:px-6 lg:px-8">
        <div>
          <TabsContent value="overview">{tabId === "overview" ? <OverviewTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="branches">{tabId === "branches" ? <BranchesTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="menu">{tabId === "menu" ? <MenuTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="customers">{tabId === "customers" ? <CustomersTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="operations">{tabId === "operations" ? <OperationsTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="actions">{tabId === "actions" ? <ActionsTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="forecast">{tabId === "forecast" ? <ForecastTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="rampup">{tabId === "rampup" ? <RampUpTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="basket">{tabId === "basket" ? <BasketTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="shifts">{tabId === "shifts" ? <ShiftTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="campaigns">{tabId === "campaigns" ? <CampaignsTab filters={effective} /> : null}</TabsContent>
          <TabsContent value="suppliers">{tabId === "suppliers" ? <SuppliersTab filters={effective} /> : null}</TabsContent>
        </div>
      </main>
    </Tabs>
  );
}
