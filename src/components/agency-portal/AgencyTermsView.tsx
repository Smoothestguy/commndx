import { CADENCE_LABEL, LODGING_LABEL, money, otLine, shiftLine, type AgencyTerms } from '@/lib/agencyTaskOrder';
import { formatLocalDate } from '@/lib/dateUtils';

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="grid gap-0.5 py-2 sm:grid-cols-[12rem_1fr] sm:gap-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-sm">{children}</dd></div>
);

/** One issued version of an agency task order, exactly as it was frozen. */
export function AgencyTermsView({ terms: t }: { terms: AgencyTerms }) {
  const site = [t.site.name, [t.site.address, t.site.city, t.site.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  return (
    <div className="space-y-4" data-testid="agency-terms">
      <dl className="divide-y">
        <Row label="Site">{site || 'Not set'}</Row>
        <Row label="Dates">{t.start_date ? formatLocalDate(t.start_date, 'EEE, MMM d, yyyy') : 'Not set'}{t.end_date ? ` to ${formatLocalDate(t.end_date, 'EEE, MMM d, yyyy')}` : ''}</Row>
        <Row label="Shifts">{t.shifts.length ? <ul>{t.shifts.map((s, i) => <li key={i}>{shiftLine(s)}</li>)}</ul> : 'Not set'}</Row>
      </dl>
      <div>
        <h3 className="mb-2 text-sm font-medium">Positions and rates</h3>
        <ul className="divide-y rounded-md border" data-testid="agency-terms-positions">
          {t.positions.map((p) => (
            <li key={p.label} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-3 text-sm">
              <span className="min-w-0 break-words font-medium">{p.label}</span>
              <span className="text-muted-foreground">{p.headcount} {p.headcount === 1 ? 'person' : 'people'} · {money(p.agency_rate)}/hr · overtime x{p.ot_multiplier}</span>
            </li>
          ))}
        </ul>
      </div>
      <dl className="divide-y">
        <Row label="Overtime">{otLine(t)}</Row>
        <Row label="Per diem">{t.per_diem_rate ? `${money(t.per_diem_rate)} per person per day worked` : 'None'}</Row>
        <Row label="Lodging">{LODGING_LABEL[t.lodging]}{t.lodging === 'allowance' && t.lodging_rate ? `: ${money(t.lodging_rate)} per night` : ''}{t.lodging_note ? `. ${t.lodging_note}` : ''}</Row>
        <Row label="Mobilization / demobilization">{t.mob_demob === 'paid' ? `Paid${t.mob_demob_amount ? `: ${money(t.mob_demob_amount)} per person` : ''}` : 'Not paid'}{t.mob_demob_note ? `. ${t.mob_demob_note}` : ''}</Row>
        <Row label="Payment terms">{t.net_days != null ? `Net ${t.net_days} days from the invoice date` : t.payment_terms || 'Not set'}</Row>
        <Row label="Timesheet approval">{CADENCE_LABEL[t.timesheet_cadence]}</Row>
        <Row label="Company documents required">{t.company_requirements.length ? <ul className="list-disc pl-5">{t.company_requirements.map((r) => <li key={r.key}>{r.label}</li>)}</ul> : 'None'}</Row>
        <Row label="Required for each worker">{t.worker_requirements.length ? <ul className="list-disc pl-5">{t.worker_requirements.map((r) => <li key={r.key}>{r.label}</li>)}</ul> : 'None'}</Row>
      </dl>
      {t.terms_text && <div><h3 className="mb-2 text-sm font-medium">Additional terms</h3><p className="whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-sm">{t.terms_text}</p></div>}
    </div>
  );
}
