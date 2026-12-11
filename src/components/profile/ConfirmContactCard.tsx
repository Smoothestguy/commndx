import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatPhone } from "@/lib/phoneFormat";
import { CONTACT_CONFIRM_TEXT } from "@/lib/contactConfirmText";

// "Confirm your contact info": shown to a worker after two of their records were combined. They see the primary phone
// and email and the alternate, confirm, or pick the other one as primary. Only values already on file can be chosen;
// until they confirm, the primary number keeps being used. Their own record only (the server finds it from the sign-in).
type Contact = { needed: boolean; phone: string | null; email: string | null; alt_phone: string | null; alt_email: string | null };

export function ConfirmContactCard({ lang = "en" }: { lang?: "en" | "es" }) {
  const t = CONTACT_CONFIRM_TEXT[lang], qc = useQueryClient(), key = ["my-contact-confirmation"];
  const q = useQuery({ queryKey: key, staleTime: 60_000, queryFn: async () => { const { data, error } = await (supabase as any).rpc("my_contact_confirmation"); if (error) throw error; return data as Contact | null; } });
  const [phone, setPhone] = useState<string | null>(null), [email, setEmail] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => { const { data, error } = await (supabase as any).rpc("confirm_my_contact", { p_primary_phone: phone, p_primary_email: email }); if (error) throw error; return data as Contact; },
    onSuccess: (d) => qc.setQueryData(key, d),
  });
  const c = q.data;
  if (!c?.needed) return null;
  const pick = (label: string, name: string, main: string | null, alt: string | null, value: string | null, set: (v: string) => void, show: (v: string) => string) => (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">{label}</legend>
      {[main, alt].filter((v): v is string => !!v).map((v, i) => (
        <label key={v} className="flex min-h-11 items-center gap-3 rounded-md border px-3">
          <input type="radio" name={name} className="h-4 w-4" checked={(value ?? main) === v} onChange={() => set(v)} />
          <span className="min-w-0 flex-1 break-all text-sm">{show(v)}</span>
          <span className="text-xs text-muted-foreground">{i === 0 ? t.primary : t.alternate}</span>
        </label>
      ))}
    </fieldset>
  );
  return (
    <Card className="border-primary/50" data-testid="confirm-contact">
      <CardContent className="space-y-3 p-5">
        <p className="flex items-center gap-2 text-base font-semibold"><Phone aria-hidden className="h-5 w-5 shrink-0" />{t.title}</p>
        <p className="text-sm text-muted-foreground">{t.why}</p>
        {pick(c.alt_phone ? t.usePhone : t.phone, "contact-phone", c.phone, c.alt_phone, phone, setPhone, formatPhone)}
        {pick(c.alt_email ? t.useEmail : t.email, "contact-email", c.email, c.alt_email, email, setEmail, (v) => v)}
        {save.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.problem}</p>}
        <Button className="h-12 w-full text-base font-semibold" disabled={save.isPending} onClick={() => save.mutate()} data-testid="confirm-contact-button">{save.isPending ? t.saving : t.confirm}</Button>
      </CardContent>
    </Card>
  );
}
