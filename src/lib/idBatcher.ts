/**
 * Turns "one request per row" into "one request per screen": every id asked for within the same moment is
 * collected and fetched together (in chunks), and each caller gets its own row back (or null when there is none).
 */
export function createIdBatcher<T>(fetchMany: (ids: string[]) => Promise<T[]>, idOf: (row: T) => string, { chunk = 150, waitMs = 10 } = {}) {
  type Waiter = { resolve: (row: T | null) => void; reject: (e: unknown) => void };
  let queue = new Map<string, Waiter[]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    const batch = queue; queue = new Map(); timer = null;
    const ids = [...batch.keys()];
    for (let i = 0; i < ids.length; i += chunk) {
      const part = ids.slice(i, i + chunk);
      fetchMany(part).then((rows) => {
        const byId = new Map(rows.map((r) => [idOf(r), r]));
        for (const id of part) batch.get(id)?.forEach((w) => w.resolve(byId.get(id) ?? null));
      }).catch((e) => part.forEach((id) => batch.get(id)?.forEach((w) => w.reject(e))));
    }
  };
  return (id: string): Promise<T | null> => new Promise((resolve, reject) => {
    queue.set(id, [...(queue.get(id) ?? []), { resolve, reject }]);
    if (!timer) timer = setTimeout(flush, waitMs);
  });
}
