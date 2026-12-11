// The one wording for every lock or wait on a personal link or code page (owner wording, never "call"), and the
// built-in limit numbers. Pure: shared with the app through src/lib/attemptWords.ts.
export const COMPANY_TEXT_DISPLAY = '(855) 501-5395';
export const DEFAULT_LIMITS = { wrong_tries: 5, lock_minutes: 15, sends_per_hour: 3, sends_per_day: 10, opens_per_hour: 60, checks_per_hour: 10, alert_locks_per_day: 2 } as const;
export type Limits = Record<keyof typeof DEFAULT_LIMITS, number>;
export const LIMIT_MAX: Limits = { wrong_tries: 50, lock_minutes: 1440, sends_per_hour: 50, sends_per_day: 200, opens_per_hour: 10000, checks_per_hour: 1000, alert_locks_per_day: 50 };

export const waitMinutes = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));

/** The owner's wording for every lock and wait, one language. Long waits are said in hours. Never "call". */
export function waitText(lang: 'en' | 'es', minutes: number = DEFAULT_LIMITS.lock_minutes, phone: string = COMPANY_TEXT_DISPLAY): string {
  const m = Math.max(1, Math.round(minutes) || DEFAULT_LIMITS.lock_minutes), hours = Math.ceil(m / 60);
  const span = m > 90
    ? (lang === 'es' ? `${hours} horas` : `${hours} hours`)
    : (lang === 'es' ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : `${m} ${m === 1 ? 'minute' : 'minutes'}`);
  return lang === 'es'
    ? `Demasiados intentos. Intente de nuevo en ${span}, o contacte a su supervisor o envie un texto al ${phone}.`
    : `Too many tries. Try again in ${span}, or contact your supervisor or text ${phone}.`;
}
export const waitTextBoth = (minutes?: number, phone?: string) => `${waitText('en', minutes, phone)} / ${waitText('es', minutes, phone)}`;
export const WAIT_TITLE = { en: 'Please wait', es: 'Espere un momento' } as const;
