import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronLeft, Eye, Languages, Loader2, MessageSquare, Search, Send, Star, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_INVITE_FILTERS, sendCandidateInvites, translateInvite, revealCandidatePhone, useInviteCandidates, useInviteMeta, useInviteOpenPostings,
  type InviteFilters, type InviteRow, type InviteSendResult, type InviteSort,
} from "@/hooks/useInviteCandidates";
import { DEFAULT_INVITE, HIDDEN_LABEL, INVITE_TAGS, payText, renderInvite, smsSegments, startText, unknownTags, type InviteLang } from "@/lib/inviteMessage";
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
export function InviteCandidatesDialog({ open, onOpenChange, ...rest }: Props) {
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
const AVAIL: Record<string, { label: string; cls: string }> = {
  available: { label: "Available now", cls: "border-emerald-500/50 text-emerald-600 dark:text-emerald-400" },
  available_soon: { label: "Available soon", cls: "border-sky-500/50 text-sky-600 dark:text-sky-400" },
  unavailable: { label: "Not available", cls: "border-muted-foreground/40 text-muted-foreground" },
  unknown: { label: "Availability unknown", cls: "border-muted-foreground/30 text-muted-foreground" },
};
const shortDate = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "");

function Chip({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} data-testid={testId}
      className={cn("min-h-9 shrink-0 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-muted")}>
      {children}
    </button>
  );
}
const Group = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-1.5" role="group" aria-label={label}>
    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
    {children}
  </div>
);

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
  const toggleIn = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const list = useInviteCandidates({ postingId, positionId, filters, sort, onlyApplicantIds });
  const first = list.data?.pages[0];
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const hiddenTotal = Object.values(first?.hidden ?? {}).reduce((n, v) => n + v, 0);

  // Selection: key → can this person be texted. Kept across filter changes; cleared when the posting or position changes.
  const [selected, setSelected] = useState<Map<string, boolean>>(new Map());
  useEffect(() => { setSelected(new Map()); }, [postingId, positionId]);
  const sendKeys = [...selected].filter(([, ok]) => ok).map(([k]) => k);
  const skippedKeys = [...selected].filter(([, ok]) => !ok).map(([k]) => k);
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
  const tagged = { en: toTags(text.en), es: toTags(text.es) };
  const badTags = [...unknownTags(tagged.en), ...unknownTags(tagged.es)];
  const sample = rows.find((r) => selected.get(r.key)) ?? rows.find((r) => r.can_text) ?? null;
  const previewLang: InviteLang = msgLang;
  const values = (lang: InviteLang) => ({
    first_name: sample?.first_name || "Alex", project: meta.data?.project_name ?? meta.data?.title ?? "", position: position?.label ?? meta.data?.title ?? "",
    pay: payText(position?.pay), start_date: startText(meta.data?.start_at, lang), location: meta.data?.location ?? "", link: "fairfieldrg.com/apply/...",
  });
  const preview = renderInvite(tagged[previewLang], values(previewLang));
  const seg = smsSegments(preview);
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

  const [pane, setPane] = useState<"people" | "message">("people");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [results, setResults] = useState<InviteSendResult[] | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const canSend = !!postingId && meta.data?.is_open !== false && sendKeys.length > 0 && tagged.en.trim().length > 0 && badTags.length === 0;
  const doSend = async () => {
    if (!postingId) return;
    setSending(true);
    try {
      const out = await sendCandidateInvites({ posting_id: postingId, position_id: positionId, keys: sendKeys, message_en: tagged.en.trim(), ...(tagged.es.trim() ? { message_es: tagged.es.trim() } : {}) });
      setResults(out); setSelected(new Map());
      void qc.invalidateQueries({ queryKey: ["invite-candidates"] });
      void qc.invalidateQueries({ queryKey: ["invite-funnel", postingId] });
      void qc.invalidateQueries({ queryKey: ["quick-apply-stats", postingId] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not send the invites"); }
    finally { setSending(false); setConfirmOpen(false); }
  };

  const title = meta.data ? `${meta.data.title}${meta.data.project_name ? ` · ${meta.data.project_name}` : ""}` : "";

  return (
    <>
      {/* Header: posting and position */}
      <header className="space-y-2 border-b p-3 pr-12 sm:p-4 sm:pr-14">
        <DialogTitle className="text-lg">Invite candidates</DialogTitle>
        <DialogDescription className="sr-only">Pick people for a job posting and text them an invite.</DialogDescription>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={postingId ?? ""} onValueChange={(v) => { setPickedPosting(v); setPositionId(null); setTopN(null); setResults(null); }}>
            <SelectTrigger className="h-10 w-full sm:w-96" aria-label="Job posting" data-testid="invite-posting"><SelectValue placeholder="Choose a job posting" /></SelectTrigger>
            <SelectContent>
              {(postings.data ?? []).map((p) => <SelectItem key={p.posting_id} value={p.posting_id}>{p.title}{p.project_name ? ` · ${p.project_name}` : ""}</SelectItem>)}
              {postingId && meta.data && !(postings.data ?? []).some((p) => p.posting_id === postingId) && <SelectItem value={postingId}>{title} (closed)</SelectItem>}
            </SelectContent>
          </Select>
          {meta.data?.is_open === false && <span className="text-sm font-medium text-destructive">This posting is closed. Reopen it to send invites.</span>}
        </div>
        {positions.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Position" data-testid="invite-positions">
            <Chip on={positionId === null} onClick={() => { setPositionId(null); setTopN(null); }}>All positions</Chip>
            {positions.map((p) => <Chip key={p.id} on={positionId === p.id} onClick={() => { setPositionId(p.id); setTopN(null); }}>{p.label} · {p.open} open</Chip>)}
          </div>
        )}
      </header>

      {!postingId ? (
        <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">Choose a job posting to see who you can invite.</div>
      ) : results ? (
        <ResultsPanel results={results} onBack={() => setResults(null)} onClose={onClose} />
      ) : (
        <>
          {/* Mobile switch between the two panes; on wide screens both are visible */}
          <div className="flex border-b lg:hidden" role="tablist" aria-label="View">
            {(["people", "message"] as const).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={pane === p} onClick={() => setPane(p)} data-testid={`invite-pane-${p}`}
                className={cn("flex min-h-11 flex-1 items-center justify-center gap-2 text-sm font-medium", pane === p ? "border-b-2 border-primary" : "text-muted-foreground")}>
                {p === "people" ? <><Users className="h-4 w-4" /> People{selected.size ? ` (${selected.size})` : ""}</> : <><MessageSquare className="h-4 w-4" /> Message</>}
              </button>
            ))}
          </div>

          <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_400px]">
            {/* People */}
            <section className={cn("flex min-h-0 flex-col", pane !== "people" && "hidden lg:flex")} aria-label="People">
              <div className="space-y-2 border-b p-3" data-testid="invite-filters">
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  <Group label="Who">
                    <Chip testId="f-who-past_workers" on={filters.who.includes("past_workers")} onClick={() => patch({ who: toggleIn(filters.who, "past_workers") })}>Past workers</Chip>
                    <Chip testId="f-who-applicants" on={filters.who.includes("applicants")} onClick={() => patch({ who: toggleIn(filters.who, "applicants") })}>Applicants</Chip>
                    <Chip testId="f-who-bench" on={filters.who.includes("bench")} onClick={() => patch({ who: toggleIn(filters.who, "bench") })}>Bench</Chip>
                  </Group>
                  <Group label="Distance">
                    {MILES.map((m) => <Chip key={m} testId={`f-miles-${m}`} on={filters.max_miles === m} onClick={() => patch({ max_miles: filters.max_miles === m ? null : m })}>{m} mi</Chip>)}
                    <Chip testId="f-miles-any" on={filters.max_miles === null} onClick={() => patch({ max_miles: null })}>Any</Chip>
                  </Group>
                  <Group label="Fit">
                    <Chip testId="f-skill" on={filters.skill} onClick={() => patch({ skill: !filters.skill })}>Skill match</Chip>
                    <Chip testId="f-rating-3" on={filters.min_rating === 3} onClick={() => patch({ min_rating: filters.min_rating === 3 ? null : 3 })}>Rating 3+</Chip>
                    <Chip testId="f-rating-4" on={filters.min_rating === 4} onClick={() => patch({ min_rating: filters.min_rating === 4 ? null : 4 })}>Rating 4+</Chip>
                  </Group>
                  <Group label="Availability">
                    <Chip testId="f-av-now" on={filters.availability.includes("available")} onClick={() => patch({ availability: toggleIn(filters.availability, "available") })}>Available now</Chip>
                    <Chip testId="f-av-soon" on={filters.availability.includes("available_soon")} onClick={() => patch({ availability: toggleIn(filters.availability, "available_soon") })}>Soon</Chip>
                  </Group>
                  <Group label="Worked with us">
                    {[3, 6, 12].map((m) => <Chip key={m} testId={`f-worked-${m}`} on={filters.worked_months === m} onClick={() => patch({ worked_months: filters.worked_months === m ? null : m })}>Last {m} mo</Chip>)}
                  </Group>
                  <Group label="Ready">
                    <Chip testId="f-consent" on={filters.has_consent} onClick={() => patch({ has_consent: !filters.has_consent })}>Has text consent</Chip>
                    <Chip testId="f-complete" on={filters.profile_complete} onClick={() => patch({ profile_complete: !filters.profile_complete })}>Profile complete</Chip>
                  </Group>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-40 flex-1">
                    <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Search by name" aria-label="Search by name" className="h-10 pl-8" />
                  </div>
                  <Select value={sort} onValueChange={(v) => setSort(v as InviteSort)}>
                    <SelectTrigger className="h-10 w-40" aria-label="Sort" data-testid="invite-sort"><SelectValue /></SelectTrigger>
                    <SelectContent>{SORTS.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
                  <span className="font-medium" data-testid="invite-total">{first ? `${first.total} ${first.total === 1 ? "person" : "people"}` : "Loading…"}</span>
                  {first && first.total - first.can_text > 0 && <span className="text-muted-foreground">{first.total - first.can_text} can't be texted</span>}
                  {hiddenTotal > 0 && (
                    <Popover>
                      <PopoverTrigger asChild><button type="button" className="text-muted-foreground underline underline-offset-2" data-testid="invite-hidden">{hiddenTotal} hidden</button></PopoverTrigger>
                      <PopoverContent align="start" className="w-80 space-y-2 text-sm" data-testid="invite-hidden-list">
                        <p className="font-medium">Always left out of this list</p>
                        <ul className="space-y-1">
                          {Object.entries(first?.hidden ?? {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k} className="flex justify-between gap-3"><span>{HIDDEN_LABEL[k] ?? k}</span><span className="tabular-nums text-muted-foreground">{v}</span></li>)}
                        </ul>
                        <p className="text-xs text-muted-foreground">These people are removed on the server and can't be texted from this screen.</p>
                      </PopoverContent>
                    </Popover>
                  )}
                  {list.isFetching && !list.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Updating" />}
                  {!meta.data?.has_coordinates && meta.data && <span className="text-xs text-amber-600 dark:text-amber-400">No map point on this job — distance is unknown.</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={selectTop} disabled={!first?.keys.length || n < 1} data-testid="invite-select-top">Select top</Button>
                  <Input type="number" min={1} max={1000} value={n} onChange={(e) => setTopN(Math.max(0, Math.min(1000, Number(e.target.value) || 0)))} aria-label="How many to select" className="h-9 w-20" data-testid="invite-top-n" />
                  <Button type="button" size="sm" variant="outline" onClick={selectAll} disabled={!first?.total} data-testid="invite-select-all">Select all ({first?.total ?? 0})</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Map())} disabled={!selected.size}>Clear</Button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto" data-testid="invite-list">
                {list.isLoading ? (
                  <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                ) : list.isError ? (
                  <p role="alert" className="p-6 text-center text-sm text-destructive">Could not load the list. <button type="button" className="underline" onClick={() => list.refetch()}>Try again</button></p>
                ) : rows.length === 0 ? (
                  <p className="p-8 text-center text-sm text-muted-foreground">Nobody matches these filters. Remove a filter to see more people.</p>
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
            <section className={cn("min-h-0 space-y-3 overflow-y-auto border-l p-3 sm:p-4", pane !== "message" && "hidden lg:block")} aria-label="Message" data-testid="invite-message">
              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1.5" role="tablist" aria-label="Message language">
                  <Chip on={msgLang === "en"} onClick={() => setMsgLang("en")} testId="msg-lang-en">English</Chip>
                  <Chip on={msgLang === "es"} onClick={() => setMsgLang("es")} testId="msg-lang-es">Spanish</Chip>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={translate} disabled={translating || !tagged.en.trim()} data-testid="msg-translate">
                  {translating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Languages className="mr-2 h-4 w-4" />}Translate to Spanish
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">People whose language is Spanish get the Spanish version; everyone else gets English.</p>
              {esStale && <p className="text-xs text-amber-600 dark:text-amber-400" data-testid="msg-es-stale">You changed the English text. Check the Spanish version or translate again.</p>}
              <Textarea ref={boxRef} rows={6} maxLength={1000} value={text[msgLang]} aria-label={msgLang === "en" ? "Message in English" : "Message in Spanish"} data-testid="msg-text"
                onChange={(e) => { setText((t) => ({ ...t, [msgLang]: e.target.value })); if (msgLang === "en") setEsStale(true); }} />
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Insert</p>
                <div className="flex flex-wrap gap-1.5" data-testid="msg-insert">
                  {INVITE_TAGS.map((tg) => <button key={tg} type="button" onClick={() => insert(tg)} className="min-h-9 rounded-md border px-2.5 text-xs font-medium hover:bg-muted">{TAG_WORDS[tg]}</button>)}
                </div>
              </div>
              {badTags.length > 0 && <p role="alert" className="text-sm text-destructive">Unknown field: {badTags.join(", ")}. Use the Insert buttons.</p>}
              <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><Eye className="h-3.5 w-3.5" /> Preview{sample ? ` for ${sample.name}` : " (sample)"}</p>
                <p className="whitespace-pre-wrap break-words text-sm" data-testid="msg-preview">{preview}</p>
                <p className="text-xs tabular-nums text-muted-foreground" data-testid="msg-count">
                  {seg.chars} characters · {seg.segments} text {seg.segments === 1 ? "segment" : "segments"}{seg.unicode ? " (accents or emoji shorten each segment to 70)" : ""} · each person gets their own link
                </p>
              </div>
            </section>
          </div>

          {/* Sticky footer */}
          <footer className="flex flex-wrap items-center gap-2 border-t bg-background p-3" data-testid="invite-footer">
            <Button type="button" size="lg" className="h-12 min-w-44 flex-1 text-base font-semibold sm:flex-none" disabled={!canSend || sending} onClick={() => setConfirmOpen(true)} data-testid="invite-send">
              <Send className="mr-2 h-4 w-4" />Send to {sendKeys.length}{skippedKeys.length ? ` · ${skippedKeys.length} skipped (no consent)` : ""}
            </Button>
            {skippedKeys.length > 0 && (
              <Button type="button" size="lg" variant="outline" className="h-12" onClick={() => setAskOpen(true)} data-testid="invite-ask-consent">Ask the {skippedKeys.length} for text consent</Button>
            )}
            {!selected.size && <span className="text-sm text-muted-foreground">Select people to invite.</span>}
          </footer>
        </>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={(o) => { if (!sending) setConfirmOpen(o); }}>
        <AlertDialogContent data-testid="invite-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Send this text to {sendKeys.length} {sendKeys.length === 1 ? "person" : "people"}?</AlertDialogTitle>
            <AlertDialogDescription>
              {title}. Each person gets their own link.{skippedKeys.length ? ` ${skippedKeys.length} selected without text consent will not be texted.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 text-sm">
            <p className="text-xs font-medium text-muted-foreground">English</p>
            <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-2" data-testid="invite-confirm-en">{renderInvite(tagged.en, values("en"))}</p>
            {tagged.es.trim() && (<>
              <p className="text-xs font-medium text-muted-foreground">Spanish (for people whose language is Spanish)</p>
              <p className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-2" data-testid="invite-confirm-es">{renderInvite(tagged.es, values("es"))}</p>
            </>)}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={sending} onClick={(e) => { e.preventDefault(); void doSend(); }} data-testid="invite-confirm-send">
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
    <li className={cn("flex gap-3 p-3", !r.can_text && "bg-muted/30")} data-testid="invite-row" data-key={r.key} data-can-text={r.can_text}>
      <Checkbox checked={checked} onCheckedChange={onToggle} disabled={!r.can_text} className="mt-1 h-5 w-5" aria-label={`Select ${r.name}`} />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("font-medium", !r.can_text && "text-muted-foreground")}>{r.name || "Unnamed"}</span>
          <span title={r.profile_complete ? "Profile complete" : "Profile incomplete"} aria-label={r.profile_complete ? "Profile complete" : "Profile incomplete"}
            className={cn("inline-block h-2 w-2 rounded-full", r.profile_complete ? "bg-emerald-500" : "bg-amber-500")} data-testid="row-profile-dot" />
          {r.on_bench && <span className="rounded-full border border-primary/50 px-1.5 text-[10px] font-semibold uppercase text-primary">Bench</span>}
          {r.rating != null && (
            <span className="inline-flex items-center gap-0.5 text-xs" aria-label={`Rated ${Number(r.rating).toFixed(1)} of 5`}>
              {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn("h-3 w-3", i <= Math.round(Number(r.rating)) ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />)}
            </span>
          )}
          {r.miles != null && <span className="text-xs tabular-nums text-muted-foreground">{Math.round(Number(r.miles))} mi</span>}
          <span className={cn("rounded-full border px-1.5 text-[11px]", av.cls)}>{av.label}</span>
        </div>
        <p className="truncate text-xs text-muted-foreground">{last}{r.match_reason ? ` · ${r.match_reason}` : ""}</p>
        <div className="flex flex-wrap items-center gap-x-3 text-xs">
          {isAdmin ? (
            <button type="button" onClick={reveal} className="tabular-nums text-muted-foreground underline-offset-2 hover:underline" title="Show full number (admins)" data-testid="row-phone">
              {revealing ? "…" : phone ?? maskedPhone(r.phone_last4)}
            </button>
          ) : <span className="tabular-nums text-muted-foreground" data-testid="row-phone">{maskedPhone(r.phone_last4)}</span>}
          {!r.can_text && <span className="font-medium text-amber-600 dark:text-amber-400" data-testid="row-no-consent">Can't text — no consent</span>}
          {r.invited_at && <span className="text-muted-foreground">Invited {new Date(r.invited_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
        </div>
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
