import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useAgencyAccountRequest, useAgencyAccounts, useSetAgencyAccount, type AgencyUserRow } from '@/hooks/useAgencyPortal';
import { ACCOUNT_STATUS, AGENCY_ROLE, REQUESTABLE_ROLES, REQUEST_STATUS, ROLE_HELP, accountActions, type AgencyRole } from '@/lib/agencyAccounts';

const fail = (e: unknown) => toast.error((e as Error).message);

/** Agency admin: who can sign in, ask Fairfield Response Group for a new account, and suspend, reactivate or cancel the agency's own sub-accounts. */
export function AgencyAccountsCard() {
  const q = useAgencyAccounts(true);
  const ask = useAgencyAccountRequest(), set = useSetAgencyAccount();
  const [form, setForm] = useState<{ full_name: string; email: string; role: AgencyRole }>({ full_name: '', email: '', role: 'agency_recruiter' });
  const [cancelling, setCancelling] = useState<AgencyUserRow | null>(null);
  const open = (q.data?.requests ?? []).filter((r) => r.status !== 'approved').slice(0, 8);
  return (
    <Card data-testid="agency-accounts">
      <CardHeader><CardTitle className="text-lg">Accounts for your team</CardTitle>
        <CardDescription>Ask for an account for each recruiter or coordinator. Fairfield Response Group approves each one before it is created and the invitation is sent. You can suspend, reactivate or cancel your sub-accounts yourself at any time.</CardDescription></CardHeader>
      <CardContent className="space-y-4">
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError || !q.data ? <p role="alert" className="text-sm text-destructive">Could not load the accounts. Reload to try again.</p> : <>
          <ul className="divide-y rounded-md border" data-testid="agency-portal-users">{q.data.accounts.map((u) => {
            const can = accountActions(u, 'agency_admin');
            return (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm" data-testid="agency-account">
                <div className="min-w-0"><p className="break-words font-medium">{u.full_name} <Badge variant="outline" className="ml-1">{AGENCY_ROLE[u.role]}</Badge></p>
                  <p className="break-all text-muted-foreground">{u.email}</p>
                  <p className="text-xs text-muted-foreground">{ACCOUNT_STATUS[u.status]}{u.last_sign_in_at ? ` · last sign-in ${new Date(u.last_sign_in_at).toLocaleDateString()}` : ''}</p></div>
                {can.length > 0 && <div className="flex flex-wrap gap-2">
                  {can.includes('suspend') && <Button size="sm" variant="outline" className="min-h-10" disabled={set.isPending} onClick={() => set.mutate({ id: u.id, to: 'suspended' }, { onSuccess: () => toast.success(`${u.full_name} is suspended and can no longer sign in`), onError: fail })}>Suspend</Button>}
                  {can.includes('reactivate') && <Button size="sm" className="min-h-10" disabled={set.isPending} onClick={() => set.mutate({ id: u.id, to: 'active' }, { onSuccess: () => toast.success(`${u.full_name} can sign in again`), onError: fail })}>Reactivate</Button>}
                  {can.includes('cancel') && <Button size="sm" variant="ghost" className="min-h-10" disabled={set.isPending} onClick={() => setCancelling(u)}>Cancel account</Button>}
                </div>}
              </li>
            );
          })}</ul>
          <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_11rem_auto] lg:items-end" data-testid="agency-account-form" onSubmit={(e) => { e.preventDefault();
            ask.mutate({ kind: 'ask', ...form, full_name: form.full_name.trim(), email: form.email.trim() }, { onSuccess: () => { toast.success('Request sent to Fairfield Response Group'); setForm({ full_name: '', email: '', role: form.role }); }, onError: fail }); }}>
            <div className="space-y-1"><Label htmlFor="acct-name">Name</Label><Input id="acct-name" value={form.full_name} required minLength={2} maxLength={120} autoComplete="off" onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="acct-email">Work email</Label><Input id="acct-email" type="email" value={form.email} required autoComplete="off" onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="acct-role">Role</Label>
              <Select value={form.role} onValueChange={(role) => setForm({ ...form, role: role as AgencyRole })}><SelectTrigger id="acct-role"><SelectValue /></SelectTrigger>
                <SelectContent>{REQUESTABLE_ROLES.map((r) => <SelectItem key={r} value={r}>{AGENCY_ROLE[r]}</SelectItem>)}</SelectContent></Select></div>
            <Button type="submit" className="min-h-10" disabled={ask.isPending}>{ask.isPending ? 'Sending…' : 'Ask for account'}</Button>
            <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">{AGENCY_ROLE[form.role]}: {ROLE_HELP[form.role]}</p>
          </form>
          {open.length > 0 && (
            <div className="space-y-1"><h3 className="text-sm font-medium">Your requests</h3>
              <ul className="divide-y rounded-md border" data-testid="agency-account-requests">{open.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <div className="min-w-0"><p className="break-words">{r.full_name} · {AGENCY_ROLE[r.role]}</p><p className="break-all text-muted-foreground">{r.email}</p>
                    {r.status === 'denied' && r.decision_note && <p className="break-words text-muted-foreground">Note from Fairfield Response Group: {r.decision_note}</p>}</div>
                  <div className="flex flex-wrap items-center gap-2"><Badge variant={r.status === 'pending' ? 'default' : 'outline'} className="whitespace-normal text-left">{REQUEST_STATUS[r.status]}</Badge>
                    {r.status === 'pending' && <Button size="sm" variant="ghost" className="min-h-10" disabled={ask.isPending} onClick={() => ask.mutate({ kind: 'cancel', id: r.id }, { onSuccess: () => toast.success('Request cancelled'), onError: fail })}>Cancel request</Button>}</div>
                </li>
              ))}</ul></div>
          )}
        </>}
      </CardContent>
      <AlertDialog open={!!cancelling} onOpenChange={(o) => { if (!o) setCancelling(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Cancel this account?</AlertDialogTitle>
            <AlertDialogDescription>{cancelling?.full_name} ({cancelling?.email}) will not be able to sign in again. To bring them back later you ask for a new account. What they did stays on record.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Keep account</AlertDialogCancel>
            <AlertDialogAction onClick={() => cancelling && set.mutate({ id: cancelling.id, to: 'revoked' }, { onSuccess: () => toast.success('Account cancelled'), onError: fail })}>Cancel account</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
