import { Button } from "@/components/ui/button";
import { CompanyTextLink } from "@/components/contact/TextUs";

// Shown on the arrival link when location check-in is required (subcontractor/agency workers) and the phone gave no
// location: plain steps for iPhone and Android, Try again, and a link to text the office. Neutral wording only.
// Staff can still use "Mark on site" on the roster as the fallback.
export const LOCATION_HELP = {
  en: {
    title: "Turn on location to continue",
    why: "Location check-in is needed for this step. Your phone did not share its location.",
    iphone: "iPhone", iphoneSteps: ["Open Settings, then Privacy & Security, then Location Services, and turn it on.", "In Settings, open Safari (or Chrome), tap Location and choose Ask or Allow.", "Come back to this page and tap Try again. When your phone asks, tap Allow."],
    android: "Android", androidSteps: ["Swipe down from the top and turn on Location.", "In Chrome, tap the lock icon beside the address, then Permissions, then Location, and choose Allow.", "Come back to this page and tap Try again."],
    retry: "Try again", office: "Still stuck?", text: "Text the office",
  },
  es: {
    title: "Active la ubicación para continuar",
    why: "El registro de ubicación es necesario para este paso. Su teléfono no compartió su ubicación.",
    iphone: "iPhone", iphoneSteps: ["Abra Configuración, luego Privacidad y seguridad, luego Localización, y actívela.", "En Configuración, abra Safari (o Chrome), toque Ubicación y elija Preguntar o Permitir.", "Regrese a esta página y toque Intentar de nuevo. Cuando su teléfono pregunte, toque Permitir."],
    android: "Android", androidSteps: ["Deslice hacia abajo desde arriba y active Ubicación.", "En Chrome, toque el candado junto a la dirección, luego Permisos, luego Ubicación, y elija Permitir.", "Regrese a esta página y toque Intentar de nuevo."],
    retry: "Intentar de nuevo", office: "¿Sigue sin funcionar?", text: "Envíe un mensaje a la oficina",
  },
} as const;

export function LocationHelp({ lang, onRetry, busy }: { lang: "en" | "es"; onRetry: () => void; busy?: boolean }) {
  const t = LOCATION_HELP[lang];
  const list = (name: string, steps: readonly string[]) => (
    <div><p className="text-sm font-semibold">{name}</p><ol className="ml-5 list-decimal space-y-1 text-sm">{steps.map((s) => <li key={s}>{s}</li>)}</ol></div>
  );
  return (
    <div role="alert" className="space-y-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4" data-testid="location-help">
      <div><p className="font-semibold">{t.title}</p><p className="text-sm">{t.why}</p></div>
      {list(t.iphone, t.iphoneSteps)}
      {list(t.android, t.androidSteps)}
      <Button className="h-12 w-full text-base font-semibold" disabled={busy} onClick={onRetry} data-testid="location-retry">{t.retry}</Button>
      <p className="text-center text-sm">{t.office} {t.text}: <CompanyTextLink /></p>
    </div>
  );
}
