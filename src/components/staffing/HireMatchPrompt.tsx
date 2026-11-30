import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { REASON_LABEL } from "@/lib/contactMatches";
import { subscribeHireMatch, type HireMatchRequest } from "@/lib/hireMatch";

/** App-wide prompt shown when approving an applicant whose phone/email matches existing personnel. */
export function HireMatchPrompt() {
  const [req, setReq] = useState<HireMatchRequest | null>(null);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => subscribeHireMatch((r) => {
    setReq(r);
    setSelected(r?.matches[0]?.entity_id ?? "");
    setCreating(false);
    setReason("");
  }), []);

  if (!req) return null;
  const single = req.matches.length === 1 ? req.matches[0] : null;
  const label = (m: HireMatchRequest["matches"][number]) => `${m.full_name}${m.ref_number ? ` #${m.ref_number}` : ""}`;

  return (
    <Dialog open onOpenChange={(o) => { if (!o) req.resolve(null); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{single ? `Existing worker found: ${label(single)}` : `${req.matches.length} existing workers match`}</DialogTitle>
          <DialogDescription>
            {req.applicantName} has the same phone or email as {single ? "this worker" : "these workers"}. Linking uses the existing worker and changes nothing else on their profile.
          </DialogDescription>
        </DialogHeader>
        {!single && (
          <RadioGroup value={selected} onValueChange={setSelected} className="space-y-2">
            {req.matches.map((m) => (
              <div key={m.entity_id} className="flex items-start gap-2 rounded-md border p-2">
                <RadioGroupItem value={m.entity_id} id={`hm-${m.entity_id}`} className="mt-1" />
                <Label htmlFor={`hm-${m.entity_id}`} className="font-normal leading-snug">
                  <span className="font-medium">{label(m)}</span>
                  <span className="block text-xs text-muted-foreground">{m.reasons.filter((r) => r !== "similar_name").map((r) => REASON_LABEL[r]).join(", ")}</span>
                </Label>
              </div>
            ))}
          </RadioGroup>
        )}
        {single && <p className="text-xs text-muted-foreground">Match: {single.reasons.filter((r) => r !== "similar_name").map((r) => REASON_LABEL[r]).join(", ")}</p>}
        {creating && (
          <div className="space-y-1">
            <Label htmlFor="hm-reason">Reason for creating a separate worker</Label>
            <Textarea id="hm-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. shared family phone" />
            <p className="text-xs text-muted-foreground">Only an admin can create a duplicate; the reason is audited.</p>
          </div>
        )}
        <DialogFooter className="gap-2 sm:gap-0">
          {!creating ? (
            <>
              <Button variant="outline" onClick={() => setCreating(true)}>Create new anyway</Button>
              <Button autoFocus disabled={!selected} onClick={() => req.resolve({ action: "link", personnelId: selected })}>Link to this worker</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setCreating(false)}>Back</Button>
              <Button variant="destructive" disabled={reason.trim().length < 3} onClick={() => req.resolve({ action: "create", reason: reason.trim() })}>Create new worker</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
