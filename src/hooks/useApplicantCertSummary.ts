import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type CertSummary = { count: number; types: string[]; forklift: boolean };
export type CertSummaryMap = Record<string, CertSummary>;

const empty: CertSummaryMap = {};

/** One batched certifications lookup per list view (chunked to keep URLs short). */
export function useApplicantCertSummary(applicantIds: (string | null | undefined)[]) {
  const ids = [...new Set(applicantIds.filter(Boolean) as string[])].sort();
  const { data = empty } = useQuery({
    queryKey: ["applicant-cert-summary", ids],
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<CertSummaryMap> => {
      const out: CertSummaryMap = {};
      // A long list (the whole applicant pool) reads the table in pages instead of nine id-filtered requests in a row.
      const wanted = new Set(ids);
      const whole = ids.length > 300;
      for (let i = 0; ; i += whole ? 1000 : 150) {
        if (!whole && i >= ids.length) break;
        const base = supabase.from("applicant_certifications").select("applicant_id, cert_type, other_label");
        const { data, error } = whole ? await base.order("id").range(i, i + 999) : await base.in("applicant_id", ids.slice(i, i + 150));
        if (error) throw error;
        for (const c of data ?? []) {
          if (!c.applicant_id || !wanted.has(c.applicant_id)) continue;
          const label = c.cert_type === "Other" && c.other_label ? c.other_label : c.cert_type;
          const cur = (out[c.applicant_id] ??= { count: 0, types: [], forklift: false });
          cur.count += 1;
          if (label && !cur.types.includes(label)) cur.types.push(label);
          if (/forklift/i.test(`${c.cert_type} ${c.other_label ?? ""}`)) cur.forklift = true;
        }
        if (whole && (data?.length ?? 0) < 1000) break;
      }
      return out;
    },
  });
  return data;
}
