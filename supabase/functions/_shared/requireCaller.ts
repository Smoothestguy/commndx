// Caller check for server actions that run with full database rights.
// Accepts: another server function (service key), a scheduled job (cron secret), or a signed-in person whose role is allowed.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authenticateCronRequest } from './cron-auth.ts';

export type Caller = { uid: string | null; service: boolean; roles: string[]; /** A staffing agency portal login: never allowed through `callerAllowed`; agency functions check it themselves. */ agency?: boolean };

/** Office staff: everyone except workers, vendors and customer-only accounts. */
export const STAFF_ROLES = ['admin', 'manager', 'accounting', 'user'] as const;
export const MANAGER_ROLES = ['admin', 'manager'] as const;
export const ADMIN_ROLES = ['admin'] as const;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};
const deny = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Who is calling, or null when the request carries no valid credential. */
export async function getCaller(req: Request): Promise<Caller | null> {
  const auth = req.headers.get('Authorization') ?? '';
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key || !auth.startsWith('Bearer ')) return null;
  if (auth === `Bearer ${key}`) return { uid: null, service: true, roles: [] };
  if (Deno.env.get('LOVABLE_CRON_SECRET') && authenticateCronRequest(req) === null) return { uid: null, service: true, roles: [] };
  const db = createClient(url, key);
  const { data, error } = await db.auth.getUser(auth.slice(7));
  if (error || !data?.user) return null;
  const { data: rows } = await db.from('user_roles').select('role').eq('user_id', data.user.id);
  const roles = (rows ?? []).map((r: { role: string }) => r.role);
  // Agency portal logins hold the vendor role only. They may use the agency functions and nothing else.
  let agency = false;
  if (!roles.some((r: string) => (STAFF_ROLES as readonly string[]).includes(r))) {
    const { data: link, error: linkError } = await db.from('agency_portal_users').select('id').eq('user_id', data.user.id).limit(1);
    if (linkError) return null; // cannot tell: refuse rather than let an agency login through
    agency = !!link?.length;
  }
  return { uid: data.user.id, service: false, roles, agency };
}

export const callerAllowed = (caller: Caller | null, roles: readonly string[] | 'signed_in') =>
  !!caller && !caller.agency && (caller.service || roles === 'signed_in' || caller.roles.some((r) => roles.includes(r)));

/** Returns the caller, or the refusal to send back (401 signed out, 403 wrong role). */
export async function requireCaller(req: Request, roles: readonly string[] | 'signed_in'): Promise<Caller | Response> {
  const caller = await getCaller(req);
  if (!caller) return deny(401, 'Sign in required');
  if (!callerAllowed(caller, roles)) return deny(403, 'Not allowed');
  return caller;
}
