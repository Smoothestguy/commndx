const BUCKETS = new Set(['application-files', 'personnel-photos']);
/** Storage object behind a saved photo reference; null for anything that is not one of our photo buckets. */
export function storageObject(url: string | null | undefined): { bucket: string; path: string } | null {
  const m = String(url ?? '').match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?]+)\/([^?]+)/);
  if (!m || !BUCKETS.has(m[1])) return null;
  const path = decodeURIComponent(m[2]);
  return path.includes('..') ? null : { bucket: m[1], path };
}

