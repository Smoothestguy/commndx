import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { toast } from "sonner";
import { AlertTriangle, ImagePlus, Loader2, Mail, MessageSquare, Moon, X } from "lucide-react";
import { blobBase64, compressPhoto } from "@/lib/photoAttach";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { locationTimeIso } from "@/lib/manualTime";
import { reportLabel, shiftName, type ShiftOption } from "@/lib/siteText";
import { COMPANY_TEXT_E164, formatPhone } from "@/lib/emailTemplates";
import { CONFIRM, DIRECTIONS, LINK, NEXT_STEP_MAX, STAGE_LABEL, stepTextProblem, type Stage, type StepLang } from "../../../supabase/functions/_shared/nextStep";

interface Person { status?: string; shift?: "day" | "night" | null; report_at?: string | null; personnel_id: string; name: string; text: boolean; email: boolean; line: string; notes: string[]; to: string }
interface Group { key: string; stage: Stage; lang: StepLang; text: string; people: Person[] }
interface Preview { site: string; project_id?: string; zone?: string; tz?: string; shifts?: ShiftOption[]; poc?: { name: string | null; phone: string | null; problem: "missing" | "bad_phone" | null }; quiet: boolean; test_site: boolean; groups: Group[]; missing: { personnel_id: string; name: string; reason: string }[] }
interface Result { personnel_id: string; status: string; reason?: string; text?: string | null; email?: string | null }

async function call<T>(body: Record<string, unknown>, action = "next_step"): Promise<T> {
  const { data, error } = await supabase.functions.invoke("send-site-assignment-sms", { body: { action, ...body } });
  if (error) {
    let message = error.message;
    if (error instanceof FunctionsHttpError) { const raw = await error.context.text(); try { message = JSON.parse(raw).error ?? raw; } catch { message = raw; } }
    throw new Error(message);
  }
  return data as T;
}

