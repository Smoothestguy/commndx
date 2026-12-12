import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { APPLIED, LANG, ONBOARDING, PHOTO, SEX, SORTS, YES_NO, type ActiveChip, type ApplicantFilters, type ApplicantListPrefs, type ApplicantSort } from "@/lib/applicantSortFilter";
import { cn } from "@/lib/utils";

interface Props { prefs: ApplicantListPrefs; onChange: (next: ApplicantListPrefs) => void; onReset: () => void; count: number; states: string[]; siteSelected: boolean }

const PILL = "min-h-11 rounded-full border px-3 text-sm sm:min-h-8 sm:text-xs";
const on = (active: boolean) => cn(PILL, active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted");

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return <fieldset className="space-y-1.5"><legend className="text-xs font-medium text-muted-foreground">{title}</legend><div className="flex flex-wrap gap-1.5">{children}</div></fieldset>;
}

function Panel({ prefs, onChange, states, siteSelected }: Omit<Props, "count" | "onReset">) {
  const f = prefs.filters;
  const set = (patch: Partial<ApplicantFilters>) => onChange({ ...prefs, filters: { ...f, ...patch } });
  const many = (key: "sex" | "states" | "lang" | "onboarding", v: string) => set({ [key]: f[key].includes(v) ? f[key].filter((x) => x !== v) : [...f[key], v] } as Partial<ApplicantFilters>);
  const one = (key: "photo" | "returning" | "sizes" | "assigned", v: string) => set({ [key]: f[key] === v ? "" : v } as Partial<ApplicantFilters>);
  const pills = (key: "sex" | "lang" | "onboarding", list: { value: string; label: string }[]) => list.map((o) => <button key={o.value} type="button" aria-pressed={f[key].includes(o.value)} className={on(f[key].includes(o.value))} onClick={() => many(key, o.value)}>{o.label}</button>);
  const pick = (key: "photo" | "returning" | "sizes" | "assigned", list: { value: string; label: string }[]) => list.map((o) => <button key={o.value} type="button" aria-pressed={f[key] === o.value} className={on(f[key] === o.value)} onClick={() => one(key, o.value)}>{o.label}</button>);
  // A state chosen earlier stays offered even when nobody in the current list is from there.
  const stateList = [...new Set([...states, ...f.states])].sort();
  return (
    <div className="space-y-4" data-testid="sort-filter-panel">
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted-foreground">Sort</legend>
        <div role="radiogroup" aria-label="Sort" className="grid grid-cols-2 gap-1.5">
          {SORTS.map((s) => {
            const disabled = s.value === "closest" && !siteSelected;
            return <button key={s.value} type="button" role="radio" aria-checked={prefs.sort === s.value && !disabled} disabled={disabled} title={disabled ? "Pick a site first" : undefined}
              className={cn(on(prefs.sort === s.value && !disabled), "rounded-md text-left disabled:opacity-50")} onClick={() => onChange({ ...prefs, sort: s.value as ApplicantSort })}>{s.label}{disabled && <span className="block text-[10px] font-normal">Pick a site first</span>}</button>;
          })}
        </div>
      </fieldset>
      <Group title="Sex">{pills("sex", SEX)}</Group>
      <Group title="Photo">{pick("photo", PHOTO)}</Group>
      <Group title="Returning applicant">{pick("returning", YES_NO)}</Group>
      <Group title="Sizes on file">{pick("sizes", YES_NO)}</Group>
      <Group title="State">{stateList.length ? stateList.map((s) => <button key={s} type="button" aria-pressed={f.states.includes(s)} className={on(f.states.includes(s))} onClick={() => many("states", s)}>{s}</button>) : <span className="text-xs text-muted-foreground">No states in this list.</span>}</Group>
      <Group title="Applied">
        {APPLIED.map((o) => <button key={o.value} type="button" aria-pressed={f.applied === o.value} className={on(f.applied === o.value)} onClick={() => set(f.applied === o.value ? { applied: "", from: "", to: "" } : { applied: o.value as ApplicantFilters["applied"], from: "", to: "" })}>{o.label}</button>)}
        {f.applied === "custom" && (
          <div className="flex w-full items-center gap-2 pt-1">
            <Input type="date" aria-label="Applied from" value={f.from} max={f.to || undefined} onChange={(e) => set({ from: e.target.value })} className="h-11 sm:h-8" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" aria-label="Applied to" value={f.to} min={f.from || undefined} onChange={(e) => set({ to: e.target.value })} className="h-11 sm:h-8" />
          </div>
        )}
      </Group>
      <Group title="Language">{pills("lang", LANG)}</Group>
      <Group title="Onboarding">{pills("onboarding", ONBOARDING)}</Group>
      <Group title="Assigned to a site">{pick("assigned", YES_NO)}</Group>
    </div>
  );
}

