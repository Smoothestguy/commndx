// One person's invite text, built only from that person's own row. Shared by the preview and the sender so
// what staff see is exactly what is texted. Pure functions: no database, no network.
import { cityState, distanceText, payText, positionText, renderInvite, startText, smsSegments, type InviteLang } from './inviteMessage.ts';

export type SendRow = {
  key: string; kind: 'worker' | 'applicant'; personnel_id: string | null; applicant_id: string | null; full_name: string; first_name: string | null;
  phone: string | null; lang: string; on_bench: boolean; miles: number | string | null; has_consent: boolean; hidden_reason: string | null;
  msg_position_id: string | null; msg_position_label: string | null; msg_pay: number | string | null;
};
export type PostingMeta = {
  title?: string | null; project_name?: string | null; start_at?: string | null; location?: string | null;
  project_city?: string | null; project_state?: string | null; own_coordinates?: boolean;
};
export type Templates = { en: string; es?: string | null };

/** Spanish only for people whose language is Spanish and only when a Spanish text exists; never a mix. */
export const langFor = (row: Pick<SendRow, 'lang'>, t: Templates): InviteLang => (row.lang === 'es' && (t.es ?? '').trim() ? 'es' : 'en');

export function buildInviteText(row: SendRow, meta: PostingMeta, t: Templates, link: string): { lang: InviteLang; text: string; chars: number; segments: number; unicode: boolean } {
  const lang = langFor(row, t);
  const text = renderInvite(lang === 'es' ? t.es! : t.en, {
    first_name: (row.first_name ?? '').trim(),
    location: cityState(meta.location, meta.project_city, meta.project_state),
    position: positionText(row.msg_position_label, lang),
    pay: row.msg_position_label ? payText(row.msg_pay == null ? null : Number(row.msg_pay)) : '',
    distance: distanceText(row.miles, !!meta.own_coordinates, lang),
    project: meta.project_name ?? '',
    start_date: startText(meta.start_at, lang),
    link,
  });
  return { lang, text, ...smsSegments(text) };
}

export type LinkRow = { id: string; recipient_key: string; phone: string; code_hash: string; language: string; job_posting_id: string; batch_id: string };

/**
 * Last check before a text leaves: the stored link must belong to the person being texted, to the phone being
 * texted, to this posting and Send click, and the text must carry exactly that link. Returns the reason on a mismatch.
 */
export function bindingProblem(a: {
  link: LinkRow | null; row: Pick<SendRow, 'key' | 'phone'>; currentPhone: string | null; to: string; text: string; code: string; codeHash: string;
  postingId: string; batchId: string; lang: InviteLang;
}): string | null {
  const { link, row } = a;
  if (!link) return 'link_missing';
  if (link.recipient_key !== row.key) return 'recipient_mismatch';
  if (!row.phone || link.phone !== row.phone) return 'phone_mismatch';
  if (a.currentPhone !== link.phone) return 'phone_changed';
  if (a.to !== `+1${link.phone}`) return 'destination_mismatch';
  if (link.code_hash !== a.codeHash) return 'code_mismatch';
  if (link.job_posting_id !== a.postingId || link.batch_id !== a.batchId) return 'batch_mismatch';
  if (link.language !== a.lang) return 'language_mismatch';
  if (a.text.split(`/i/${a.code}`).length !== 2) return 'link_not_in_text';
  return null;
}
