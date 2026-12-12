import { useState } from 'react';
import { MISSING_PHOTO, NEEDS_FACE_CONSENT, agencyFormLabel } from '@/lib/agencyGaps';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Copy, Plus, ShieldCheck, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useUserRole } from '@/hooks/useUserRole';
import { useAgencyProposalsStaff, useAgencyTaskOrdersStaff, useAgencyTeamRequests, useAgencyUsers, useAgencyAccountRequestsStaff, useAgencySettings, useDecideAgencyAccountRequest, useSetAgencyAccount, useHandleAgencyTeamRequest, useInviteAgencyUser, useSetStaffingAgency, type AgencyUserRow } from '@/hooks/useAgencyPortal';
import { AgencyTaskOrderEditor } from './AgencyTaskOrderEditor';
import { AgencyTaskOrderRow } from './AgencyTaskOrderRow';
import { AgencyProposalsCard } from './AgencyProposalsCard';
import { AgencyInvoicesCard } from './AgencyInvoicesCard';
import { usePersonnelByVendor } from '@/integrations/supabase/hooks/usePersonnel';
import { proposalCounts } from '@/lib/agencyTaskOrder';
import { ACCOUNT_STATUS, AGENCY_ROLE, INVITE_STATE, accountActions, inviteState } from '@/lib/agencyAccounts';
import { InviteAgencyAdminDialog } from './InviteAgencyAdminDialog';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const loginUrl = () => `${window.location.origin}/vendor/agency/login`;

