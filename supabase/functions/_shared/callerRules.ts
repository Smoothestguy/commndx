// Pure rules for functions that were once open to any caller. No I/O here, so the app's tests can import it.

/** Text placed inside email HTML. */
export const escapeHtml = (v: unknown) =>
  String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Work order notice: the status always comes from the saved record. The previous status is believed only from
 *  another server function (the approval step); a signed-in person cannot claim an approval or rejection. */
export function poEvent(recordStatus: string, previousStatus: unknown, fromServer: boolean): string {
  const old = fromServer && typeof previousStatus === 'string' ? previousStatus : '';
  if (recordStatus === 'pending_approval') return 'po_submitted_for_approval';
  if (recordStatus === 'draft' && old === 'pending_approval') return 'po_approved';
  if (recordStatus === 'sent') return 'po_sent';
  if (recordStatus === 'cancelled' && old === 'pending_approval') return 'po_rejected';
  return 'po_status_changed';
}
export const statusLabel = (status: string) => String(status ?? '').replace(/[-_]/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());

export const INVITE_NOTICE_MINUTES = 60;
/** The "invitation accepted" email goes out only for an invitation that was really accepted within the last hour. */
export function invitationNoticeAllowed(inv: { status?: string | null; used_at?: string | null; invited_by?: string | null } | null, now: Date = new Date()): boolean {
  if (!inv || inv.status !== 'accepted' || !inv.used_at || !inv.invited_by) return false;
  const age = now.getTime() - new Date(inv.used_at).getTime();
  return Number.isFinite(age) && age >= -60_000 && age <= INVITE_NOTICE_MINUTES * 60_000;
}

/** Document check limits: defaults when the setting is missing or wrong. Mirrors `document_check_allowed` in the database. */
export const DOCUMENT_CHECK_DEFAULTS = { per_network_per_hour: 100, per_day: 1000 } as const;
