/** Page sizes offered on the applicants lists. */
export const PAGE_SIZES = [10, 20, 40, 50, 100] as const;
export const PHONE_SIZE_KEY = "applicants-page-size:phone";
export const DESKTOP_SIZE_KEY = "applicants-page-size:desktop";
export const PHONE_DEFAULT_SIZE = 20;
export const DESKTOP_DEFAULT_SIZE = 50;

const allowed = (n: number) => (PAGE_SIZES as readonly number[]).includes(n);

/** The size this device chose earlier, or the default (storage can be blocked, so every access is guarded). */
export function readPageSize(key: string, fallback: number): number {
  try {
    const n = Number(globalThis.localStorage?.getItem(key));
    return allowed(n) ? n : fallback;
  } catch { return fallback; }
}

export function savePageSize(key: string, size: number): void {
  if (!allowed(size)) return;
  try { globalThis.localStorage?.setItem(key, String(size)); } catch { /* private mode: the choice lasts for this visit only */ }
}

/** Which rows a page covers. The page is pulled back into range when the total shrinks (for example after an approval). */
export function pageWindow(page: number, size: number, total: number) {
  const pages = Math.max(1, Math.ceil(Math.max(0, total) / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const offset = (current - 1) * size;
  const from = total > 0 ? offset + 1 : 0;
  const to = Math.min(total, offset + size);
  return { page: current, pages, offset, from, to, label: total > 0 ? `${from}–${to} of ${total}` : "0 of 0", hasPrevious: current > 1, hasNext: current < pages };
}
