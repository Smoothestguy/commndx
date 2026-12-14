import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { usePublicLang } from "@/lib/publicLang";
import {
  ADDRESS_LIMITS, ADDRESS_WORDS, applySuggestion, parseSuggestions, shouldSuggest, suggestUrl,
  type AddressFields, type AddressSuggestion, type HasUnit,
} from "@/lib/onboardingAddress";

// One token request and one answer per typed text for the whole visit.
let tokenRequest: Promise<string | null> | null = null;
const mapToken = () => (tokenRequest ??= supabase.functions.invoke("get-mapbox-token")
  .then(({ data, error }) => (!error && typeof data?.token === "string" && data.token.startsWith("pk.") ? data.token as string : null))
  .catch(() => null));
const answers = new Map<string, AddressSuggestion[]>();

/** Address check through the free Census service. null = could not tell (error or too slow): never holds the worker up. */
export async function checkAddress(token: string, form: AddressFields): Promise<{ match: boolean; lat?: number; lng?: number } | null> {
  const call = supabase.functions.invoke("check-address", { body: { token, street: (form.address ?? "").trim(), city: (form.city ?? "").trim(), state: (form.state ?? "").trim(), zip: (form.zip ?? "").trim() } })
    .then(({ data, error }) => (!error && typeof data?.match === "boolean" ? data as { match: boolean; lat?: number; lng?: number } : null))
    .catch(() => null);
  return Promise.race([call, new Promise<null>((done) => setTimeout(() => done(null), ADDRESS_LIMITS.timeoutMs))]);
}

interface Props<T extends AddressFields> {
  form: T;
  onChange: (next: T) => void;
  /** The address could not be confirmed: show the notice with Edit / continue. */
  unconfirmed: boolean;
  onEdit: () => void;
  onContinue: () => void;
}

export function AddressStep<T extends AddressFields>({ form, onChange, unconfirmed, onEdit, onContinue }: Props<T>) {
  const { lang } = usePublicLang(false);
  const w = (k: keyof typeof ADDRESS_WORDS) => ADDRESS_WORDS[k][lang];
  const [list, setList] = useState<AddressSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typed = useRef(false);
  const picked = useRef<string | null>(null);
  const streetRef = useRef<HTMLInputElement>(null);
  const street = form.address ?? "";

  useEffect(() => {
    // Only text the worker typed is looked up: restored or picked text asks nothing.
    if (!typed.current || !shouldSuggest(street, picked.current)) { setList([]); setOpen(false); return; }
    const text = street.replace(/\s+/g, " ").trim().toLowerCase();
    const cached = answers.get(text);
    if (cached) { setList(cached); setOpen(cached.length > 0); setActive(-1); return; }
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const token = await mapToken();
        if (!token || abort.signal.aborted) return;
        const stop = setTimeout(() => abort.abort(), ADDRESS_LIMITS.timeoutMs);
        const res = await fetch(suggestUrl(text, token), { signal: abort.signal });
        clearTimeout(stop);
        if (!res.ok) return;
        const found = parseSuggestions(await res.json());
        answers.set(text, found);
        if (abort.signal.aborted) return;
        setList(found); setOpen(found.length > 0); setActive(-1);
      } catch { /* suggestions are a convenience: typing by hand always works */ }
    }, ADDRESS_LIMITS.debounceMs);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [street]);

  const pick = (s: AddressSuggestion) => {
    picked.current = s.street; typed.current = false;
    setOpen(false); setList([]);
    onChange(applySuggestion(form, s));
  };
  const set = (patch: Partial<AddressFields>) => onChange({ ...form, ...patch });
  const hasUnit = (form.has_unit ?? "") as HasUnit;

  return (
    <div className="space-y-4">
      <div className="space-y-2 relative">
        <Label htmlFor="address">Street Address</Label>
        <Input
          id="address"
          ref={streetRef}
          value={street}
          autoComplete="address-line1"
          role="combobox"
          aria-expanded={open}
          aria-controls="address-suggestions"
          aria-autocomplete="list"
          onChange={(e) => { typed.current = true; picked.current = null; set({ address: e.target.value }); }}
          onKeyDown={(e) => {
            if (!open || !list.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => (i + 1) % list.length); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => (i <= 0 ? list.length - 1 : i - 1)); }
            else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(list[active]); }
            else if (e.key === "Escape") setOpen(false);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onFocus={() => { if (list.length) setOpen(true); }}
          placeholder="123 Main Street"
        />
        {open && list.length > 0 && (
          <ul id="address-suggestions" role="listbox" aria-label={w("suggestions")} className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
            {list.map((s, i) => (
              <li key={s.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={`flex min-h-[44px] w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-accent ${i === active ? "bg-accent" : ""}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(s)}
                >
                  <span className="font-medium">{s.street}</span>
                  <span className="text-xs text-muted-foreground">{s.label}</span>
                </button>
              </li>
            ))}
            <li className="border-t px-3 py-1.5 text-xs text-muted-foreground" aria-hidden="true">{w("notListed")}</li>
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <Label id="has-unit-label">{w("unitQuestion")} *</Label>
        <RadioGroup aria-labelledby="has-unit-label" value={hasUnit} onValueChange={(v) => set({ has_unit: v as HasUnit })} className="flex gap-4">
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="yes" id="has_unit_yes" />
            <Label htmlFor="has_unit_yes" className="cursor-pointer">{w("yes")}</Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem value="no" id="has_unit_no" />
            <Label htmlFor="has_unit_no" className="cursor-pointer">{w("no")}</Label>
          </div>
        </RadioGroup>
      </div>

      {hasUnit === "yes" && (
        <div className="space-y-2">
          <Label htmlFor="unit">{w("unitLabel")} *</Label>
          <Input id="unit" value={form.unit ?? ""} onChange={(e) => set({ unit: e.target.value })} placeholder="4B" maxLength={20} autoComplete="address-line2" aria-required="true" />
          {!(form.unit ?? "").trim() && <p className="text-xs text-muted-foreground">{w("unitRequired")}</p>}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="city">City</Label>
          <Input id="city" value={form.city ?? ""} onChange={(e) => set({ city: e.target.value })} placeholder="Austin" autoComplete="address-level2" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="state">State</Label>
          <Input id="state" value={form.state ?? ""} onChange={(e) => set({ state: e.target.value })} placeholder="TX" maxLength={2} autoComplete="address-level1" />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="zip">ZIP Code</Label>
        <Input id="zip" value={form.zip ?? ""} onChange={(e) => set({ zip: e.target.value })} placeholder="78701" maxLength={10} autoComplete="postal-code" inputMode="numeric" />
      </div>

      {unconfirmed && (
        <Alert variant="destructive" role="alert">
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription className="space-y-3">
            <p>{w("unconfirmed")}</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="text-foreground" onClick={() => { onEdit(); streetRef.current?.focus(); }}>{w("edit")}</Button>
              <Button type="button" size="sm" onClick={onContinue}>{w("continueAnyway")}</Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
