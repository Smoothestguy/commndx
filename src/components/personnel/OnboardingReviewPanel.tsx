import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { Download, ExternalLink, Eye, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PersonnelAvatar } from "@/components/personnel/PersonnelAvatar";
import { AgencyBadge } from "@/components/personnel/AgencyBadge";
import { getDocumentTypeLabel } from "@/integrations/supabase/hooks/usePersonnelDocuments";
import { useReviewDocLinks } from "@/integrations/supabase/hooks/useOnboardingReview";
import { maskAccount, maskSsn } from "@/lib/sensitivePersonnelData";
import { formatLocalDate } from "@/lib/dateUtils";
import {
  FLAG_LABEL, completionUpdates, formFor, verificationLabel,
  type I9Form, type ReviewDoc, type ReviewFlag, type ReviewW9, type ReviewWorker,
} from "@/lib/onboardingReview";

const WORK_AUTH: [string, string][] = [["citizen", "U.S. citizen"], ["permanent_resident", "Permanent resident"], ["work_visa", "Work visa"], ["ead", "EAD"], ["other", "Other"]];
const EVERIFY: [string, string][] = [["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"], ["expired", "Expired"], ["not_required", "Not required"]];
const day = (v: string | null | undefined) => (v ? format(new Date(v), "MMM d, yyyy") : null);
const words = (v: string | null | undefined) => (v ? v.replace(/_/g, " ") : null);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-2"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>{children}</section>;
}
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="truncate text-sm">{value || "—"}</p></div>;
}