/** Vendor → Agency: staffing-agency switch, who may sign in to the agency portal, and the agency's task orders. */
export function AgencyTab({ vendorId, vendorName, isAgency }: { vendorId: string; vendorName: string; isAgency: boolean }) {
  const { isAdmin, isManager } = useUserRole();
  const canManage = isAdmin || isManager;
  const setAgency = useSetStaffingAgency(vendorId);
  const users = useAgencyUsers(isAgency && canManage ? vendorId : undefined);
  const orders = useAgencyTaskOrdersStaff({ vendorId }, isAgency && canManage);
  const invite = useInviteAgencyUser(vendorId);
  const [form, setForm] = useState({ full_name: '', email: '', phone: '', role: 'agency_admin' });
  const [removing, setRemoving] = useState<AgencyUserRow | null>(null);
  const [inviting, setInviting] = useState<AgencyUserRow | 'new' | null>(null);
  // Who finished the agency's own onboarding form (never FF employee onboarding).
  // Owner rule: per worker only the agency form's status and "Missing: photo"; FRG employee items never count for them.
  const onboarded = useQuery({ queryKey: ['agency-worker-onboarding', vendorId], enabled: isAgency && canManage, queryFn: async () => {
    const { data, error } = await (supabase as any).rpc('agency_team_status', { p_vendor: vendorId });
    if (error) throw error; return new Map(((data ?? []) as { id: string; form_complete: boolean; missing_photo: boolean; needs_face_consent?: boolean }[]).map((r) => [r.id, r]));
  } });
  const reviews = useAgencyTeamRequests(isAgency && canManage ? vendorId : undefined), handle = useHandleAgencyTeamRequest(vendorId);
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const proposals = useAgencyProposalsStaff({ vendorId }, isAgency && canManage);
  const accountRequests = useAgencyAccountRequestsStaff(isAgency && canManage ? vendorId : undefined), decideRequest = useDecideAgencyAccountRequest(vendorId), setAccount = useSetAgencyAccount(vendorId);
  const shown = useAgencySettings(vendorId, isAgency && canManage);
  const counts = proposalCounts(proposals.data ?? []);

  const team = usePersonnelByVendor(isAgency && canManage ? vendorId : undefined);
  const teamPeople = (team.data ?? []).filter((p) => !(p as { deleted_at?: string | null }).deleted_at && !(p as { merged_into_id?: string | null }).merged_into_id);
  if (!canManage) return <p className="text-sm text-muted-foreground">Agency portal settings are available to admins and managers.</p>;
  const copyLink = async () => { try { await navigator.clipboard.writeText(loginUrl()); toast.success('Sign-in link copied'); } catch { toast.error('Could not copy. The link is ' + loginUrl()); } };
  const send = () => invite.mutate({ ...form, email: form.email.trim(), full_name: form.full_name.trim() }, {
    onSuccess: () => { setForm({ full_name: '', email: '', phone: '', role: form.role }); toast.success('Access added. Send them the sign-in link.'); },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <Label htmlFor="is-agency" className="text-base font-medium">Agency portal enabled</Label>
            <p className="text-sm text-muted-foreground">Turns on the agency portal for this subcontractor: portal sign-ins, task orders and the worker form. Its workers are paid through its invoice either way.</p>
          </div>
          <Switch id="is-agency" checked={isAgency} disabled={setAgency.isPending} onCheckedChange={(on) => setAgency.mutate(on, { onError: (e) => toast.error((e as Error).message) })} />
        </CardContent>
      </Card>

      {isAgency && <>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Agency team{team.data ? ` (${teamPeople.length})` : ''}</CardTitle>
            <CardDescription>Everyone linked to {vendorName}. Each of them shows "Subcontractor: {vendorName}" on their profile, on site rosters and in the People and Workforce lists.</CardDescription>
          </CardHeader>
          <CardContent>
            {team.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : team.isError ? <p role="alert" className="text-sm text-destructive">Could not load the team.</p>
              : !teamPeople.length ? <p className="text-sm text-muted-foreground">Nobody is linked to this agency yet.</p>
              : <ul className="divide-y rounded-md border" data-testid="agency-team-staff">{teamPeople.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 p-3 text-sm">
                  <Link to={`/personnel/${p.id}`} className="min-w-0 break-words font-medium hover:underline">{p.first_name} {p.last_name}</Link>
                  <span className="flex flex-wrap items-center gap-2 text-muted-foreground">{onboarded.data?.get(p.id) && <Badge variant={onboarded.data.get(p.id)!.form_complete ? 'secondary' : 'outline'} className="font-normal" data-testid="staff-form-status">{agencyFormLabel(onboarded.data.get(p.id)!.form_complete)}</Badge>}{onboarded.data?.get(p.id)?.missing_photo && <Badge variant="outline" className="border-warning/60 font-normal text-warning" data-testid="staff-missing-photo">{MISSING_PHOTO}</Badge>}{onboarded.data?.get(p.id)?.needs_face_consent && <Badge variant="outline" className="border-warning/60 font-normal text-warning" data-testid="staff-face-consent">{NEEDS_FACE_CONSENT}</Badge>}{p.phone && <span>{p.phone}</span>}{p.status !== 'active' && <Badge variant="outline" className="font-normal">{p.status === 'do_not_hire' ? 'Do not hire' : 'Inactive'}</Badge>}</span>
                </li>))}</ul>}
          </CardContent>
        </Card>
        {!!accountRequests.data?.length && (
          <Card data-testid="agency-account-queue">
            <CardHeader><CardTitle className="text-lg">Account requests to approve ({accountRequests.data.length})</CardTitle>
              <CardDescription>{vendorName} asked for these portal accounts. Nothing exists until an admin approves: approval creates the account and emails the invitation.</CardDescription></CardHeader>
            <CardContent><ul className="divide-y rounded-md border">{accountRequests.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0"><p className="break-words font-medium">{r.full_name} <Badge variant="outline" className="ml-1">{AGENCY_ROLE[r.role]}</Badge></p>
                  <p className="break-all text-muted-foreground">{r.email} · asked {new Date(r.requested_at).toLocaleDateString()}</p></div>
                {isAdmin ? <div className="flex flex-wrap gap-2">
                  <Button size="sm" className="min-h-10" disabled={decideRequest.isPending} onClick={() => decideRequest.mutate({ id: r.id, approve: true },
                    { onSuccess: (x) => toast.success(x.test ? 'Approved. Made-up agency: no invitation was emailed.' : x.invited ? 'Approved. The invitation was emailed.' : 'Approved, but the invitation email failed. Give them the sign-in link.'), onError: (e) => toast.error((e as Error).message) })}>Approve and invite</Button>
                  <Button size="sm" variant="outline" className="min-h-10" disabled={decideRequest.isPending} onClick={() => decideRequest.mutate({ id: r.id, approve: false }, { onSuccess: () => toast.success('Request denied'), onError: (e) => toast.error((e as Error).message) })}>Deny</Button>
                </div> : <span className="text-muted-foreground">An admin approves these.</span>}
              </li>))}</ul></CardContent>
          </Card>
        )}
        {shown.data && (shown.data.display_name || shown.data.contact_name || shown.data.contact_phone || shown.data.logo_url) && (
          <Card data-testid="agency-settings-shown">
            <CardHeader><CardTitle className="text-lg">What the agency shows</CardTitle><CardDescription>Set by the agency admin in the portal. It appears in their portal and on their workers' pages; it does not change this vendor record.</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap items-center gap-4 text-sm">
              {shown.data.logo_url && <img src={shown.data.logo_url} alt={`${vendorName} logo`} className="h-16 w-16 rounded border bg-white object-contain p-1" />}
              <p className="min-w-0 break-words">{[shown.data.display_name && `Name shown: ${shown.data.display_name}`, shown.data.contact_name && `Contact: ${shown.data.contact_name}`, shown.data.contact_phone && `Phone: ${shown.data.contact_phone}`].filter(Boolean).join(' · ')}</p>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg"><ShieldCheck className="h-5 w-5" aria-hidden />Portal users</CardTitle>
            <CardDescription>People at {vendorName} who may sign in. Everyone signs in with a code sent to their email. Agency admins also enter a second code texted to their mobile. There is no password.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {users.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : users.isError ? <p role="alert" className="text-sm text-destructive">Could not load portal users.</p>
              : !users.data?.length ? <p className="text-sm text-muted-foreground">Nobody has portal access yet.</p>
              : <ul className="divide-y rounded-md border" data-testid="agency-users">
                {users.data.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <div className="font-medium break-words">{u.full_name} <Badge variant="outline" className="ml-1">{AGENCY_ROLE[u.role]}</Badge></div>
                      <p className="text-sm text-muted-foreground break-all">{u.email}</p>
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" data-testid="agency-user-status">
                        {inviteState(u) ? <Badge variant={inviteState(u) === 'expired' ? 'destructive' : inviteState(u) === 'signed_in' ? 'secondary' : 'outline'}>{INVITE_STATE[inviteState(u)!]}</Badge> : <span>{ACCOUNT_STATUS[u.status]}</span>}
                        {u.last_sign_in_at ? <span>last sign-in {new Date(u.last_sign_in_at).toLocaleDateString()}</span>
                          : u.invite_sent_at ? <span>invitation sent {new Date(u.invite_sent_at).toLocaleDateString()}{u.invite_email_ok === false ? ' · email failed' : ''}{u.invite_text_ok === false ? ' · text failed' : ''}</span>
                          : u.status === 'invited' ? <span>no invitation sent yet</span> : null}
                      </p>
                    </div>
                    {isAdmin && <div className="flex flex-wrap gap-2">
                      {u.status === 'invited' && u.role === 'agency_admin' && <Button variant="outline" size="sm" className="min-h-10" onClick={() => setInviting(u)}>{u.invite_sent_at ? 'Resend' : 'Send invitation'}</Button>}
                      {accountActions(u, 'ff_admin').includes('suspend') && <Button variant="outline" size="sm" className="min-h-10" disabled={setAccount.isPending} onClick={() => setAccount.mutate({ id: u.id, to: 'suspended' }, { onSuccess: () => toast.success(`${u.full_name} is suspended`), onError: (e) => toast.error((e as Error).message) })}>Suspend</Button>}
                      {accountActions(u, 'ff_admin').includes('reactivate') && <Button size="sm" className="min-h-10" disabled={setAccount.isPending} onClick={() => setAccount.mutate({ id: u.id, to: 'active' }, { onSuccess: () => toast.success(`${u.full_name} can sign in again`), onError: (e) => toast.error((e as Error).message) })}>Reactivate</Button>}
                      {accountActions(u, 'ff_admin').includes('cancel') && <Button variant="ghost" size="sm" className="min-h-10" onClick={() => setRemoving(u)}>Cancel account</Button>}
                    </div>}
                  </li>
                ))}
              </ul>}
            {isAdmin ? (
              <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_10rem_11rem_auto] lg:items-end" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <div className="space-y-1"><Label htmlFor="agency-user-name">Name</Label><Input id="agency-user-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required minLength={2} maxLength={120} /></div>
                <div className="space-y-1"><Label htmlFor="agency-user-email">Email</Label><Input id="agency-user-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
                <div className="space-y-1"><Label htmlFor="agency-user-phone">Mobile{form.role === 'agency_admin' ? '' : ' (optional)'}</Label><Input id="agency-user-phone" type="tel" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required={form.role === 'agency_admin'} /></div>
                <div className="space-y-1"><Label htmlFor="agency-user-role">Role</Label>
                  <Select value={form.role} onValueChange={(role) => setForm({ ...form, role })}><SelectTrigger id="agency-user-role"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="agency_admin">Agency admin</SelectItem><SelectItem value="agency_coordinator">Coordinator</SelectItem><SelectItem value="agency_recruiter">Recruiter</SelectItem></SelectContent></Select></div>
                <Button type="submit" className="min-h-10" disabled={invite.isPending}><UserPlus className="mr-2 h-4 w-4" aria-hidden />Add access</Button>
                <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5">Agency admins sign task orders, invoice and manage the agency's accounts and settings. Coordinators handle the team, proposals and weekly time. Recruiters handle the team only. The agency admin can also ask for accounts from the portal; those wait for your approval below. Adding access here sends nothing: give them the sign-in link, or use Invite agency admin to preview and send an email and a text.</p>
              </form>
            ) : <p className="text-sm text-muted-foreground">Only admins can add or remove portal users.</p>}
            {isAdmin && <Button type="button" className="mr-2 min-h-10" onClick={() => setInviting('new')}><UserPlus className="mr-2 h-4 w-4" aria-hidden />Invite agency admin</Button>}
            {inviting && <InviteAgencyAdminDialog vendorId={vendorId} vendorName={vendorName} resend={inviting === 'new' ? null : inviting} onClose={() => setInviting(null)} />}
            <Button type="button" variant="outline" className="min-h-10" onClick={copyLink}><Copy className="mr-2 h-4 w-4" aria-hidden />Copy sign-in link</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div><CardTitle className="text-lg">Agency task orders</CardTitle><CardDescription>What FF pays {vendorName} per site, and the task order is the agreement. The agency can sign it in the portal; unsigned blocks nothing.</CardDescription></div>
            <Button className="min-h-10" onClick={() => setEditing('new')}><Plus className="mr-2 h-4 w-4" aria-hidden />New task order</Button>
          </CardHeader>
          <CardContent>
            {orders.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : orders.isError ? <p role="alert" className="text-sm text-destructive">Could not load task orders.</p>
              : !orders.data?.length ? <p className="text-sm text-muted-foreground">No agency task orders yet.</p>
              : <ul className="divide-y rounded-md border" data-testid="agency-task-orders">{orders.data.map((o) => <AgencyTaskOrderRow key={o.id} order={o} showSite counts={counts[o.id] ?? { proposed: 0, approved: 0, active: 0 }} onOpen={() => setEditing(o.id)} />)}</ul>}
          </CardContent>
        </Card>
        <AgencyProposalsCard rows={proposals.data} loading={proposals.isLoading} failed={proposals.isError} />
        {orders.data && <AgencyInvoicesCard key={orders.data.map((o) => o.id).join()} vendorId={vendorId} vendorName={vendorName} orders={orders.data} canApprove={isAdmin} />}
        {!!reviews.data?.length && (
          <Card>
            <CardHeader><CardTitle className="text-lg">Team additions to review</CardTitle>
              <CardDescription>{vendorName} tried to add someone whose phone is already in our records. Nobody was created, and the agency was only told that FF will review. Link the existing person to this agency from their profile if that is right.</CardDescription></CardHeader>
            <CardContent><ul className="divide-y rounded-md border" data-testid="agency-team-reviews">{reviews.data.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <div className="min-w-0"><p className="break-words font-medium">{r.first_name} {r.last_name} · phone ending {r.phone.slice(-4)}</p>
                  <p className="text-muted-foreground">{r.reason} · {new Date(r.created_at).toLocaleDateString()}</p>
                  {r.matched_personnel_id && <Link className="text-primary underline underline-offset-4" to={`/personnel/${r.matched_personnel_id}`}>Open the person on file</Link>}</div>
                <Button variant="outline" size="sm" className="min-h-10" disabled={handle.isPending} onClick={() => handle.mutate(r.id, { onSuccess: () => toast.success('Marked handled'), onError: (e) => toast.error((e as Error).message) })}>Mark handled</Button>
              </li>))}</ul></CardContent>
          </Card>
        )}
      </>}

      {editing && <AgencyTaskOrderEditor key={editing} vendorId={vendorId} vendorName={vendorName} orderId={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Cancel this account?</AlertDialogTitle>
            <AlertDialogDescription>{removing?.full_name} ({removing?.email}) will not be able to sign in again. Signed task orders and history stay.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => removing && setAccount.mutate({ id: removing.id, to: 'revoked' }, { onSuccess: () => toast.success('Account cancelled'), onError: (e) => toast.error((e as Error).message) })}>Cancel account</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
