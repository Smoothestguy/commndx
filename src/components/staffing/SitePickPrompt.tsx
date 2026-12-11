import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PROJECT_ONLY, subscribeSitePick, type SitePickRequest } from "@/lib/approvalPlacement";

/** App-wide "Which site?" prompt, shown before an approval is saved when the staffing request has no site and the project has several. Nothing is written here. */
export function SitePickPrompt() {
  const [req, setReq] = useState<SitePickRequest | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  useEffect(() => subscribeSitePick((r) => { setReq(r); setAnswers({}); }), []);
  if (!req) return null;
  const ready = req.questions.every((q) => answers[q.request_id]);
  const one = req.questions.length === 1 ? req.questions[0] : null;
  const who = (people: string[]) => (people.length === 1 ? people[0] : `${people.length} people`);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) req.resolve(null); }}>
      <DialogContent className="max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Which site?</DialogTitle>
          <DialogDescription>
            {one ? `${one.title} isn't tied to a site yet, and ${one.project_name} has ${one.sites.length} active sites. Choose where ${who(one.people)} should go.`
              : "These postings aren't tied to a site yet. Choose where the approved people should go."} Nobody is texted or emailed about this.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {req.questions.map((q) => (
            <fieldset key={q.request_id} className="space-y-2" data-testid="site-question">
              {!one && <legend className="text-sm font-medium">{q.title} · {q.project_name} <span className="font-normal text-muted-foreground">({who(q.people)})</span></legend>}
              <RadioGroup value={answers[q.request_id] ?? ""} onValueChange={(v) => setAnswers((a) => ({ ...a, [q.request_id]: v }))}>
                {[...q.sites, { id: PROJECT_ONLY, name: "Project roster only" }].map((s) => (
                  <div key={s.id} className="flex items-center gap-3 rounded-md border px-3 min-h-11">
                    <RadioGroupItem value={s.id} id={`site-${q.request_id}-${s.id}`} />
                    <Label htmlFor={`site-${q.request_id}-${s.id}`} className="flex-1 py-2 font-normal cursor-pointer">{s.name}{s.id === PROJECT_ONLY && <span className="block text-xs text-muted-foreground">No site yet — assign them from a site's Roster tab later</span>}</Label>
                  </div>
                ))}
              </RadioGroup>
            </fieldset>
          ))}
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => req.resolve(null)}>Cancel</Button>
          <Button disabled={!ready} onClick={() => req.resolve(answers)}>Continue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
