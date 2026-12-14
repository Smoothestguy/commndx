/**
 * One answer for everyone who asks the same read-only question within `ttlMs`.
 * For small look-ups that several parts of a screen each make for themselves (own pay rate, today's sessions):
 * the first caller sends the request, the others get the same promise. A failed request is never kept.
 */
const held = new Map<string, { at: number; promise: Promise<unknown> }>();

export function sharedRequest<T>(key: string, ttlMs: number, run: () => PromiseLike<T>, now = Date.now()): Promise<T> {
  const hit = held.get(key);
  if (hit && now - hit.at < ttlMs) return hit.promise as Promise<T>;
  const promise = Promise.resolve(run());
  const entry = { at: now, promise };
  held.set(key, entry);
  promise.catch(() => { if (held.get(key) === entry) held.delete(key); });
  return promise;
}

/** Forget everything (sign-out). */
export const clearSharedRequests = () => held.clear();
