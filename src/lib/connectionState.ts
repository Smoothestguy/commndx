/** Which slim notice to show. "reconnecting" wins: without a role answer nothing else is trustworthy. */
export type ConnectionNotice = "reconnecting" | "failed-data" | null;
export function connectionNotice(input: { signedIn: boolean; roleError: boolean; failedQueries: number }): ConnectionNotice {
  if (!input.signedIn) return null;
  if (input.roleError) return "reconnecting";
  return input.failedQueries > 0 ? "failed-data" : null;
}
/** Wait before re-asking for failed data: 5s, 10s, 20s, then every 30s. */
export const dataRetryDelayMs = (attempt: number) => Math.min(30_000, 5_000 * 2 ** Math.max(0, attempt));
