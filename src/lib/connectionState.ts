/** Which slim notice to show. "reconnecting" wins: without a role answer nothing else is trustworthy. */
export type ConnectionNotice = "reconnecting" | "failed-data" | null;
export function connectionNotice(input: { signedIn: boolean; roleError: boolean; failedQueries: number }): ConnectionNotice {
  if (!input.signedIn) return null;
  if (input.roleError) return "reconnecting";
  return input.failedQueries > 0 ? "failed-data" : null;
}
/** Wait before re-asking for failed data: 5s, 10s, 20s, then every 30s. */
export const dataRetryDelayMs = (attempt: number) => Math.min(30_000, 5_000 * 2 ** Math.max(0, attempt));

/** "No rows" from `.single()` (PostgREST PGRST116, HTTP 406): the record does not exist. A final answer, not a connection problem. */
export const isFinalAnswer = (error: unknown): boolean => !!error && typeof error === "object" && (error as { code?: unknown }).code === "PGRST116";
/** QueryClient default: never re-ask for a missing record; real network and server errors keep the normal three retries. */
export const queryRetry = (failureCount: number, error: unknown): boolean => !isFinalAnswer(error) && failureCount < 3;

type QueryLike = { state: { status: string; fetchStatus: string; error: unknown } };
/** A query the bar may ask for again: it ended in an error that is not a final answer. */
export const shouldRefetch = (q: QueryLike): boolean => q.state.status === "error" && !isFinalAnswer(q.state.error);
/**
 * A query that counts as a connection failure. A refetch of a query with no data puts it back to "pending" and
 * clears its error, so `remembered` (its last outcome was a real failure) keeps it counted until data loads.
 */
export const isConnectionFailure = (q: QueryLike, remembered: boolean): boolean =>
  q.state.status === "error" ? !isFinalAnswer(q.state.error) : remembered && q.state.status === "pending" && q.state.fetchStatus !== "idle";

type CacheEvent = { type: string; query?: object; action?: { type?: string; error?: unknown } };
/** Keeps each query's last outcome: set by a real failure, cleared by loaded data or a final answer. Cancelled fetches are ignored. */
export function rememberOutcome(failures: WeakMap<object, true>, event: CacheEvent): void {
  if (event.type !== "updated" || !event.query) return;
  if (event.action?.type === "success") failures.delete(event.query);
  if (event.action?.type !== "error") return;
  const error = event.action.error;
  if (error && typeof error === "object" && ("revert" in error || "silent" in error)) return;
  if (isFinalAnswer(error)) failures.delete(event.query); else failures.set(event.query, true);
}

/**
 * One step of the automatic retry. While a refetch is running nothing is scheduled and the count is kept, so the
 * waits really are 5s, 10s, 20s, then 30s; the count returns to zero only once nothing is failing.
 */
export function backoffStep(attempt: number, input: { failing: boolean; busy: boolean }): { attempt: number; waitMs: number | null } {
  if (input.busy) return { attempt, waitMs: null };
  if (!input.failing) return { attempt: 0, waitMs: null };
  return { attempt, waitMs: dataRetryDelayMs(attempt) };
}