/** One "Sort & filter" button: a bottom sheet on a phone, a popover on wider screens. Choices apply as they are made. */
export function SortFilterControl({ prefs, onChange, onReset, count, states, siteSelected }: Props) {
  const phone = useIsMobile();
  const [open, setOpen] = useState(false);
  const trigger = (
    <Button type="button" variant={count ? "secondary" : "outline"} className={cn("shrink-0 gap-1.5", phone ? "h-11 rounded-full px-3" : "h-8 text-xs")} data-testid="sort-filter-button">
      <SlidersHorizontal className="h-4 w-4" aria-hidden />Sort &amp; filter{count > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground" data-testid="sort-filter-count">{count}</span>}
    </Button>
  );
  const reset = <button type="button" className="text-sm text-primary underline underline-offset-2 disabled:text-muted-foreground disabled:no-underline" disabled={!count} onClick={onReset} data-testid="sort-filter-reset">Reset</button>;
  const panel = <Panel prefs={prefs} onChange={onChange} states={states} siteSelected={siteSelected} />;
  if (phone) {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent side="bottom" className="flex max-h-[85vh] flex-col rounded-t-2xl p-0">
          <SheetHeader className="flex-row items-center justify-between space-y-0 border-b px-4 py-3 pr-12 text-left"><SheetTitle className="text-base">Sort &amp; filter</SheetTitle>{reset}<SheetDescription className="sr-only">Sort the applicants and narrow the list. Choices apply right away.</SheetDescription></SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{panel}</div>
          <div className="border-t p-3"><Button type="button" className="h-11 w-full" onClick={() => setOpen(false)}>Show results</Button></div>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {/* Never taller than the room left above or below the button, so every choice stays reachable by scrolling inside. */}
      <PopoverContent align="start" collisionPadding={12} className="max-h-[min(70vh,var(--radix-popover-content-available-height))] w-[420px] overflow-y-auto p-4">
        <div className="mb-3 flex items-center justify-between"><p className="text-sm font-semibold">Sort &amp; filter</p>{reset}</div>
        {panel}
      </PopoverContent>
    </Popover>
  );
}

/** The active choices as removable chips, with Reset. Renders nothing when everything is at its default. */
export function SortFilterChips({ chips, prefs, onChange, onReset, className }: { chips: ActiveChip[]; prefs: ApplicantListPrefs; onChange: (next: ApplicantListPrefs) => void; onReset: () => void; className?: string }) {
  if (!chips.length) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} data-testid="sort-filter-chips">
      {chips.map((c) => (
        <button key={c.key} type="button" aria-label={`Remove ${c.label}`} onClick={() => onChange(c.remove(prefs))} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-primary/40 bg-primary/10 py-0.5 pl-2.5 pr-1.5 text-xs">
          {c.label}<X className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        </button>
      ))}
      <button type="button" className="ml-1 text-xs text-primary underline underline-offset-2" onClick={onReset}>Reset</button>
    </div>
  );
}
