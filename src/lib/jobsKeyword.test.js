import { expect, it } from 'bun:test';
import { decideJobsReply, isJobsKeyword, NO_JOBS_TEXT } from '../../supabase/functions/_shared/applyShortcuts';
const links = [1, 2, 3, 4].map((i) => ({ title: `Job ${i}`, url: `https://x/apply/p${i}?t=abc${i}` }));
it('matches only exact keywords', () => {
  for (const k of ['JOBS', 'jobs', ' Job ', 'trabajo', 'TRABAJOS']) expect(isJobsKeyword(k)).toBe(true);
  for (const k of ['jobs please', 'any jobs?', 'STOP', '', 'trabajo hoy']) expect(isJobsKeyword(k)).toBe(false);
});
it('never replies to an opted-out number', () => expect(decideJobsReply({ body: 'JOBS', optedOut: true, links })).toEqual({ reply: null, reason: 'opted_out' }));
it('replies with at most three postings', () => { const d = decideJobsReply({ body: 'trabajos', optedOut: false, links }); expect(d.reply).toContain('Job 3'); expect(d.reply).not.toContain('Job 4'); });
it('no open postings sends the bilingual no-jobs text', () => expect(decideJobsReply({ body: 'job', optedOut: false, links: [] }).reply).toBe(NO_JOBS_TEXT));
