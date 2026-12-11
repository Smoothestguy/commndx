import { DeciderGate } from "@/components/staffing/DeciderGate";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowUpDown, CheckCircle2, ChevronDown, ChevronLeft, Eye, Languages, Loader2, MessageSquare, Search, Send, SlidersHorizontal, Star, Users, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_INVITE_FILTERS, sendCandidateInvites, translateInvite, revealCandidatePhone, useInviteCandidates, useInviteMeta, useInviteOpenPostings, useInvitePreview,
  type InviteFilters, type InviteRow, type InviteSendResult, type InviteSort,
} from "@/hooks/useInviteCandidates";
import { DEFAULT_INVITE, HIDDEN_LABEL, INVITE_TAGS, unknownTags, type InviteLang } from "@/lib/inviteMessage";
import { TAG_WORDS, fullPhone, insertField, maskedPhone, sameFields, toFriendly, toTags } from "@/lib/inviteEditor";
import { cn } from "@/lib/utils";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Posting the screen was opened from. */
  postingId?: string | null;
  /** Or its task order, when the caller only knows that. */
  taskOrderId?: string | null;
  /** Workforce "Invite to posting": only these applicants (and the workers they became) are listed. */
  onlyApplicantIds?: string[] | null;
}

/**
 * One screen to invite candidates to a posting. The list (filters, sort, paging, who is hidden) comes from the
 * server; the browser holds list keys only and the server re-checks every person again before texting.
 * Nothing is sent without the final confirmation that shows the message and the number of people.
 */
function InviteCandidatesDialogInner({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-none flex-col gap-0 rounded-none p-0 sm:h-[92vh] sm:max-h-[92vh] sm:w-[96vw] sm:max-w-6xl sm:rounded-lg" data-testid="invite-candidates">
        {open && <Inner {...rest} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const MILES = [25, 50, 100, 250];
const SORTS: { value: InviteSort; label: string }[] = [
  { value: "best", label: "Best match" }, { value: "nearest", label: "Nearest" }, { value: "rated", label: "Highest rated" }, { value: "recent", label: "Most recent" },
];
const AVAIL: Record<string, { label: string; cls: string; dot: string }> = {
  available: { label: "Available now", cls: "border-emerald-500/50 text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
  available_soon: { label: "Available soon", cls: "border-sky-500/50 text-sky-600 dark:text-sky-400", dot: "bg-sky-500" },
  unavailable: { label: "Not available", cls: "border-muted-foreground/40 text-muted-foreground", dot: "bg-muted-foreground/60" },
  unknown: { label: "Availability unknown", cls: "border-muted-foreground/30 text-muted-foreground", dot: "border border-muted-foreground/60" },
};
const WHO_LABEL = { past_workers: "Past workers", applicants: "Applicants", bench: "Bench" } as const;
const AV_LABEL = { available: "Available now", available_soon: "Soon" } as const;
const shortDate = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "");
const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function Chip({ on, onClick, children, testId, small }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string; small?: boolean }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} data-testid={testId}
      className={cn("shrink-0 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        small ? "min-h-8" : "min-h-9", on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-muted")}>
      {children}
    </button>
  );
}
const Group = ({ label, children, stacked }: { label: string; children: React.ReactNode; stacked?: boolean }) => (
  <div className={cn("flex gap-1.5", stacked ? "flex-col" : "items-center")} role="group" aria-label={label}>
    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
    {stacked ? <div className="flex flex-wrap gap-1.5">{children}</div> : children}
  </div>
);

/** The filter groups, shared by the wide-screen rows and the phone bottom sheet. */
function FilterGroups({ filters, patch, stacked, idp }: { filters: InviteFilters; patch: (p: Partial<InviteFilters>) => void; stacked?: boolean; idp: string }) {
  return (
    <>
      <Group label="Who" stacked={stacked}>
        {(Object.keys(WHO_LABEL) as (keyof typeof WHO_LABEL)[]).map((w) => <Chip key={w} testId={`${idp}-who-${w}`} on={filters.who.includes(w)} onClick={() => patch({ who: toggleIn(filters.who, w) })}>{WHO_LABEL[w]}</Chip>)}
      </Group>
      <Group label="Distance" stacked={stacked}>
        {MILES.map((m) => <Chip key={m} testId={`${idp}-miles-${m}`} on={filters.max_miles === m} onClick={() => patch({ max_miles: filters.max_miles === m ? null : m })}>{m} mi</Chip>)}
        <Chip testId={`${idp}-miles-any`} on={filters.max_miles === null} onClick={() => patch({ max_miles: null })}>Any</Chip>
      </Group>
      <Group label="Fit" stacked={stacked}>
        <Chip testId={`${idp}-skill`} on={filters.skill} onClick={() => patch({ skill: !filters.skill })}>Skill match</Chip>
        <Chip testId={`${idp}-rating-3`} on={filters.min_rating === 3} onClick={() => patch({ min_rating: filters.min_rating === 3 ? null : 3 })}>Rating 3+</Chip>
        <Chip testId={`${idp}-rating-4`} on={filters.min_rating === 4} onClick={() => patch({ min_rating: filters.min_rating === 4 ? null : 4 })}>Rating 4+</Chip>
      </Group>
      <Group label="Availability" stacked={stacked}>
        <Chip testId={`${idp}-av-now`} on={filters.availability.includes("available")} onClick={() => patch({ availability: toggleIn(filters.availability, "available") })}>Available now</Chip>
        <Chip testId={`${idp}-av-soon`} on={filters.availability.includes("available_soon")} onClick={() => patch({ availability: toggleIn(filters.availability, "available_soon") })}>Soon</Chip>
      </Group>
      <Group label="Worked with us" stacked={stacked}>
        {[3, 6, 12].map((m) => <Chip key={m} testId={`${idp}-worked-${m}`} on={filters.worked_months === m} onClick={() => patch({ worked_months: filters.worked_months === m ? null : m })}>Last {m} mo</Chip>)}
      </Group>
      <Group label="Ready" stacked={stacked}>
        <Chip testId={`${idp}-consent`} on={filters.has_consent} onClick={() => patch({ has_consent: !filters.has_consent })}>Has text consent</Chip>
        <Chip testId={`${idp}-complete`} on={filters.profile_complete} onClick={() => patch({ profile_complete: !filters.profile_complete })}>Profile complete</Chip>
      </Group>
    </>
  );
}

