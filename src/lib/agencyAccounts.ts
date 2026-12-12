// Agency portal logins: roles, statuses and what each role may open. The server enforces the same split
// (agency_portal_allowed_calls); this only decides what the portal shows.
export type AgencyRole = 'agency_admin' | 'agency_coordinator' | 'agency_recruiter';
export type AccountStatus = 'invited' | 'active' | 'suspended' | 'revoked';
export const AGENCY_ROLE: Record<AgencyRole, string> = { agency_admin: 'Agency admin', agency_coordinator: 'Coordinator', agency_recruiter: 'Recruiter' };
export const ACCOUNT_STATUS: Record<AccountStatus, string> = { invited: 'Invited, not signed in yet', active: 'Active', suspended: 'Suspended', revoked: 'Cancelled' };
export const REQUEST_STATUS = { pending: 'Waiting for Fairfield Response Group', approved: 'Approved', denied: 'Not approved', cancelled: 'Cancelled by you' } as const;
/** Sub-account roles an agency admin may ask for. */
export const REQUESTABLE_ROLES: AgencyRole[] = ['agency_recruiter', 'agency_coordinator'];
export const ROLE_HELP: Record<AgencyRole, string> = {
  agency_recruiter: 'Team only: adds workers, sends profile links, sees onboarding and roster status.',
  agency_coordinator: 'Team, proposals to sites, and a read-only view of hours and statements.',
  agency_admin: 'Everything, plus signing task orders, accounts and agency settings.',
};
export type AgencyArea = 'task_orders' | 'team' | 'hours' | 'invoices' | 'settings' | 'accounts';
const RANK: Record<AgencyRole, number> = { agency_recruiter: 1, agency_coordinator: 2, agency_admin: 3 };
const AREA_MIN: Record<AgencyArea, AgencyRole> = { task_orders: 'agency_recruiter', team: 'agency_recruiter', hours: 'agency_coordinator', invoices: 'agency_coordinator', settings: 'agency_admin', accounts: 'agency_admin' };
export const canOpen = (role: AgencyRole, area: AgencyArea) => RANK[role] >= RANK[AREA_MIN[area]];
/** What the agency admin (or an FF admin) may do with an account. Agency admins are managed by FF only. */
export function accountActions(a: { role: AgencyRole; status: AccountStatus }, by: 'agency_admin' | 'ff_admin'): ('suspend' | 'reactivate' | 'cancel')[] {
  if (a.status === 'revoked' || (by === 'agency_admin' && a.role === 'agency_admin')) return [];
  return a.status === 'suspended' ? ['reactivate', 'cancel'] : ['suspend', 'cancel'];
}
/** Logo checks done before upload; the server checks the file itself again. */
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const logoProblem = (f: { type: string; size: number }): string | null =>
  !LOGO_TYPES.includes(f.type) ? 'Use a PNG, JPEG or WebP image.' : f.size > LOGO_MAX_BYTES ? 'The logo must be 2 MB or smaller.' : null;
/** What the portal users list shows for an invitation: Invited, Signed in, or Expired (nobody signed in before it ran out). */
export type InviteState = 'invited' | 'signed_in' | 'expired';
export const INVITE_STATE: Record<InviteState, string> = { invited: 'Invited', signed_in: 'Signed in', expired: 'Expired' };
export function inviteState(u: { status: AccountStatus; last_sign_in_at?: string | null; invite_expires_at?: string | null }, now = Date.now()): InviteState | null {
  if (u.status === 'suspended' || u.status === 'revoked') return null;
  if (u.status === 'active' || u.last_sign_in_at) return 'signed_in';
  return u.invite_expires_at && new Date(u.invite_expires_at).getTime() < now ? 'expired' : 'invited';
}
