import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { StaffTaskOrder } from '@/hooks/useAgencyPortal';
import { TERMS_LABEL, termsState } from '@/lib/agencyTaskOrder';
import { formatLocalDate } from '@/lib/dateUtils';

const TONE = { draft: 'secondary', changed: 'destructive', awaiting: 'outline', accepted: 'default', closed: 'secondary' } as const;

/** One agency task order in a list: number, title, terms status and what is still missing. Office staff only. */
export function AgencyTaskOrderRow({ order: o, showSite, showAgency, counts, onOpen }: { order: StaffTaskOrder; showSite?: boolean; showAgency?: boolean; counts?: { proposed: number; approved: number; active: number }; onOpen: () => void }) {
  const state = termsState(o);
  const missing = o.company_documents.filter((d) => !d.on_file);
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 p-3" data-testid="agency-task-order-row">
      <div className="min-w-0 space-y-1">
        <p className="font-medium break-words">{o.number} · {o.title}</p>
        <p className="text-sm text-muted-foreground break-words">
          {[showAgency ? o.vendor_name : null, showSite ? [o.project_name, o.location_name].filter(Boolean).join(' · ') : null,
            o.start_date ? `${formatLocalDate(o.start_date)}${o.end_date ? ` to ${formatLocalDate(o.end_date)}` : ''}` : null,
            `${o.positions} position${o.positions === 1 ? '' : 's'}, ${o.headcount} people`].filter(Boolean).join(' · ')}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={TONE[state]}>{TERMS_LABEL[state]}{state === 'accepted' || state === 'awaiting' ? ` (v${o.current_version})` : ''}</Badge>
          {o.accepted_by && state === 'accepted' && <span className="text-xs text-muted-foreground">by {o.accepted_by.name}, {new Date(o.accepted_by.at).toLocaleDateString()}</span>}
          {counts && <Badge variant="outline" data-testid="ato-counts">{counts.proposed} proposed · {counts.approved} approved · {counts.active} active</Badge>}
          {missing.length > 0 && <Badge variant="outline">Missing: {missing.map((d) => d.label).join(', ')}</Badge>}
        </div>
      </div>
      <Button variant="outline" size="sm" className="min-h-10" onClick={onOpen}>Open</Button>
    </li>
  );
}