/** Every filter that is on, as a removable chip. */
function activeFilters(f: InviteFilters): { key: string; label: string; clear: Partial<InviteFilters> }[] {
  return [
    ...f.who.map((w) => ({ key: `who-${w}`, label: WHO_LABEL[w], clear: { who: f.who.filter((x) => x !== w) } })),
    ...(f.max_miles != null ? [{ key: "miles", label: `${f.max_miles} mi`, clear: { max_miles: null } }] : []),
    ...(f.skill ? [{ key: "skill", label: "Skill match", clear: { skill: false } }] : []),
    ...(f.min_rating != null ? [{ key: "rating", label: `Rating ${f.min_rating}+`, clear: { min_rating: null } }] : []),
    ...f.availability.map((a) => ({ key: `av-${a}`, label: AV_LABEL[a], clear: { availability: f.availability.filter((x) => x !== a) } })),
    ...(f.worked_months != null ? [{ key: "worked", label: `Worked last ${f.worked_months} mo`, clear: { worked_months: null } }] : []),
    ...(f.has_consent ? [{ key: "consent", label: "Has text consent", clear: { has_consent: false } }] : []),
    ...(f.profile_complete ? [{ key: "complete", label: "Profile complete", clear: { profile_complete: false } }] : []),
  ];
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = setTimeout(() => setV(value), ms); return () => clearTimeout(id); }, [value, ms]);
  return v;
}

