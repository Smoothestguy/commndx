import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useMessageTemplates, useUpsertMessageTemplate } from "@/integrations/supabase/hooks/useMessageTemplates";
import { SITE_TEXT_CATEGORY, SITE_TEXT_DEFAULT, SITE_TEXT_MAX, SITE_TEXT_NAME, SITE_TEXT_TOKENS, SITE_TEXT_TOKEN_HELP, renderSiteText, siteTemplateProblem, type TextLang } from "@/lib/siteText";

const SAMPLE = { site: "Site name", shift: "Day, 7:00 AM-7:00 PM ET", report: "Sat, Dec 12 at 7:00 AM ET", directions: "(their directions link)", contact: "Maria Lopez, (561) 555-0100", confirm: "(their confirmation link)" };
const SAMPLE_ES = { ...SAMPLE, shift: "Dia, 7:00 AM-7:00 PM ET", report: "sab, 12 dic a las 7:00 AM ET" };

/** Settings → Messages: the assignment text used by "Text site details" and "Send next step". Staff can still edit it before each send. */
export function AssignmentTextCard() {
  const { data: templates = [], isLoading } = useMessageTemplates(true);
  const upsert = useUpsertMessageTemplate();
  const row = useMemo(() => templates.find((t) => t.category === SITE_TEXT_CATEGORY && t.name === SITE_TEXT_NAME), [templates]);
  const [text, setText] = useState<Record<TextLang, string>>(SITE_TEXT_DEFAULT);
  useEffect(() => { if (!isLoading) setText({ en: row?.content_en?.trim() || SITE_TEXT_DEFAULT.en, es: row?.content_es?.trim() || SITE_TEXT_DEFAULT.es }); }, [row, isLoading]);
  const problems = { en: siteTemplateProblem(text.en), es: siteTemplateProblem(text.es) };
  const save = async () => {
    try {
      // Kept out of the quick-reply picker (not "active" there); the send windows read it by name.
      await upsert.mutateAsync({ id: row?.id, name: SITE_TEXT_NAME, category: SITE_TEXT_CATEGORY, content_en: text.en.trim(), content_es: text.es.trim(), is_active: false } as never);
      toast.success("Assignment text saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); }
  };
  const field = (lang: TextLang, label: string) => (
    <div className="space-y-1">
      <Label htmlFor={`assignment-text-${lang}`}>{label}</Label>
      <Textarea id={`assignment-text-${lang}`} rows={9} maxLength={SITE_TEXT_MAX} value={text[lang]} onChange={(e) => setText((t) => ({ ...t, [lang]: e.target.value }))} className="text-sm" />
      {problems[lang] && <p role="alert" className="text-xs text-destructive">{problems[lang]}</p>}
      <p className="text-xs text-muted-foreground">{text[lang].length}/{SITE_TEXT_MAX}{text[lang].trim() !== SITE_TEXT_DEFAULT[lang] && <Button variant="link" className="ml-2 h-auto p-0 text-xs" onClick={() => setText((t) => ({ ...t, [lang]: SITE_TEXT_DEFAULT[lang] }))}>Use the standard wording</Button>}</p>
      <pre className="whitespace-pre-wrap rounded-md border bg-muted/40 p-2 font-sans text-xs" aria-label={`${label} example`}>{renderSiteText(text[lang], lang === "es" ? SAMPLE_ES : SAMPLE)}</pre>
    </div>
  );
  return (
    <Card data-testid="assignment-text-card">
      <CardHeader>
        <CardTitle className="text-base">Messages · Assignment text</CardTitle>
        <CardDescription>The text people get from “Text site details” and “Send next step”, in their language. Staff can still edit it before each send. It never carries a street address or a clock-in link.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Fields: {SITE_TEXT_TOKENS.map((k) => `{${k}} ${SITE_TEXT_TOKEN_HELP[k]}`).join(" · ")}. A line whose field has nothing to show is left out. Accented letters are sent as plain letters.</p>
        <div className="grid gap-4 md:grid-cols-2">{field("en", "English")}{field("es", "Spanish")}</div>
        <Button className="min-h-11 sm:min-h-10" disabled={isLoading || upsert.isPending || !!problems.en || !!problems.es} onClick={() => void save()}>
          {upsert.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save
        </Button>
      </CardContent>
    </Card>
  );
}
