import { useEffect, useSyncExternalStore } from 'react';

export type PublicLang = 'en' | 'es';
// One language choice for every public, worker-facing page. A choice the person made with the switch is kept
// on the device (localStorage) and always wins.
const KEY = 'frg-public-lang';
const LEGACY_KEY = 'preferred_form_language';
const listeners = new Set<() => void>();
const isLang = (v: unknown): v is PublicLang => v === 'en' || v === 'es';

/** Device language decides the default: Spanish for es-*, otherwise English (US). */
export function detectLang(langs: readonly string[] = typeof navigator === 'undefined' ? [] : (navigator.languages?.length ? navigator.languages : [navigator.language])): PublicLang {
  return (langs[0] || '').toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * Which language a page opens in. The person's own choice with the switch wins; then a ?lang= on the link;
 * then a language known for the link or (after verification) the person; then the device; else English.
 */
export function resolveLang(input: { manual?: string | null; url?: string | null; hinted?: string | null; browser?: readonly string[] }): PublicLang {
  if (isLang(input.manual)) return input.manual;
  if (isLang(input.url)) return input.url;
  if (isLang(input.hinted)) return input.hinted;
  return detectLang(input.browser ?? []);
}

function manualChoice(): PublicLang | null {
  try {
    for (const v of [localStorage.getItem(KEY), localStorage.getItem(LEGACY_KEY), sessionStorage.getItem(KEY)]) if (isLang(v)) return v;
  } catch { /* storage blocked */ }
  return null;
}
function urlChoice(): string | null {
  try { return new URLSearchParams(window.location.search).get('lang'); } catch { return null; }
}
function initial(): PublicLang {
  if (typeof window === 'undefined') return 'en';
  return resolveLang({ manual: manualChoice(), url: urlChoice(), browser: navigator.languages?.length ? navigator.languages : [navigator.language] });
}
let current: PublicLang = initial();
const publish = () => { listeners.forEach(l => l()); };

/** The switch: the person's own choice, remembered on this device. */
export function setPublicLang(lang: PublicLang) {
  current = lang;
  try { localStorage.setItem(KEY, lang); localStorage.setItem(LEGACY_KEY, lang); } catch { /* storage blocked */ }
  publish();
}
/** A language known from the link or the person's profile: used only when the person has not chosen one and the link carries no ?lang=. */
export function adoptPublicLang(lang: string | null | undefined) {
  if (!isLang(lang) || manualChoice() || isLang(urlChoice()) || current === lang) return;
  current = lang;
  publish();
}
export const hasManualLang = () => manualChoice() !== null;
export const currentPublicLang = () => current;
/** Pick one half of a legacy "English / Español" string. */
export function pickLang(text: string, lang: PublicLang): string {
  const i = text.indexOf(' / ');
  if (i < 0) return text;
  return lang === 'es' ? text.slice(i + 3) : text.slice(0, i);
}

export function usePublicLang(htmlLang = true) {
  const lang = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => current, () => 'en' as PublicLang);
  // The page's language attribute follows the choice while a public page is on screen.
  useEffect(() => {
    if (!htmlLang) return;
    const prev = document.documentElement.lang;
    document.documentElement.lang = lang;
    return () => { document.documentElement.lang = prev; };
  }, [lang, htmlLang]);
  const tr = (en: string, es?: string) => (lang === 'es' && es ? es : en);
  return { lang, setLang: setPublicLang, tr, pick: (text: string) => pickLang(text, lang) };
}

export function LangSwitcher({ className = '', inline = false }: { className?: string; inline?: boolean }) {
  const { lang, setLang } = usePublicLang(false);
  return <div role="group" aria-label={lang === 'es' ? 'Idioma' : 'Language'} data-no-translate data-testid="lang-switcher" className={`${inline ? 'inline-flex shrink-0' : 'fixed top-3 right-3 z-50 flex'} rounded-md border border-border bg-background/80 text-xs font-semibold backdrop-blur ${className}`}>
    {(['en', 'es'] as const).map(l => <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={`px-2.5 py-1.5 min-w-10 min-h-9 ${lang === l ? 'bg-primary text-primary-foreground rounded-md' : 'text-muted-foreground'}`}>{l.toUpperCase()}</button>)}
  </div>;
}