function Documents({ worker, docs }: { worker: ReviewWorker; docs: ReviewDoc[] }) {
  const links = useReviewDocLinks(worker.id, docs);
  const [busy, setBusy] = useState<string | null>(null);
  const download = async (d: ReviewDoc) => {
    const url = links.data?.[d.id];
    if (!url) return;
    setBusy(d.id);
    try {
      const blob = await (await fetch(url)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href; a.download = d.file_name; document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(href);
    } catch { toast.error("The file could not be downloaded. Try again."); }
    finally { setBusy(null); }
  };
  if (!docs.length) return <p className="text-sm text-muted-foreground">No documents uploaded.</p>;
  return (
    <ul className="space-y-2">
      {docs.map((d) => {
        const url = links.data?.[d.id] ?? null;
        const image = (d.file_type ?? "").startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(d.file_path);
        return (
          <li key={d.id} className="flex items-center gap-3 rounded-md border p-2">
            <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
              {image && url ? <img src={url} alt={getDocumentTypeLabel(d.document_type)} loading="lazy" decoding="async" className="h-full w-full object-cover" /> : <FileText className="h-5 w-5 text-muted-foreground" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{getDocumentTypeLabel(d.document_type)}</p>
              <p className="truncate text-xs text-muted-foreground">{d.file_name}{d.uploaded_at ? ` · ${day(d.uploaded_at)}` : ""}</p>
              <Badge variant={d.ai_verified === true ? "secondary" : "outline"} className="mt-1 px-1.5 py-0 text-[10px]">AI check: {verificationLabel(d)}</Badge>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button asChild={!!url} variant="ghost" size="icon" disabled={!url} aria-label={`View ${getDocumentTypeLabel(d.document_type)}`}>
                {url ? <a href={url} target="_blank" rel="noopener noreferrer"><Eye className="h-4 w-4" /></a> : <Eye className="h-4 w-4" />}
              </Button>
              <Button variant="ghost" size="icon" disabled={!url || busy === d.id} onClick={() => download(d)} aria-label={`Download ${getDocumentTypeLabel(d.document_type)}`}>
                {busy === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** One worker's review. Keyed by worker id by the parent, so nothing typed for one person carries to the next. */
function Review({ worker, docs, w9s, flags, isAgency, position, onComplete, onSkip }: PanelProps & { worker: ReviewWorker }) {
  const [form, setForm] = useState<I9Form>(() => formFor(worker));
  const set = (patch: Partial<I9Form>) => setForm((f) => ({ ...f, ...patch }));
  const updates = completionUpdates(form, worker);
  const submit = () => {
    if (!updates) { toast.error("Choose the I-9 completion date first."); return; }
    onComplete(worker, updates);
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('button,a,textarea,select,[role="combobox"],[role="listbox"],[role="option"],[role="switch"]')) return;
      const row = t?.closest?.("[data-review-row]")?.getAttribute("data-review-row");
      if (row && row !== worker.id) return;
      e.preventDefault();
      submitRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [worker.id]);

  const w9 = w9s.find((w) => w.status !== "rejected") ?? w9s[0];
  const needsExpiry = ["work_visa", "ead", "other"].includes(form.work_authorization_type);
  const address = [worker.address, [worker.city, worker.state].filter(Boolean).join(", "), worker.zip].filter(Boolean).join(" ");
  return (
    <>
      <SheetHeader className="space-y-0 text-left">
        <div className="flex items-center gap-3 pr-8">
          <PersonnelAvatar photoUrl={worker.photo_url} firstName={worker.first_name} lastName={worker.last_name} size="lg" enableLightbox />
          <div className="min-w-0">
            <SheetTitle className="flex items-center gap-2 truncate">{worker.first_name} {worker.last_name}<AgencyBadge personId={worker.id} /></SheetTitle>
            <SheetDescription>
              {worker.personnel_number || "No number"} · Onboarding completed {day(worker.onboarding_completed_at) ?? "—"} · {position}
            </SheetDescription>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1 pt-2">
          {worker.status !== "active" && <Badge variant="destructive" className="px-1.5 py-0 text-[10px]">{words(worker.status)}</Badge>}
          {!isAgency && flags.map((f) => <Badge key={f} variant="outline" className="px-1.5 py-0 text-[10px]">{FLAG_LABEL[f]}</Badge>)}
          <a href={`/personnel/${worker.id}`} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline">
            Open full profile <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </SheetHeader>

      <div className="space-y-5 py-4">
        <Section title="Contact">
          <div className="grid grid-cols-2 gap-3">
            <Fact label="Phone" value={worker.phone} />
            <Fact label="Email" value={worker.email} />
            <div className="col-span-2"><Fact label="Address" value={address} /></div>
          </div>
        </Section>

        <Section title={`Documents (${docs.length})`}><Documents worker={worker} docs={docs} /></Section>

        <Section title="Forms">
          <div className="grid grid-cols-2 gap-3">
            <Fact label="W-9" value={w9 ? `${words(w9.status)}${w9.signature_date ? ` · signed ${formatLocalDate(w9.signature_date.slice(0, 10))}` : ""}` : worker.w9_signed_at ? `Signed ${day(worker.w9_signed_at)}` : "Not on file"} />
            <Fact label="W-9 tax ID type" value={w9?.tin_type ? w9.tin_type.toUpperCase() : null} />
            <Fact label="Direct deposit" value={worker.bank_account_last4 || worker.direct_deposit_signed_at ? `${worker.bank_name ? `${worker.bank_name} · ` : ""}${words(worker.bank_account_type) ?? "account"} ${maskAccount(worker.bank_account_last4)}` : "Not on file"} />
            <Fact label="Direct deposit signed" value={day(worker.direct_deposit_signed_at)} />
            <Fact label="ICA signed" value={worker.ica_signed_at ? day(worker.ica_signed_at) : "Not signed"} />
            <Fact label="SSN" value={worker.ssn_last_four ? maskSsn(worker.ssn_last_four) : "Not on file"} />
          </div>
          {w9?.status === "rejected" && w9.rejection_reason && <p className="text-xs text-destructive">W-9 rejected: {w9.rejection_reason}</p>}
        </Section>

        <Section title="Work authorization">
          <div className="grid grid-cols-2 gap-3">
            <Fact label="Citizenship" value={words(worker.citizenship_status)} />
            <Fact label="Immigration status" value={words(worker.immigration_status)} />
            <Fact label="Date of birth" value={worker.date_of_birth ? formatLocalDate(worker.date_of_birth) : null} />
            <Fact label="E-Verify verified" value={day(worker.everify_verified_at)} />
          </div>
        </Section>

        <Section title="Form I-9">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="review-i9-date">I-9 completion date</Label>
              <Input id="review-i9-date" type="date" value={form.i9_date} onChange={(e) => set({ i9_date: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="review-work-auth">Work authorization type</Label>
              <Select value={form.work_authorization_type || undefined} onValueChange={(v) => set({ work_authorization_type: v })}>
                <SelectTrigger id="review-work-auth"><SelectValue placeholder="Not set" /></SelectTrigger>
                <SelectContent>{WORK_AUTH.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="review-auth-expiry">Authorization expiry{needsExpiry ? "" : " (if any)"}</Label>
              <Input id="review-auth-expiry" type="date" value={form.work_auth_expiry} onChange={(e) => set({ work_auth_expiry: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="review-everify">E-Verify status</Label>
              <Select value={form.everify_status} onValueChange={(v) => set({ everify_status: v })}>
                <SelectTrigger id="review-everify"><SelectValue /></SelectTrigger>
                <SelectContent>{EVERIFY.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="col-span-2 space-y-1">
              <Label htmlFor="review-case">E-Verify case #</Label>
              <Input id="review-case" value={form.everify_case_number} onChange={(e) => set({ everify_case_number: e.target.value })} />
            </div>
          </div>
        </Section>
      </div>

      <div className="sticky bottom-0 -mx-6 -mb-6 flex items-center gap-2 border-t bg-background px-6 py-3">
        <Button onClick={submit}>Complete I-9 &amp; Next</Button>
        <Button variant="outline" onClick={() => onSkip(worker)}>Skip</Button>
        <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">J / K or ↑ ↓ to move · Enter to complete</span>
      </div>
    </>
  );
}

type PanelProps = {
  worker: ReviewWorker | null; docs: ReviewDoc[]; w9s: ReviewW9[]; flags: ReviewFlag[]; isAgency: boolean; position: string;
  onComplete: (worker: ReviewWorker, updates: Record<string, string | null>) => void; onSkip: (worker: ReviewWorker) => void;
};

/** Side panel over the queue. Not modal: the list behind stays clickable and the keyboard keeps moving through it. */
export function OnboardingReviewPanel(props: PanelProps & { onClose: () => void }) {
  const { worker, onClose } = props;
  return (
    <Sheet open={!!worker} modal={false} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto shadow-xl sm:max-w-xl"
        onInteractOutside={(e) => e.preventDefault()} onOpenAutoFocus={(e) => e.preventDefault()} data-testid="onboarding-review-panel">
        {worker && <Review key={worker.id} {...props} worker={worker} />}
      </SheetContent>
    </Sheet>
  );
}
