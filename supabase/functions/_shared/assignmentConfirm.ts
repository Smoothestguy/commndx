// Pure rules for the assignment confirmation link (no I/O), shared by the public function and its test.
export const SHIRT_SIZES = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'] as const;
/** US boot / shoe sizes 5 to 16, half sizes included. */
export const BOOT_SIZES: string[] = Array.from({ length: 23 }, (_, i) => String(5 + i / 2));
export const PPE_ITEMS = ['hard_hat', 'vest', 'gloves', 'safety_glasses', 'steel_toes'] as const;

type Starts = { day_shift_start?: string | null; night_shift_start?: string | null; day_shift_end?: string | null; night_shift_end?: string | null };
const hhmm = (t?: string | null) => (t ? String(t).slice(0, 5) : '');

/** Day shift always exists; a night shift is offered only when the location or project sets its start. */
export function shiftOptions(location: Starts, project: Starts) {
  const day = hhmm(location.day_shift_start) || hhmm(project.day_shift_start) || '06:00';
  const nightSet = hhmm(location.night_shift_start) || hhmm(project.night_shift_start);
  const dayEnd = hhmm(location.day_shift_end) || hhmm(project.day_shift_end) || nightSet || '18:00';
  const out: { key: 'day' | 'night'; start: string; end: string }[] = [{ key: 'day', start: day, end: dayEnd }];
  if (nightSet) out.push({ key: 'night', start: nightSet, end: hhmm(location.night_shift_end) || hhmm(project.night_shift_end) || day });
  return out;
}

/** Link lifetime: the end of the assignment (demobilization day) when known, else 14 days after the report time, else 30 days. */
export function confirmationExpiry(now: number, o: { demobeDate?: string | null; reportAt?: string | null }) {
  if (o.demobeDate && /^\d{4}-\d{2}-\d{2}$/.test(o.demobeDate)) {
    const end = Date.parse(`${o.demobeDate}T23:59:59Z`) + 12 * 3600_000; // covers every U.S. timezone's end of day
    if (end > now) return new Date(end).toISOString();
  }
  const report = o.reportAt ? Date.parse(o.reportAt) : NaN;
  if (Number.isFinite(report) && report + 14 * 86400_000 > now) return new Date(report + 14 * 86400_000).toISOString();
  return new Date(now + 30 * 86400_000).toISOString();
}

export type ConfirmStatus = 'sent' | 'opened' | 'confirmed' | 'declined';
export function confirmStatus(c: { opened_at?: string | null; received_at?: string | null; declined_at?: string | null }): ConfirmStatus {
  return c.declined_at ? 'declined' : c.received_at ? 'confirmed' : c.opened_at ? 'opened' : 'sent';
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
/** Only known sizes and gear are kept; anything else is dropped, never stored as typed. */
export function cleanGear(input: Record<string, unknown>) {
  const shirt = clean(input.shirt_size, 5).toUpperCase();
  const num = (v: unknown, lo: number, hi: number, step = 1) => {
    const n = Number(clean(String(v ?? ''), 6));
    return Number.isFinite(n) && n >= lo && n <= hi && Math.round(n / step) * step === n ? String(n) : null;
  };
  const ppe = Array.isArray(input.own_ppe) ? [...new Set(input.own_ppe.filter((x): x is string => typeof x === 'string' && (PPE_ITEMS as readonly string[]).includes(x)))] : [];
  return {
    shirt_size: (SHIRT_SIZES as readonly string[]).includes(shirt) ? shirt : null,
    pants_waist: num(input.pants_waist, 24, 60),
    pants_length: num(input.pants_length, 26, 40),
    boot_size: num(input.boot_size, 4, 18, 0.5),
    own_ppe: ppe,
  };
}

/** What the worker's "A few details" card saves: only the answers that were given, so a size already on file is
 *  never blanked by a form that did not ask for it. */
export function gearPatch(input: Record<string, unknown>): Record<string, unknown> {
  const g = cleanGear(input), out: Record<string, unknown> = {};
  for (const k of ['shirt_size', 'pants_waist', 'pants_length', 'boot_size'] as const) if (input[k] !== undefined && g[k] != null) out[k] = g[k];
  if (Array.isArray(input.own_ppe)) out.own_ppe = g.own_ppe;
  return out;
}
export type DetailsProfile = { pants_waist?: string | null; pants_length?: string | null; emergency_name?: string | null; emergency_phone?: string | null };
/** What the details card still has to ask besides the shared profile items (shirt and boot size come from those). */
export function missingDetails(p: DetailsProfile) {
  const has = (v?: string | null) => !!String(v ?? '').trim();
  return { waist: !has(p.pants_waist), length: !has(p.pants_length), emergency: !has(p.emergency_name) || String(p.emergency_phone ?? '').replace(/\D/g, '').length < 10 };
}
