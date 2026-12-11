import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ArrowLeft, Loader2, Lock, Mail, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { SEO } from "@/components/SEO";
import { PageLayout } from "@/components/layout/PageLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useUserRole } from "@/hooks/useUserRole";
import {
  useEmailTemplates, useRestoreEmailTemplate, useSaveEmailTemplate, useSendTestEmail, useTestEmailInfo,
} from "@/integrations/supabase/hooks/useEmailTemplates";
import {
  EMAIL_DEFS, EMAIL_KEYS, contentFor, lockedLines, renderEmail, sampleExtras, sampleVars, validateContent,
  type EmailContent, type EmailKey, type Lang,
} from "@/lib/emailTemplates";

type Field = "subject" | "preheader" | "body";
type Drafts = Record<Lang, EmailContent>;
const BODY_ONLY = new Set(["link", "code", "have_ready", "requested_items"]);
const BLOCK_NOTE: Record<string, string> = {
  have_ready: "The “Have these ready” list is built from the onboarding form. If you take {have_ready} out, it is placed above the button.",
  requested_items: "The staff note and the list of items to update are added from each request. If you take {requested_items} out, they are placed above the button.",
};
const same = (a: EmailContent, b: EmailContent) => a.subject === b.subject && a.preheader === b.preheader && a.body === b.body;

