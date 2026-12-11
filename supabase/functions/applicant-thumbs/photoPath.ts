export const BUCKET = 'application-files';

/** Storage path of a stored photo reference, or null when it is not in the applicants' bucket. */
export function photoPath(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const m = ref.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?]+)/);
  if (m) { try { return m[1] === BUCKET ? decodeURIComponent(m[2]) : null; } catch { return null; } }
  if (/^[a-z]+:/i.test(ref) || ref.includes('..')) return null;
  return ref.replace(/^\/+/, '') || null;
}
