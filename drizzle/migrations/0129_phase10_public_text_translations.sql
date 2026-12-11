CREATE TABLE public.public_text_translations (
  source_hash text NOT NULL,
  lang text NOT NULL CHECK (lang IN ('es')),
  source text NOT NULL,
  translated text NOT NULL,
  job_posting_id uuid REFERENCES public.job_postings(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_hash, lang)
);
CREATE INDEX public_text_translations_posting_idx ON public.public_text_translations (job_posting_id);
REVOKE ALL ON public.public_text_translations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.public_text_translations TO service_role;
ALTER TABLE public.public_text_translations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages public translations" ON public.public_text_translations FOR ALL TO service_role USING (true) WITH CHECK (true);