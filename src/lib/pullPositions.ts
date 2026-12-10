// Copy a location's "positions needed" into a posting. Only role and headcount travel:
// the location's bill rate is what the customer pays, never what a worker is paid, so pay starts empty.
export interface LocationNeed { role_label: string; headcount_needed: number }
export interface PulledPosition {
  rate_bracket_id: string | null;
  position_label: string;
  headcount: number;
  advertised_pay_rate: null;
  show_pay_publicly: boolean;
  notes: null;
  _isNewBracket?: boolean;
  _newBracketName?: string;
}

const norm = (s: string) => s.trim().toLowerCase();

export function positionsFromLocation(
  needs: LocationNeed[],
  brackets: { id: string; name: string }[],
  existingLabels: string[],
): PulledPosition[] {
  const taken = new Set(existingLabels.map(norm));
  const out: PulledPosition[] = [];
  for (const need of needs) {
    const label = need.role_label.trim();
    const headcount = Math.floor(Number(need.headcount_needed) || 0);
    if (!label || headcount < 1 || taken.has(norm(label))) continue;
    taken.add(norm(label));
    const bracket = brackets.find((b) => norm(b.name) === norm(label));
    out.push({
      rate_bracket_id: bracket?.id ?? null,
      position_label: bracket?.name ?? label,
      headcount,
      advertised_pay_rate: null,
      show_pay_publicly: true,
      notes: null,
      ...(bracket ? {} : { _isNewBracket: true, _newBracketName: label }),
    });
  }
  return out;
}