function Inner({ postingId: initialPosting, taskOrderId, onlyApplicantIds, onClose }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const { user } = useAuth();
  const { isAdmin } = useUserRole();
  const qc = useQueryClient();
  const storeKey = `invite-candidates:${user?.id ?? "anon"}`;

  // Posting: the one the screen was opened from, else the task order's newest posting, else the manager picks.
  const fromTaskOrder = useQuery({
    queryKey: ["invite-posting-of-task-order", taskOrderId], enabled: !initialPosting && !!taskOrderId,
    queryFn: async () => (await supabase.from("job_postings").select("id").eq("task_order_id", taskOrderId!).order("created_at", { ascending: false }).limit(1).maybeSingle()).data?.id ?? null,
  });
  const [pickedPosting, setPickedPosting] = useState<string | null>(initialPosting ?? null);
  const postingId = pickedPosting ?? fromTaskOrder.data ?? null;
  const postings = useInviteOpenPostings(true);
  const meta = useInviteMeta(postingId);
  const [positionId, setPositionId] = useState<string | null>(null);
  const positions = meta.data?.positions ?? [];
  const position = positionId ? positions.find((p) => p.id === positionId) ?? null : positions.length === 1 ? positions[0] : null;

  // Filters and sort are remembered per signed-in user on this device (the search text is not).
  const [filters, setFilters] = useState<InviteFilters>(() => {
    try { return { ...DEFAULT_INVITE_FILTERS, ...(JSON.parse(localStorage.getItem(storeKey) || "{}").filters ?? {}), q: "" }; } catch { return DEFAULT_INVITE_FILTERS; }
  });
  const [sort, setSort] = useState<InviteSort>(() => { try { return JSON.parse(localStorage.getItem(storeKey) || "{}").sort ?? "best"; } catch { return "best"; } });
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify({ filters: { ...filters, q: "" }, sort })); } catch { /* storage unavailable */ } }, [filters, sort, storeKey]);
  const [qInput, setQInput] = useState("");
  useEffect(() => { const id = setTimeout(() => setFilters((f) => (f.q === qInput ? f : { ...f, q: qInput })), 300); return () => clearTimeout(id); }, [qInput]);
  const patch = (p: Partial<InviteFilters>) => setFilters((f) => ({ ...f, ...p }));
  const active = activeFilters(filters);
  const resetFilters = () => { setFilters({ ...DEFAULT_INVITE_FILTERS }); setQInput(""); };
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const list = useInviteCandidates({ postingId, positionId, filters, sort, onlyApplicantIds });
  const first = list.data?.pages[0];
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const hiddenTotal = Object.values(first?.hidden ?? {}).reduce((n, v) => n + v, 0);

  // Selection: key → can this person be texted. Kept across filter changes; cleared when the posting or position changes.
  const [selected, setSelected] = useState<Map<string, boolean>>(new Map());
  useEffect(() => { setSelected(new Map()); }, [postingId, positionId]);
  const sendKeys = useMemo(() => [...selected].filter(([, ok]) => ok).map(([k]) => k), [selected]);
  const skippedKeys = useMemo(() => [...selected].filter(([, ok]) => !ok).map(([k]) => k), [selected]);
  const toggleRow = (r: InviteRow) => setSelected((prev) => { const next = new Map(prev); if (next.has(r.key)) next.delete(r.key); else next.set(r.key, r.can_text); return next; });
  const openCount = position ? position.open : positions.reduce((n, p) => n + p.open, 0);
  const [topN, setTopN] = useState<number | null>(null);
  const n = topN ?? openCount;
  const selectTop = () => setSelected(new Map((first?.keys ?? []).slice(0, Math.max(0, n)).map((k) => [k, true])));
  const selectAll = () => setSelected(new Map([...(first?.keys ?? []).map((k) => [k, true] as [string, boolean]), ...(first?.no_consent_keys ?? []).map((k) => [k, false] as [string, boolean])]));

  // Message: shown with plain words in brackets, stored with merge tags.
  const [text, setText] = useState<Record<InviteLang, string>>({ en: toFriendly(DEFAULT_INVITE.en), es: toFriendly(DEFAULT_INVITE.es) });
  const [msgLang, setMsgLang] = useState<InviteLang>("en");
  const [esStale, setEsStale] = useState(false);
  const [translating, setTranslating] = useState(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const tagged = { en: toTags(text.en).trim(), es: toTags(text.es).trim() };
  const badTags = [...unknownTags(tagged.en), ...unknownTags(tagged.es)];
  const insert = (tag: (typeof INVITE_TAGS)[number]) => {
    const el = boxRef.current;
    const r = insertField(text[msgLang], tag, el?.selectionStart ?? null, el?.selectionEnd ?? null);
    setText((t) => ({ ...t, [msgLang]: r.text }));
    if (msgLang === "en") setEsStale(true);
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(r.caret, r.caret); });
  };
  const translate = async () => {
    setTranslating(true);
    const out = await translateInvite(tagged.en);
    setTranslating(false);
    if (!out || !sameFields(out, tagged.en)) { toast.error("The translation didn't come back usable. Edit the Spanish text by hand."); return; }
    setText((t) => ({ ...t, es: toFriendly(out) })); setEsStale(false); setMsgLang("es");
  };

  // Preview: written by the same server code that sends, for the selected people (or the first person on the list).
  const firstTextable = rows.find((r) => r.can_text)?.key ?? null;
  const previewKeys = sendKeys.length ? sendKeys : firstTextable ? [firstTextable] : [];
  const debounced = useDebounced(useMemo(() => ({ en: tagged.en, es: tagged.es }), [tagged.en, tagged.es]), 450);
  const preview = useInvitePreview({
    posting_id: postingId ?? "", position_id: positionId, message_en: debounced.en, ...(debounced.es ? { message_es: debounced.es } : {}),
    keys: previewKeys, sample_key: previewKeys[0] ?? null, enabled: !!postingId && badTags.length === 0,
  });
  const pv = preview.data;
  const shown = msgLang === "es" ? pv?.sample_es ?? null : pv?.sample_en ?? null;
  const [previewOpen, setPreviewOpen] = useState(true);

  const [pane, setPane] = useState<"people" | "message">("people");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<InviteSendResult[] | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const canSend = !!postingId && meta.data?.is_open !== false && sendKeys.length > 0 && tagged.en.length > 0 && badTags.length === 0;
  // One batch id per Send click: created when the confirmation opens, so a double tap on "Send" repeats the same id
  // and the server texts nobody twice.
  const batchRef = useRef<string | null>(null);
  const sendLock = useRef(false);
  const openConfirm = () => { batchRef.current = crypto.randomUUID(); setConfirmOpen(true); };
  const doSend = async () => {
    if (!postingId || sendLock.current || !batchRef.current) return;
    sendLock.current = true;
    setSending(true);
    try {
      const out = await sendCandidateInvites({ posting_id: postingId, position_id: positionId, keys: sendKeys, batch_id: batchRef.current, message_en: tagged.en, ...(tagged.es ? { message_es: tagged.es } : {}) });
      setResults(out); setSelected(new Map());
      void qc.invalidateQueries({ queryKey: ["invite-candidates"] });
      void qc.invalidateQueries({ queryKey: ["invite-funnel", postingId] });
      void qc.invalidateQueries({ queryKey: ["quick-apply-stats", postingId] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the invites"); }
    finally { setSending(false); setConfirmOpen(false); sendLock.current = false; batchRef.current = null; }
  };

  const title = meta.data ? `${meta.data.title}${meta.data.project_name ? ` · ${meta.data.project_name}` : ""}` : "";
  const hiddenList = (
    <PopoverContent align="start" className="w-80 space-y-2 text-sm" data-testid="invite-hidden-list">
      <p className="font-medium">Always left out of this list</p>
      <ul className="space-y-1">
        {Object.entries(first?.hidden ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span>{HIDDEN_LABEL[k] ?? k}</span><span className="tabular-nums text-muted-foreground">{v}</span></li>)}
      </ul>
      <p className="text-xs text-muted-foreground">These people are removed on the server and can't be texted from this screen.</p>
    </PopoverContent>
  );
  const segmentWarning = pv && pv.over_one > 0 ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/60 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300" data-testid="msg-over" title={pv.longest ? `Longest: ${pv.longest.name}, ${pv.longest.chars} characters` : undefined}>
      <AlertTriangle className="h-3 w-3" />{pv.over_one} of {pv.count} need {pv.max_segments} texts
    </span>
  ) : null;

  return (
    <>
      {/* Header: posting and position. Short and always in view; the list scrolls under it. */}
      <header className="space-y-1.5 border-b px-3 pb-2 pt-2 pr-12 sm:space-y-2 sm:p-4 sm:pr-14" data-testid="invite-header">
        <DialogTitle className="sr-only text-lg lg:not-sr-only">Invite candidates</DialogTitle>
        <DialogDescription className="sr-only">Pick people for a job posting and text them an invite.</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={postingId ?? ""} onValueChange={(v) => { setPickedPosting(v); setPositionId(null); setTopN(null); setResults(null); }}>
            <SelectTrigger className="h-10 w-full text-left sm:w-96" aria-label="Job posting" data-testid="invite-posting"><SelectValue placeholder="Choose a job posting" /></SelectTrigger>
            <SelectContent>
              {(postings.data ?? []).map((p) => <SelectItem key={p.posting_id} value={p.posting_id}>{p.title}{p.project_name ? ` · ${p.project_name}` : ""}</SelectItem>)}
              {postingId && meta.data && !(postings.data ?? []).some((p) => p.posting_id === postingId) && <SelectItem value={postingId}>{title} (closed)</SelectItem>}
            </SelectContent>
          </Select>
          {meta.data?.is_open === false && <span className="text-sm font-medium text-destructive">This posting is closed. Reopen it to send invites.</span>}
        </div>
        {positions.length > 1 && (
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:px-0 sm:pb-1" role="tablist" aria-label="Position" data-testid="invite-positions">
            <Chip small on={positionId === null} onClick={() => { setPositionId(null); setTopN(null); }}>All positions</Chip>
            {positions.map((p) => <Chip small key={p.id} on={positionId === p.id} onClick={() => { setPositionId(p.id); setTopN(null); }}>{p.label} · {p.open} open</Chip>)}
          </div>
        )}
      </header>

      {!postingId ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">Choose a job posting to see who you can invite.</div>
      ) : results ? (
        <ResultsPanel results={results} onBack={() => setResults(null)} onClose={onClose} />
      ) : (
        <>
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px]">
            {/* People */}
            <section className={cn("flex min-h-0 min-w-0 flex-col", pane !== "people" && "hidden lg:flex")} aria-label="People">
              {/* Phone and tablet: one filter row and one count row, so the list keeps the screen. */}
              <div className="border-b px-3 py-1.5 lg:hidden" data-testid="invite-toolbar">
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="sm" variant={active.length ? "default" : "outline"} className="h-9 shrink-0 gap-1.5 px-2.5" onClick={() => setSheetOpen(true)} data-testid="invite-filters-open">
                    <SlidersHorizontal className="h-4 w-4" />Filters{active.length ? ` · ${active.length}` : ""}
                  </Button>
                  <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]" data-testid="invite-active-filters">
                    {filters.q && (
                      <button type="button" onClick={() => setQInput("")} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs" aria-label={`Clear search ${filters.q}`}>“{filters.q}”<X className="h-3 w-3" /></button>
                    )}
                    {active.map((a) => (
                      <button key={a.key} type="button" onClick={() => patch(a.clear)} className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-primary/60 bg-primary/10 px-2.5 text-xs font-medium" aria-label={`Remove filter ${a.label}`} data-testid="invite-active-filter">
                        {a.label}<X className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                  <Button type="button" size="icon" variant={searchOpen || qInput ? "secondary" : "ghost"} className="h-9 w-9 shrink-0" aria-label="Search by name" aria-expanded={searchOpen} onClick={() => setSearchOpen((o) => !o)} data-testid="invite-search-toggle"><Search className="h-4 w-4" /></Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`Sort: ${SORTS.find((x) => x.value === sort)?.label}`} data-testid="invite-sort-menu"><ArrowUpDown className="h-4 w-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as InviteSort)}>
                        {SORTS.map((x) => <DropdownMenuRadioItem key={x.value} value={x.value} className="min-h-10">{x.label}</DropdownMenuRadioItem>)}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
                {searchOpen && (
                  <div className="relative mt-1.5">
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input autoFocus value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" aria-label="Search by name" className="h-9 pl-8" data-testid="invite-search-mobile" />
                  </div>
                )}
                <div className="mt-1 flex items-center gap-1 text-xs">
                  <p className="min-w-0 flex-1 truncate tabular-nums" data-testid="invite-summary">
                    <span className="font-semibold">{first ? first.total : "…"}</span>
                    {first && <span className="text-muted-foreground"> · {first.can_text} textable</span>}
                    {hiddenTotal > 0 && <> · <Popover><PopoverTrigger asChild><button type="button" className="text-muted-foreground underline underline-offset-2" data-testid="invite-hidden-mobile">{hiddenTotal} hidden</button></PopoverTrigger>{hiddenList}</Popover></>}
                    {list.isFetching && !list.isFetchingNextPage && <Loader2 className="ml-1 inline h-3 w-3 animate-spin text-muted-foreground" aria-label="Updating" />}
                  </p>
                  <button type="button" className="min-h-8 rounded-l-md border border-r-0 px-2 font-medium disabled:opacity-50" onClick={selectTop} disabled={!first?.keys.length || n < 1} data-testid="invite-top-mobile">Top</button>
                  <Input type="number" inputMode="numeric" min={1} max={1000} value={n} onChange={(e) => setTopN(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} aria-label="How many to select" className="h-8 w-12 rounded-l-none px-1 text-center text-xs" />
                  <button type="button" className="min-h-8 rounded-md border px-2 font-medium disabled:opacity-50" onClick={selectAll} disabled={!first?.total} data-testid="invite-all-mobile">All</button>
                  <button type="button" className="min-h-8 rounded-md px-1.5 font-medium text-muted-foreground disabled:opacity-40" onClick={() => setSelected(new Map())} disabled={!selected.size}>Clear</button>
                </div>
              </div>

              {/* Wide screens: every filter on the page */}
              <div className="hidden space-y-2 border-b p-3 lg:block" data-testid="invite-filters">
                <div className="flex flex-wrap gap-x-4 gap-y-2"><FilterGroups filters={filters} patch={patch} idp="f" /></div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-40 flex-1">
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" aria-label="Search by name" className="h-10 pl-8" />
                  </div>
                  <Select value={sort} onValueChange={(v) => setSort(v as InviteSort)}>
                    <SelectTrigger className="h-10 w-40" aria-label="Sort" data-testid="invite-sort"><SelectValue /></SelectTrigger>
                    <SelectContent>{SORTS.map((x) => <SelectItem key={x.value} value={x.value}>{x.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                  <span className="font-medium" data-testid="invite-total">{first ? `${first.total} ${first.total === 1 ? "person" : "people"}` : "Loading…"}</span>
                  {first && <span className="text-muted-foreground">{first.can_text} textable</span>}
                  {hiddenTotal > 0 && (
                    <Popover>
                      <PopoverTrigger asChild><button type="button" className="text-muted-foreground underline underline-offset-2" data-testid="invite-hidden">{hiddenTotal} hidden</button></PopoverTrigger>
                      {hiddenList}
                    </Popover>
                  )}
                  {list.isFetching && !list.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Updating" />}
                  <span className="ml-auto flex items-center gap-2">
                    <Button type="button" size="sm" variant="secondary" onClick={selectTop} disabled={!first?.keys.length || n < 1} data-testid="invite-select-top">Select top</Button>
                    <Input type="number" min={1} max={1000} value={n} onChange={(e) => setTopN(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} aria-label="How many to select" className="h-9 w-20" data-testid="invite-top-n" />
                    <Button type="button" size="sm" variant="outline" onClick={selectAll} disabled={!first?.total} data-testid="invite-select-all">Select all ({first?.total ?? 0})</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Map())} disabled={!selected.size}>Clear</Button>
                  </span>
                </div>
              </div>
              {meta.data && !meta.data.has_coordinates && <p className="border-b px-3 py-1 text-xs text-amber-600 dark:text-amber-400">No map point on this job — distance is unknown.</p>}

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="invite-list">
                {list.isLoading ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : list.isError ? (
                  <p role="alert" className="p-6 text-center text-sm text-destructive">Could not load the list. <button type="button" className="underline" onClick={() => list.refetch()}>Try again</button></p>
                ) : rows.length === 0 ? (
                  <p className="p-8 text-center text-sm text-muted-foreground">Nobody matches these filters. {active.length > 0 && <button type="button" className="underline" onClick={resetFilters}>Reset filters</button>}</p>
                ) : (
                  <ul className="divide-y">
                    {rows.map((r) => <CandidateRow key={r.key} row={r} checked={selected.has(r.key)} onToggle={() => toggleRow(r)} isAdmin={!!isAdmin} />)}
                  </ul>
                )}
                {list.hasNextPage && (
                  <div className="p-3 text-center">
                    <Button type="button" variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()} data-testid="invite-more">
                      {list.isFetchingNextPage && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Show more ({rows.length} of {first?.total})
                    </Button>
                  </div>
                )}
              </div>
            </section>

            {/* Message */}
            <section className={cn("min-h-0 min-w-0 space-y-2 overflow-y-auto p-3 sm:space-y-3 sm:p-4 lg:border-l", pane !== "message" && "hidden lg:block")} aria-label="Message" data-testid="invite-message">
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5" role="tablist" aria-label="Message language">
                  <Chip small on={msgLang === "en"} onClick={() => setMsgLang("en")} testId="msg-lang-en">English</Chip>
                  <Chip small on={msgLang === "es"} onClick={() => setMsgLang("es")} testId="msg-lang-es">Spanish</Chip>
                </div>
                <Button type="button" size="sm" variant="outline" className="h-8" onClick={translate} disabled={translating || !tagged.en} data-testid="msg-translate">
                  {translating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Languages className="mr-2 h-4 w-4" />}Translate
                </Button>
              </div>
              {esStale && <p className="text-xs text-amber-600 dark:text-amber-400" data-testid="msg-es-stale">You changed the English text. Check the Spanish version or translate again.</p>}
              <Textarea ref={boxRef} maxLength={1000} value={text[msgLang]} aria-label={msgLang === "en" ? "Message in English" : "Message in Spanish"} data-testid="msg-text"
                className="h-28 min-h-0 resize-none text-sm lg:h-40"
                onChange={(e) => { setText((t) => ({ ...t, [msgLang]: e.target.value })); if (msgLang === "en") setEsStale(true); }} />
              <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0" role="group" aria-label="Insert a field" data-testid="msg-insert">
                {INVITE_TAGS.map((tg) => <button key={tg} type="button" onClick={() => insert(tg)} className="min-h-9 shrink-0 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">+ {TAG_WORDS[tg]}</button>)}
              </div>
              {badTags.length > 0 && <p role="alert" className="text-sm text-destructive">Unknown field: {badTags.join(", ")}. Use the Insert buttons.</p>}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums" data-testid="msg-count">
                {shown ? (
                  <span className={cn("font-medium", shown.segments > 1 ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-400")}>
                    {shown.chars} / {shown.unicode ? 70 : 160} · {shown.segments} {shown.segments === 1 ? "text" : "texts"}
                  </span>
                ) : <span className="text-muted-foreground">{preview.isError ? "Preview unavailable" : "Counting…"}</span>}
                {shown?.unicode && <span className="text-muted-foreground">has a special character (70 per text)</span>}
                {segmentWarning}
                {preview.isFetching && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" aria-label="Updating preview" />}
              </div>
              <div className="rounded-lg border bg-muted/30">
                <button type="button" className="flex min-h-9 w-full items-center gap-1.5 px-3 text-left text-xs font-medium text-muted-foreground" aria-expanded={previewOpen} onClick={() => setPreviewOpen((o) => !o)} data-testid="msg-preview-toggle">
                  <Eye className="h-3.5 w-3.5" /><span className="min-w-0 flex-1 truncate">Preview{shown ? ` for ${shown.name}` : ""}</span><ChevronDown className={cn("h-4 w-4 transition-transform", previewOpen && "rotate-180")} />
                </button>
                {previewOpen && (
                  <div className="space-y-1.5 px-3 pb-3">
                    <p className="whitespace-pre-wrap break-words text-sm" data-testid="msg-preview">{shown?.text ?? (msgLang === "es" && !tagged.es ? "No Spanish text: everyone gets the English version." : "…")}</p>
                    <p className="text-xs text-muted-foreground">
                      {pv && sendKeys.length > 0 ? `${pv.count} selected: ${pv.en} English${pv.es ? ` · ${pv.es} Spanish` : ""}. ` : ""}
                      Each person gets their own text with their name, position and personal link; the distance only shows for people within 25 miles of a job with its own map point.
                    </p>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Sticky footer */}
          <footer className="border-t bg-background px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2" data-testid="invite-footer">
            {skippedKeys.length > 0 && (
              <p className="mb-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground" data-testid="invite-skipped-note">
                <span>{skippedKeys.length} selected can't be texted (no consent).</span>
                <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={() => setAskOpen(true)} data-testid="invite-ask-consent">Ask the {skippedKeys.length} for text consent</button>
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="h-11 shrink-0 gap-1.5 px-3 lg:hidden" onClick={() => setPane(pane === "people" ? "message" : "people")} data-testid={`invite-pane-${pane === "people" ? "message" : "people"}`}>
                {pane === "people" ? <><MessageSquare className="h-4 w-4" />Message</> : <><Users className="h-4 w-4" />People{selected.size ? ` (${selected.size})` : ""}</>}
              </Button>
              <Button type="button" className="h-11 min-w-0 flex-1 text-base font-semibold lg:h-12 lg:min-w-44 lg:flex-none" disabled={!canSend || sending} onClick={openConfirm} data-testid="invite-send">
                <Send className="mr-2 h-4 w-4 shrink-0" /><span className="truncate">Send to {sendKeys.length}</span>
              </Button>
              <span className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex">{!selected.size ? "Select people to invite." : segmentWarning}</span>
            </div>
          </footer>

          {/* Phone: all filters in a bottom sheet with a live count */}
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetContent side="bottom" className="flex max-h-[85dvh] flex-col gap-0 rounded-t-2xl p-0 lg:hidden" data-testid="invite-filter-sheet">
              <div className="border-b px-4 py-3 pr-12">
                <SheetTitle className="text-base">Filters</SheetTitle>
                <SheetDescription className="sr-only">Narrow the list of people you can invite.</SheetDescription>
              </div>
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" aria-label="Search by name" className="h-10 pl-8" />
                </div>
                <FilterGroups filters={filters} patch={patch} stacked idp="s" />
              </div>
              <div className="flex gap-2 border-t px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                <Button type="button" variant="outline" className="h-11" onClick={resetFilters} disabled={!active.length && !qInput} data-testid="invite-filters-reset">Reset</Button>
                <Button type="button" className="h-11 flex-1 text-base font-semibold" onClick={() => setSheetOpen(false)} data-testid="invite-filters-apply">
                  {list.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Show {first?.total ?? 0} {first?.total === 1 ? "person" : "people"}
                </Button>
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={(o) => { if (!sending) setConfirmOpen(o); }}>
        <AlertDialogContent className="max-h-[90dvh] overflow-y-auto" data-testid="invite-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Send this text to {sendKeys.length} {sendKeys.length === 1 ? "person" : "people"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {title}. Each person gets one text of their own with their own link.{skippedKeys.length ? ` ${skippedKeys.length} selected without text consent will not be texted.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 text-sm">
            {pv?.sample_en && (pv.en > 0 || !pv.es) && (<>
              <p className="text-xs font-medium text-muted-foreground">English{pv.en ? ` · ${pv.en} ${pv.en === 1 ? "person" : "people"}` : ""} · example for {pv.sample_en.name}</p>
              <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-2" data-testid="invite-confirm-en">{pv.sample_en.text}</p>
            </>)}
            {pv?.sample_es && pv.es > 0 && (<>
              <p className="text-xs font-medium text-muted-foreground">Spanish · {pv.es} {pv.es === 1 ? "person" : "people"} · example for {pv.sample_es.name}</p>
              <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-2" data-testid="invite-confirm-es">{pv.sample_es.text}</p>
            </>)}
            {!pv && <p className="text-muted-foreground">{preview.isError ? "The preview could not be loaded. The texts are still written per person on the server." : "Loading the preview…"}</p>}
            {pv && pv.over_one > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{pv.over_one} of {pv.count} texts are longer than one text message ({pv.total_segments} text messages in total).</p>}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={sending || preview.isFetching} onClick={(e) => { e.preventDefault(); void doSend(); }} data-testid="invite-confirm-send">
              {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send {sendKeys.length} {sendKeys.length === 1 ? "text" : "texts"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {askOpen && <AskConsentDialog keys={skippedKeys} onClose={() => setAskOpen(false)} />}
    </>
  );
}

function CandidateRow({ row: r, checked, onToggle, isAdmin }: { row: InviteRow; checked: boolean; onToggle: () => void; isAdmin: boolean }) {
  const [phone, setPhone] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const av = AVAIL[r.availability_status] ?? AVAIL.unknown;
  const reveal = async () => {
    if (!isAdmin || phone || revealing) return;
    setRevealing(true);
    try { setPhone(fullPhone(await revealCandidatePhone(r.key))); } catch { toast.error("Could not show the number"); } finally { setRevealing(false); }
  };
  const last = r.kind === "worker"
    ? (r.last_project_name ? `${r.last_project_name}${r.last_worked_on ? ` · ${shortDate(r.last_worked_on)}` : ""}` : "No project yet")
    : (r.last_applied_on ? `Applied ${shortDate(r.last_applied_on)}` : "Applicant");
  return (
    <li className={cn("flex items-start gap-2.5 px-3 py-2 lg:gap-3 lg:py-3", !r.can_text && "bg-muted/30")} data-testid="invite-row" data-key={r.key} data-can-text={r.can_text}>
      <Checkbox checked={checked} onCheckedChange={onToggle} disabled={!r.can_text} className="mt-0.5 h-5 w-5" aria-label={`Select ${r.name}`} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-x-2">
          <span className={cn("min-w-0 truncate text-sm font-medium lg:text-base", !r.can_text && "text-muted-foreground")}>{r.name || "Unnamed"}</span>
          {r.on_bench && <span className="shrink-0 rounded-full border border-primary/50 px-1.5 text-[10px] font-semibold uppercase text-primary">Bench</span>}
          {r.rating != null && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-xs tabular-nums" aria-label={`Rated ${Number(r.rating).toFixed(1)} of 5`}>
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />{Number(r.rating).toFixed(1)}
            </span>
          )}
          <span title={r.profile_complete ? "Profile complete" : "Profile incomplete"} aria-label={r.profile_complete ? "Profile complete" : "Profile incomplete"}
            className={cn("hidden h-2 w-2 shrink-0 rounded-full lg:inline-block", r.profile_complete ? "bg-emerald-500" : "bg-amber-500")} data-testid="row-profile-dot" />
          <span className="ml-auto flex shrink-0 items-center gap-2 pl-1 text-xs tabular-nums text-muted-foreground">
            {r.miles != null && <span>{Math.round(Number(r.miles))} mi</span>}
            <span className={cn("inline-block h-2.5 w-2.5 rounded-full lg:hidden", av.dot)} role="img" aria-label={av.label} title={av.label} />
            <span className={cn("hidden rounded-full border px-1.5 text-[11px] lg:inline", av.cls)}>{av.label}</span>
          </span>
        </div>
        <p className="flex min-w-0 items-center gap-x-1.5 text-xs text-muted-foreground">
          {isAdmin ? (
            <button type="button" onClick={reveal} className="shrink-0 tabular-nums underline-offset-2 hover:underline" title="Show full number (admins)" data-testid="row-phone">
              {revealing ? "…" : phone ?? maskedPhone(r.phone_last4)}
            </button>
          ) : <span className="shrink-0 tabular-nums" data-testid="row-phone">{maskedPhone(r.phone_last4)}</span>}
          {!r.can_text
            ? <span className="truncate font-medium text-amber-600 dark:text-amber-400" data-testid="row-no-consent">· Can't text — no consent</span>
            : <span className="truncate text-[11px]">· {r.match_reason ?? last}{r.match_reason ? ` · ${last}` : ""}</span>}
          {r.invited_at && <span className="shrink-0">· Invited {new Date(r.invited_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
        </p>
      </div>
    </li>
  );
}

function ResultsPanel({ results, onBack, onClose }: { results: InviteSendResult[]; onBack: () => void; onClose: () => void }) {
  const count = (s: InviteSendResult["status"]) => results.filter((r) => r.status === s).length;
  const problems = results.filter((r) => r.status !== "sent");
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="invite-results">
      <div className="space-y-4 overflow-y-auto p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border p-3"><p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-400" data-testid="results-sent">{count("sent")}</p><p className="text-xs text-muted-foreground">Sent</p></div>
          <div className="rounded-lg border p-3"><p className="text-2xl font-semibold text-destructive">{count("failed")}</p><p className="text-xs text-muted-foreground">Failed</p></div>
          <div className="rounded-lg border p-3"><p className="text-2xl font-semibold">{count("skipped")}</p><p className="text-xs text-muted-foreground">Skipped</p></div>
        </div>
        {count("sent") > 0 && <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-500" /> Invites sent. The posting shows who opened the link and who applied.</p>}
        {problems.length > 0 && (
          <ul className="divide-y rounded-lg border text-sm">
            {problems.map((r) => (
              <li key={r.key} className="flex items-start gap-2 p-2.5">
                {r.status === "failed" ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />}
                <span><span className="font-medium">{r.name || "Unknown"}</span><span className="block text-xs text-muted-foreground">{r.status === "failed" ? "Failed" : "Skipped"}: {r.error ?? "no reason given"}</span></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className="mt-auto flex gap-2 border-t p-3">
        <Button variant="outline" className="h-11" onClick={onBack}><ChevronLeft className="mr-1 h-4 w-4" /> Back to the list</Button>
        <Button className="h-11 flex-1 sm:flex-none" onClick={onClose}>Done</Button>
      </footer>
    </div>
  );
}

/** Uses the existing text-consent request (one fixed "Reply YES" text). Preview and count first; nothing is sent on open. */
function AskConsentDialog({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const workerIds = keys.filter((k) => k.startsWith("w:")).map((k) => k.slice(2));
  const applicants = keys.length - workerIds.length;
  const [busy, setBusy] = useState(false);
  const preview = useQuery({
    queryKey: ["invite-consent-preview", workerIds.join(",")], enabled: workerIds.length > 0, retry: false, staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("recruiting-actions", { body: { action: "consent_preview", personnel_ids: workerIds } });
      if (error) throw error;
      return data as { message: string; total: number; eligible_ids: string[]; skipped: Record<string, number> };
    },
  });
  const eligible = preview.data?.eligible_ids ?? [];
  const send = async () => {
    setBusy(true);
    let sent = 0, failed = 0;
    try {
      for (let i = 0; i < eligible.length; i += 50) {
        const { data, error } = await supabase.functions.invoke("recruiting-actions", { body: { action: "consent_send", personnel_ids: eligible.slice(i, i + 50) } });
        if (error) throw error;
        sent += data?.sent ?? 0; failed += data?.failed ?? 0;
      }
      toast.success(`Consent request sent to ${sent}${failed ? ` · ${failed} failed` : ""}. They appear as textable once they reply YES.`);
      void qc.invalidateQueries({ queryKey: ["invite-candidates"] });
      onClose();
    } catch { toast.error("Could not send the consent request"); }
    finally { setBusy(false); }
  };
  return (
    <AlertDialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <AlertDialogContent data-testid="invite-consent-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Ask for text consent</AlertDialogTitle>
          <AlertDialogDescription>One fixed text asking them to reply YES. They can be invited after they agree.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2 text-sm">
          {workerIds.length === 0 ? (
            <p>None of the {keys.length} selected can be asked by text: they are applicants who never agreed to texts. Call them, or they agree the next time they apply.</p>
          ) : preview.isLoading ? (
            <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : preview.isError || !preview.data ? (
            <p role="alert" className="text-destructive">Could not load the preview.</p>
          ) : (<>
            <p className="whitespace-pre-wrap rounded-md border bg-muted/30 p-2" data-testid="consent-preview">{preview.data.message}</p>
            <p data-testid="consent-count">Will be sent to <span className="font-semibold">{eligible.length}</span> of {workerIds.length} workers.</p>
            {Object.entries(preview.data.skipped).map(([reason, c]) => <p key={reason} className="text-xs text-muted-foreground">{c} left out: {reason}</p>)}
            {applicants > 0 && <p className="text-xs text-muted-foreground">{applicants} applicants can't be asked by text (they never agreed to texts).</p>}
          </>)}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy || eligible.length === 0} onClick={(e) => { e.preventDefault(); void send(); }} data-testid="consent-send">
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Send to {eligible.length}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Admins and managers only: everyone else gets "Ask a manager" instead of the dialog. */
export function InviteCandidatesDialog(props: Props) {
  return <DeciderGate open={props.open} onOpenChange={props.onOpenChange}><InviteCandidatesDialogInner {...props} /></DeciderGate>;
}