type Lines = { directions: boolean; report: boolean; poc: boolean; confirm: boolean };
const ALL_LINES: Lines = { directions: true, report: true, poc: true, confirm: true };
const LINE_LABELS: [keyof Lines, string][] = [["directions", "Directions link"], ["report", "Report time"], ["poc", "On-site contact"], ["confirm", "Confirmation link"]];
/** Site-local "YYYY-MM-DDTHH:mm" for a date-time field. */
const localInput = (iso: string, zone: string) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const v = (k: string) => p.find((x) => x.type === k)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}T${v("hour")}:${v("minute")}`;
};

/**
 * "Send next step" (after Assign to site) and "Text site details" (from a roster): staff read the exact message each
 * person would get, may set the shift, the report time and which lines go out, edit the wording, then Send or Skip.
 * Nothing is sent on its own.
 */
export function SendNextStepDialog({ open, onOpenChange, locationId, personnelIds, source = "assign", title = "Send next step" }: {
  open: boolean; onOpenChange: (open: boolean) => void; locationId: string; personnelIds: string[]; source?: "assign" | "site_details"; title?: string }) {
  const queryClient = useQueryClient();
  const ids = useMemo(() => [...new Set(personnelIds)].sort(), [personnelIds]);
  const [shift, setShift] = useState<"own" | "day" | "night">("own");
  const [report, setReport] = useState(""); // site-local date-time typed by staff; empty = each person's own
  const [lines, setLines] = useState<Lines>(ALL_LINES);
  // "Only Day" / "Only Night": each crew gets its own message and report time. People with no shift set are left out of both.
  const [crew, setCrew] = useState<"all" | "day" | "night">("all");
  useEffect(() => { if (open) { setShift("own"); setReport(""); setLines(ALL_LINES); setCrew("all"); } }, [open, locationId]);
  const [zoneSeen, setZoneSeen] = useState("America/Chicago");
  const reportIso = report ? locationTimeIso(report.split("T")[0], report.split("T")[1] || "", zoneSeen) : null;
  const opts = useMemo(() => ({ ...(shift !== "own" ? { shift } : {}), ...(reportIso ? { report_at: reportIso } : {}), ...lines }), [shift, reportIso, lines]);
  const preview = useQuery({
    queryKey: ["next-step-preview", locationId, ids, source, opts],
    enabled: open && ids.length > 0 && !!locationId,
    staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: false, placeholderData: (prev) => prev,
    queryFn: () => call<Preview>({ mode: "preview", location_id: locationId, personnel_ids: ids, source, opts }),
  });
  useEffect(() => { if (preview.data?.zone) setZoneSeen(preview.data.zone); }, [preview.data?.zone]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Set<string>>(new Set());
  useEffect(() => { if (preview.data) setTexts(Object.fromEntries(preview.data.groups.map((g) => [g.key, g.text]))); }, [preview.data]);
  useEffect(() => { if (open) setOff(new Set()); }, [open, locationId, ids]);
  // What happened to the last Send: who got it, and who did not and why. It stays in the window until it is closed.
  const [outcome, setOutcome] = useState<{ sent: number; problems: { id: string; name: string; reason: string }[] } | null>(null);
  useEffect(() => { if (open) setOutcome(null); }, [open, locationId, ids]);

  // One photo for everyone who gets the text. It is stored privately when attached; nothing is sent until Send.
  const [photo, setPhoto] = useState<{ path: string; url: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const clearPhoto = () => setPhoto((p) => { if (p) URL.revokeObjectURL(p.url); return null; });
  useEffect(() => { if (open) { clearPhoto(); setPhotoError(null); } }, [open, locationId]);
  const attach = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null); setPhotoBusy(true);
    try {
      const blob = await compressPhoto(file);
      const { path } = await call<{ path: string }>({ location_id: locationId, data: await blobBase64(blob) }, "next_step_media");
      clearPhoto(); setPhoto({ path, url: URL.createObjectURL(blob) });
    } catch (e) { setPhotoError((e as Error).message || "The photo could not be attached."); }
    finally { setPhotoBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const data = preview.data;
  const groups = data?.groups ?? [];
  const zone = data?.zone ?? zoneSeen;
  const arrivalPeople = groups.filter((g) => g.stage === "arrival").flatMap((g) => g.people);
  const hasArrival = arrivalPeople.length > 0;
  const noShift = arrivalPeople.filter((p) => !p.shift).length;
  const defaults = [...new Set(arrivalPeople.map((p) => p.report_at).filter((d): d is string => !!d))].sort().slice(0, 3);
  const crewOn = shift === "own" ? crew : "all";
  const inCrew = (p: Person) => crewOn === "all" || p.shift === crewOn;
  const reachable = groups.flatMap((g) => g.people).filter((p) => p.text || p.email);
  const crewCount = { day: reachable.filter((p) => p.shift === "day").length, night: reachable.filter((p) => p.shift === "night").length };
  const chosen = (g: Group) => g.people.filter((p) => (p.text || p.email) && !off.has(p.personnel_id) && inCrew(p));
  const total = groups.reduce((n, g) => n + chosen(g).length, 0);
  const problems = Object.fromEntries(groups.map((g) => [g.key, chosen(g).some((p) => p.text) ? stepTextProblem(texts[g.key] ?? g.text, g.stage) : null]));
  const blocked = Object.values(problems).some(Boolean);

  const send = useMutation({
    mutationFn: () => call<{ results: Result[] }>({ mode: "send", location_id: locationId, source, opts, ...(photo ? { media_path: photo.path } : {}),
      groups: groups.filter((g) => chosen(g).length > 0).map((g) => ({ key: g.key, text: texts[g.key] ?? g.text, personnel_ids: chosen(g).map((p) => p.personnel_id) })) }),
    onSuccess: ({ results }) => {
      const nameOf = (id: string) => groups.flatMap((g) => g.people).find((p) => p.personnel_id === id)?.name ?? "Person";
      const sent = results.filter((r) => r.status === "sent");
      const rest = results.filter((r) => r.status !== "sent");
      if (sent.length) toast.success(sent.length === 1 ? `Sent to ${nameOf(sent[0].personnel_id)}${sent[0].reason ? ` — ${sent[0].reason}` : ""}` : `Sent to ${sent.length} people`);
      // Anyone who was not sent, or only partly (a failed text or email), is listed in the window with the reason.
      const problems = [
        ...rest.map((r) => ({ id: r.personnel_id, name: nameOf(r.personnel_id), reason: `${r.status === "skipped" ? "Skipped" : r.status === "changed" ? "Not sent" : "Failed"}: ${r.reason ?? "not sent"}` })),
        ...sent.filter((r) => r.text === "failed" || r.email === "failed" || r.reason).map((r) => ({ id: r.personnel_id, name: nameOf(r.personnel_id), reason: r.reason ?? (r.text === "failed" ? "Email sent, but the text failed" : "Text sent, but the email failed") })),
      ];
      setOutcome({ sent: sent.length, problems });
      // People who already got it are unticked, so pressing Send again cannot text them twice.
      if (problems.length) { setOff((s) => new Set([...s, ...sent.map((r) => r.personnel_id)])); toast.error(`${problems.length} ${problems.length === 1 ? "person needs" : "people need"} attention. See the list in the window.`); }
      for (const key of ["site-texts", "assignment-confirmations", "applications-phone", "location-assignments"]) void queryClient.invalidateQueries({ queryKey: [key] });
      if (rest.some((r) => r.status === "changed")) void preview.refetch();
      if (!problems.length) onOpenChange(false);
    },
    onError: (e: Error) => { setOutcome({ sent: 0, problems: [{ id: "all", name: "Everyone", reason: `Nothing was sent: ${e.message}` }] }); toast.error(`Nothing was sent: ${e.message}`); },
  });

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!send.isPending) onOpenChange(v); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6" data-testid="next-step-dialog">
        <DialogHeader className="text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{source === "assign" ? "The assignment is saved. " : ""}Nothing goes out unless you press Send. No clock-in link is sent. Nobody gets the street address: it stays behind each person's own directions link and phone code. People still onboarding also get their onboarding link; send their confirmation yourself once they finish. Texts come from the company line {formatPhone(COMPANY_TEXT_E164)}.</DialogDescription>
        </DialogHeader>

        {preview.isLoading && !data ? <div className="space-y-2">{[0, 1].map((k) => <Skeleton key={k} className="h-24 w-full" />)}</div>
          : preview.error && !data ? <p role="alert" className="text-sm text-destructive">The message could not be prepared. <Button variant="link" className="h-auto p-0" onClick={() => void preview.refetch()}>Retry</Button></p>
          : (
            <div className="space-y-4">
              {hasArrival && data && (
                <section aria-label="Message options" className="space-y-3 rounded-md border p-3" data-testid="site-text-options">
                  <div className="space-y-1">
                    <Label htmlFor="site-text-shift">Shift</Label>
                    <Select value={shift} onValueChange={(v) => setShift(v as typeof shift)}>
                      <SelectTrigger id="site-text-shift" className="h-11"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="own">Each person's assigned shift</SelectItem>
                        {(data.shifts ?? []).map((s) => <SelectItem key={s.key} value={s.key}>{shiftName(s)} {data.tz}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground" data-testid="shift-note">
                      {shift !== "own" ? "Saved as their shift when the message is sent."
                        : noShift > 0 && (data.shifts?.length ?? 0) > 1 ? `${noShift === arrivalPeople.length ? (noShift === 1 ? "No shift assigned yet" : "Nobody has a shift assigned yet") : `${noShift} of ${arrivalPeople.length} have no shift assigned`}: they are asked to choose their shift with the confirmation link.`
                        : "From each person's assignment."}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={report ? "site-text-report" : undefined}>Report date and time · {data.tz}</Label>
                    <p className="text-sm" data-testid="report-default">{report && reportIso ? reportLabel(Date.parse(reportIso), zone, "en") : defaults.length ? defaults.map((d) => reportLabel(Date.parse(d), zone, "en")).join(" · ") : "Not set"}
                      {!report && <span className="block text-xs text-muted-foreground">Each person's own report date, otherwise the site start date.</span>}</p>
                    {report ? (
                      <div className="flex items-end gap-2">
                        <div className="min-w-0 flex-1"><Input id="site-text-report" type="datetime-local" className="h-11" value={report} onChange={(e) => setReport(e.target.value)} /></div>
                        <Button variant="outline" className="h-11 shrink-0" onClick={() => setReport("")}>Reset</Button>
                      </div>
                    ) : <Button variant="outline" className="h-11" onClick={() => setReport(localInput(defaults[0] ?? new Date().toISOString(), zone))}>Change for this message</Button>}
                    {report && !reportIso && <p role="alert" className="text-xs text-destructive">That date and time is not valid.</p>}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3">
                    {LINE_LABELS.map(([k, label]) => (
                      <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
                        <Checkbox checked={lines[k] && !(k === "poc" && !!data.poc?.problem)} disabled={k === "poc" && !!data.poc?.problem} onCheckedChange={(v) => setLines((s) => ({ ...s, [k]: v === true }))} />{label}
                      </label>
                    ))}
                  </div>
                  {data.poc?.problem && (
                    <p role="alert" className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 p-2 text-xs" data-testid="fix-poc">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                      <span><strong>Fix POC.</strong> {data.poc.problem === "missing" ? "This site has no on-site contact." : `The on-site contact has no valid phone number (name “${data.poc.name ?? ""}”, phone “${data.poc.phone ?? ""}”).`} The contact line is left out until it is fixed.
                        {data.project_id && <> <Link className="font-medium text-primary underline" to={`/projects/${data.project_id}/locations/${locationId}`} onClick={() => onOpenChange(false)}>Open the site</Link></>}</span>
                    </p>
                  )}
                </section>
              )}
              {shift === "own" && reachable.length > 1 && (data?.shifts?.length ?? 0) > 1 && crewCount.day + crewCount.night > 0 && (
                <section aria-label="Send to" className="space-y-1" data-testid="crew-filter">
                  <div role="group" aria-label="Which crew gets this message" className="flex flex-wrap gap-2">
                    {([["all", `Everyone (${reachable.length})`], ["day", `Only Day (${crewCount.day})`], ["night", `Only Night (${crewCount.night})`]] as const).map(([value, label]) => (
                      <Button key={value} type="button" size="sm" variant={crewOn === value ? "default" : "outline"} aria-pressed={crewOn === value} className="min-h-11" disabled={value !== "all" && crewCount[value] === 0} onClick={() => setCrew(value)}>{label}</Button>))}
                  </div>
                  {crewOn !== "all" && <p className="text-xs text-muted-foreground">Only the {crewOn} crew is ticked, so they get their own report time. People with no shift set are left out.</p>}
                </section>
              )}
              {groups.length > 0 && (
                <section aria-label="Photo" className="space-y-2 rounded-md border p-3" data-testid="photo-attach">
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/heic,image/heif" className="sr-only" aria-label="Choose a photo" onChange={(e) => void attach(e.target.files?.[0])} />
                  {photo ? (
                    <div className="flex items-start gap-3">
                      <img src={photo.url} alt="Photo attached to this message" className="h-24 w-24 shrink-0 rounded-md border object-cover" data-testid="photo-thumb" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium">Photo attached</p>
                        <p className="text-xs text-muted-foreground">Sent with the text above it, the same photo for everyone. Emails do not include it.</p>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={photoBusy || send.isPending} onClick={() => fileRef.current?.click()}>Change</Button>
                          <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={photoBusy || send.isPending} onClick={clearPhoto}><X className="mr-1 h-4 w-4" />Remove photo</Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" className="h-11" disabled={photoBusy || send.isPending} onClick={() => fileRef.current?.click()}>
                        {photoBusy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-1 h-4 w-4" />}Attach photo
                      </Button>
                      <span className="text-xs text-muted-foreground">One photo or screenshot, up to 5 MB.</span>
                    </div>
                  )}
                  {photoBusy && photo && <p className="text-xs text-muted-foreground">Attaching…</p>}
                  {photoError && <p role="alert" className="text-xs text-destructive">{photoError}</p>}
                </section>
              )}
              {preview.data?.quiet && <p className="flex items-start gap-2 rounded-md border p-2 text-xs text-muted-foreground"><Moon className="mt-0.5 h-3.5 w-3.5 shrink-0" />Quiet hours at the site (9 PM–7 AM): texts are held. Send again after 7 AM.</p>}
              {preview.data?.test_site && <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">Test site: nothing can be sent from it.</p>}
              {groups.map((g) => {
                const value = texts[g.key] ?? g.text;
                const anyEmail = g.people.some((p) => p.email);
                return (
                  <section key={g.key} aria-label={STAGE_LABEL[g.stage]} className="space-y-2 rounded-md border p-3" data-testid="next-step-group">
                    <h3 className="flex flex-wrap items-center gap-2 text-sm font-medium">{STAGE_LABEL[g.stage]}<Badge variant="outline" className="text-[10px] font-normal">{g.lang === "es" ? "Español" : "English"}</Badge></h3>
                    <Textarea aria-label={`Text message (${g.lang === "es" ? "Spanish" : "English"})`} value={value} rows={g.stage === "arrival" ? 9 : 8} maxLength={NEXT_STEP_MAX} onChange={(e) => setTexts((t) => ({ ...t, [g.key]: e.target.value }))} className="text-sm" />
                    <p className="text-xs text-muted-foreground">{g.stage === "arrival" ? `${LINK} becomes each person's own directions link and ${CONFIRM} their confirmation link.` : `${DIRECTIONS} becomes each person's own directions link and ${LINK} their onboarding link. The street address is never in the text.`} {value.length}/{NEXT_STEP_MAX}{value !== g.text && <Button variant="link" className="ml-2 h-auto p-0 text-xs" onClick={() => setTexts((t) => ({ ...t, [g.key]: g.text }))}>Reset wording</Button>}</p>
                    {problems[g.key] && <p role="alert" className="text-xs text-destructive">{problems[g.key]}</p>}
                    {anyEmail && <p className="text-xs text-muted-foreground">The email uses the wording saved in Settings → Emails ({g.stage === "onboarding" ? "Onboarding link" : "Booked on a site"}).</p>}
                    <ul className="space-y-1">
                      {g.people.map((p) => {
                        const can = (p.text || p.email) && inCrew(p);
                        return (
                          <li key={p.personnel_id}>
                            <label className="flex min-h-11 items-start gap-2 text-sm">
                              <Checkbox className="mt-1" disabled={!can} checked={can && !off.has(p.personnel_id)} aria-label={`Send to ${p.name}`}
                                onCheckedChange={(v) => setOff((s) => { const n = new Set(s); if (v === true) n.delete(p.personnel_id); else n.add(p.personnel_id); return n; })} />
                              <span className="min-w-0 flex-1">
                                <span className="block break-words font-medium">{p.name}{p.status && <Badge variant="outline" className="ml-2 text-[10px] font-normal" data-testid="roster-status">{p.status}</Badge>}</span>
                                <span className={`flex flex-wrap items-center gap-1 text-xs ${can ? "text-muted-foreground" : "text-destructive"}`} data-testid="channel-line">
                                  {p.text && <MessageSquare className="h-3 w-3" />}{p.email && <Mail className="h-3 w-3" />}{p.line}{p.to ? ` · ${p.to}` : ""}
                                </span>
                                {can && p.notes.length > 0 && <span className="block text-xs text-muted-foreground">Not used: {p.notes.join("; ")}</span>}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              {(preview.data?.missing.length ?? 0) > 0 && <p className="rounded-md border p-2 text-xs text-muted-foreground" data-testid="skipped-people">Skipped: {preview.data!.missing.map((m) => `${m.name} (${m.reason})`).join(", ")}.</p>}
              {groups.length === 0 && !preview.data?.missing.length && <p className="text-sm text-muted-foreground">There is no one to message.</p>}
            </div>
          )}

        {outcome && outcome.problems.length > 0 && (
          <div role="alert" className="space-y-1 rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm" data-testid="send-outcome">
            <p className="font-medium">{outcome.sent > 0 ? `Sent to ${outcome.sent}. ` : ""}{outcome.problems.length === 1 ? "1 person was not fully sent:" : `${outcome.problems.length} people were not fully sent:`}</p>
            <ul className="space-y-1">{outcome.problems.map((p) => <li key={p.id} className="break-words"><span className="font-medium">{p.name}</span> · {p.reason}</li>)}</ul>
            {outcome.sent > 0 && <p className="text-xs text-muted-foreground">Those who got it are unticked, so Send will not text them again.</p>}
          </div>
        )}
        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="h-11 flex-1 sm:h-10" disabled={send.isPending} onClick={() => onOpenChange(false)}>{outcome ? "Close" : "Skip"}</Button>
          <Button className="h-11 flex-1 sm:h-10" disabled={!total || blocked || photoBusy || send.isPending || preview.isFetching || !!preview.data?.test_site} onClick={() => send.mutate()}>
            {send.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Send{total > 1 ? ` (${total})` : ""}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