export default function EmailSettings() {
  const { role, loading: roleLoading } = useUserRole();
  const isAdmin = role === "admin";
  const [params, setParams] = useSearchParams();
  const key: EmailKey = (EMAIL_KEYS as readonly string[]).includes(params.get("email") ?? "") ? (params.get("email") as EmailKey) : "onboarding_link";
  const lang: Lang = params.get("lang") === "es" ? "es" : "en";
  const setParam = (name: string, value: string) => setParams((p) => { const n = new URLSearchParams(p); n.set(name, value); return n; }, { replace: true });

  const { data: rows = [], isLoading, isError, refetch } = useEmailTemplates();
  const stored = useMemo(() => rows.find((r) => r.template_key === key) ?? null, [rows, key]);
  const save = useSaveEmailTemplate();
  const restore = useRestoreEmailTemplate();
  const test = useSendTestEmail();
  const { data: info } = useTestEmailInfo(isAdmin);
  const def = EMAIL_DEFS[key];

  const saved: Drafts = useMemo(() => ({ en: contentFor(key, "en", stored), es: contentFor(key, "es", stored) }), [key, stored]);
  const [drafts, setDrafts] = useState<Drafts>(saved);
  useEffect(() => { setDrafts(saved); }, [saved]);
  const draft = drafts[lang];
  const dirty = !same(drafts.en, saved.en) || !same(drafts.es, saved.es);
  const set = (field: Field, value: string) => setDrafts((d) => ({ ...d, [lang]: { ...d[lang], [field]: value } }));

  const refs = { subject: useRef<HTMLInputElement>(null), preheader: useRef<HTMLInputElement>(null), body: useRef<HTMLTextAreaElement>(null) };
  const [focused, setFocused] = useState<Field>("body");
  const insert = (name: string) => {
    const field: Field = BODY_ONLY.has(name) ? "body" : focused;
    const el = refs[field].current;
    const value = draft[field], token = `{${name}}`;
    const start = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? value.length;
    set(field, value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length); });
  };

  const problems = useMemo(() => ({ en: validateContent(key, drafts.en), es: validateContent(key, drafts.es) }), [key, drafts]);
  const preview = useMemo(
    () => renderEmail(key, lang, { [`subject_${lang}`]: draft.subject, [`preheader_${lang}`]: draft.preheader, [`body_${lang}`]: draft.body },
      sampleVars(key, lang, info?.text_number), sampleExtras(key, lang)),
    [key, lang, draft, info?.text_number],
  );

  const onSave = async () => {
    const bad = (["en", "es"] as Lang[]).find((l) => problems[l].length);
    if (bad) { setParam("lang", bad); toast.error(`${bad === "es" ? "Spanish" : "English"}: ${problems[bad][0]}`); return; }
    try { await save.mutateAsync({ key, en: drafts.en, es: drafts.es }); toast.success("Email saved"); }
    catch (e) { toast.error((e as Error)?.message ?? "Could not save"); }
  };
  const onTest = async () => {
    if (problems[lang].length) { toast.error(problems[lang][0]); return; }
    try { const r = await test.mutateAsync({ key, lang, draft }); toast.success(`Test sent to ${r.to}`); }
    catch (e) { toast.error((e as Error)?.message ?? "The test could not be sent"); }
  };
  const onRestore = async () => {
    try { await restore.mutateAsync(key); toast.success("Default wording restored"); }
    catch (e) { toast.error((e as Error)?.message ?? "Could not restore"); }
  };

  const chips = [...def.fields, ...(def.block ? [def.block] : [])];

  return (
    <>
      <SEO title="Emails" description="Edit the emails workers and applicants receive" />
      <PageLayout title="Emails" description="The emails workers and applicants receive, in English and Spanish">
        <div className="space-y-4">
          <Button asChild variant="ghost" size="sm" className="-ml-2 min-h-11 sm:min-h-9">
            <Link to="/settings"><ArrowLeft className="mr-2 h-4 w-4" />Settings</Link>
          </Button>

          {roleLoading ? (
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          ) : !isAdmin ? (
            <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">Only admins can edit emails.</CardContent></Card>
          ) : isError ? (
            <Card><CardContent className="flex flex-col items-center gap-3 py-8 text-sm text-muted-foreground">
              The saved emails couldn’t load.
              <Button variant="outline" className="min-h-11" onClick={() => refetch()}>Retry</Button>
            </CardContent></Card>
          ) : (
            <div className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)_422px]">
              {/* Which email */}
              <div className="xl:hidden">
                <Label htmlFor="email-picker">Email</Label>
                <Select value={key} onValueChange={(v) => setParam("email", v)}>
                  <SelectTrigger id="email-picker" className="mt-1.5 min-h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EMAIL_KEYS.map((k) => <SelectItem key={k} value={k}>{EMAIL_DEFS[k].name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <nav aria-label="Emails" className="hidden xl:block space-y-1">
                {EMAIL_KEYS.map((k) => {
                  const edited = rows.some((r) => r.template_key === k);
                  return (
                    <button key={k} type="button" onClick={() => setParam("email", k)} aria-current={k === key ? "true" : undefined}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors ${k === key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                      <span className="min-w-0 break-words">{EMAIL_DEFS[k].name}</span>
                      {edited && <span className={`shrink-0 text-[11px] ${k === key ? "text-primary-foreground/80" : "text-muted-foreground"}`}>Edited</span>}
                    </button>
                  );
                })}
              </nav>

              {/* Editor */}
              <Card className="min-w-0">
                <CardHeader className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <CardTitle className="text-base">{def.name}</CardTitle>
                  </div>
                  <CardDescription>{def.when}</CardDescription>
                  <p className="text-xs text-muted-foreground" data-testid="email-last-edited">
                    {isLoading ? "Loading…" : stored
                      ? `Last edited by ${stored.updated_by_name || "an admin"} on ${format(new Date(stored.updated_at), "MMM d, yyyy 'at' h:mm a")}`
                      : "Using the default wording"}
                  </p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Tabs value={lang} onValueChange={(v) => setParam("lang", v)}>
                    <TabsList className="h-11 sm:h-10">
                      <TabsTrigger value="en" className="min-h-9 px-4">English{problems.en.length ? " •" : ""}</TabsTrigger>
                      <TabsTrigger value="es" className="min-h-9 px-4">Spanish{problems.es.length ? " •" : ""}</TabsTrigger>
                    </TabsList>
                  </Tabs>

                  <div className="space-y-1.5">
                    <Label htmlFor="email-subject">Subject</Label>
                    <Input id="email-subject" ref={refs.subject} value={draft.subject} maxLength={200} className="min-h-11 sm:min-h-10"
                      onFocus={() => setFocused("subject")} onChange={(e) => set("subject", e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email-preheader">Preheader</Label>
                    <Input id="email-preheader" ref={refs.preheader} value={draft.preheader} maxLength={200} className="min-h-11 sm:min-h-10"
                      onFocus={() => setFocused("preheader")} onChange={(e) => set("preheader", e.target.value)} />
                    <p className="text-xs text-muted-foreground">The short line shown next to the subject in the inbox.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="email-body">Message</Label>
                    <Textarea id="email-body" ref={refs.body} rows={16} value={draft.body} maxLength={6000} className="font-mono text-sm"
                      onFocus={() => setFocused("body")} onChange={(e) => set("body", e.target.value)} />
                    <p className="text-xs text-muted-foreground">
                      Start a line with # for the title and with - for a list. A line is left out when a detail on it isn’t known for that person.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Merge fields</Label>
                    <div className="flex flex-wrap gap-2">
                      {chips.map((name) => (
                        <button key={name} type="button" onClick={() => insert(name)}
                          className="min-h-11 rounded-full border bg-muted/40 px-3 font-mono text-xs hover:bg-muted sm:min-h-8">
                          {`{${name}}`}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Tap a field to add it where the cursor is.</p>
                  </div>

                  <div className="rounded-md border bg-muted/30 p-3 text-xs" data-testid="email-locked">
                    <div className="mb-1.5 flex items-center gap-1.5 font-medium"><Lock className="h-3.5 w-3.5" />Always included (can’t be removed)</div>
                    <ul className="space-y-1 text-muted-foreground">
                      {lockedLines(key, lang, { text_number: info?.text_number }).map((l) => <li key={l} className="break-words">{l}</li>)}
                    </ul>
                    {def.block && <p className="mt-2 text-muted-foreground">{BLOCK_NOTE[def.block]}</p>}
                  </div>

                  {problems[lang].length > 0 && (
                    <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                      {problems[lang].map((p) => <div key={p}>{p}</div>)}
                    </div>
                  )}

                  <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <Button className="min-h-11 sm:min-h-10" onClick={onSave} disabled={!dirty || save.isPending}>
                      {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save
                    </Button>
                    <Button variant="outline" className="min-h-11 sm:min-h-10" onClick={onTest} disabled={test.isPending}>
                      {test.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send test to me
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" className="min-h-11 sm:min-h-10" disabled={(!stored && !dirty) || restore.isPending}>
                          <RotateCcw className="mr-2 h-4 w-4" />Restore default
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Restore the default wording?</AlertDialogTitle>
                          <AlertDialogDescription>Your English and Spanish wording for “{def.name}” will be replaced by the default.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction onClick={() => (stored ? onRestore() : setDrafts(saved))}>Restore default</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    The test uses sample details and goes only to {info?.to || "your own sign-in email"}.
                  </p>
                </CardContent>
              </Card>

              {/* Phone-size preview */}
              <div className="min-w-0 xl:sticky xl:top-4 xl:self-start">
                <div className="mb-2 text-sm font-medium">Preview on a phone</div>
                <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-xl border bg-background shadow-sm">
                  <div className="border-b px-3 py-2">
                    <div className="truncate text-sm font-semibold" data-testid="email-preview-subject">{preview.subject}</div>
                    <div className="truncate text-xs text-muted-foreground">{preview.preheader}</div>
                  </div>
                  <iframe title="Email preview" sandbox="" srcDoc={preview.html} className="block h-[640px] w-full bg-white" />
                </div>
              </div>
            </div>
          )}
        </div>
      </PageLayout>
    </>
  );
}
