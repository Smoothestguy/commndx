import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

export const WORKER_SMS_CONSENT_TEXT =
  "Text me job alerts and work notices from Fairfield Response Group. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out.";

/** Worker's own text-message consent switch. Turning it off also blocks staff texts to this number. */
export function TextConsentCard({ consentAt, optedOut }: { consentAt?: string | null; optedOut?: boolean | null }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const on = !!consentAt && !optedOut;
  const toggle = async (next: boolean) => {
    setBusy(true);
    const { error } = await supabase.rpc("set_my_sms_consent", { p_on: next });
    setBusy(false);
    if (error) { toast.error("Could not save. Please try again."); return; }
    toast.success(next ? "You'll get job alerts by text" : "Text messages turned off");
    qc.invalidateQueries({ queryKey: ["current-personnel"] });
  };
  return (
    <Card data-testid="text-consent-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><MessageSquare className="h-5 w-5" />Text messages</CardTitle>
        <CardDescription>Job alerts and work notices sent to your mobile number</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-start justify-between gap-4">
          <Label htmlFor="worker-sms-consent" className="text-sm font-normal leading-relaxed">{WORKER_SMS_CONSENT_TEXT}</Label>
          <Switch id="worker-sms-consent" checked={on} disabled={busy} onCheckedChange={toggle} />
        </div>
      </CardContent>
    </Card>
  );
}
