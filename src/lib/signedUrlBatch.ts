import { supabase } from "@/integrations/supabase/client";

/**
 * Display links for private photos: one signing request per bucket for everything asked in the same moment,
 * and each link is remembered in memory for 55 minutes (the link itself lasts 60), so going back to a list
 * reuses the same address and the browser's own picture cache instead of downloading every photo again.
 * Display only: document downloads and evidence exports keep their own short-lived links.
 */
export const DISPLAY_LINK_SECONDS = 3600;
export const DISPLAY_LINK_CACHE_MS = 55 * 60_000;

type Waiter = { resolve: (u: string | null) => void; reject: (e: unknown) => void };
const cache = new Map<string, { url: string; at: number }>();
const queues = new Map<string, Map<string, Waiter[]>>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const cachedSignedUrl = (bucket: string, path: string, now = Date.now()): string | null => {
  const hit = cache.get(`${bucket}/${path}`);
  if (!hit) return null;
  if (now - hit.at >= DISPLAY_LINK_CACHE_MS) { cache.delete(`${bucket}/${path}`); return null; }
  return hit.url;
};

/** Forget every remembered link (sign-out). */
export const clearSignedUrlCache = () => cache.clear();

function flush(bucket: string) {
  const queue = queues.get(bucket);
  queues.delete(bucket);
  timers.delete(bucket);
  if (!queue?.size) return;
  const paths = [...queue.keys()];
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    supabase.storage.from(bucket).createSignedUrls(chunk, DISPLAY_LINK_SECONDS)
      .then(({ data, error }) => {
        if (error) throw error;
        const byPath = new Map((data ?? []).map((d: { path: string | null; error: string | null; signedUrl: string }) => [d.path, d.error ? null : d.signedUrl]));
        const at = Date.now();
        for (const p of chunk) {
          const url = byPath.get(p) ?? null;
          if (url) cache.set(`${bucket}/${p}`, { url, at });
          queue.get(p)?.forEach((w) => w.resolve(url));
        }
      })
      .catch((err) => chunk.forEach((p) => queue.get(p)?.forEach((w) => w.reject(err))));
  }
}

export function signedDisplayUrl(bucket: string, path: string): Promise<string | null> {
  const hit = cachedSignedUrl(bucket, path);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve, reject) => {
    let queue = queues.get(bucket);
    if (!queue) { queue = new Map(); queues.set(bucket, queue); }
    queue.set(path, [...(queue.get(path) ?? []), { resolve, reject }]);
    if (!timers.has(bucket)) timers.set(bucket, setTimeout(() => flush(bucket), 10));
  });
}
