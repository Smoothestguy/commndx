CREATE OR REPLACE FUNCTION public.guard_applicant_phone_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p text := public.normalize_phone(NEW.phone); other public.applicants%ROWTYPE;
BEGIN
  IF p IS NULL OR length(p) < 10 OR coalesce(current_setting('app.allow_shared_phone', true), '') = 'on' THEN RETURN NEW; END IF;
  SELECT * INTO other FROM public.applicants x
   WHERE public.normalize_phone(x.phone) = p AND x.merged_into_id IS NULL AND x.status::text <> 'archived'
   ORDER BY x.created_at LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'Another applicant already uses this phone number (% %). Open the existing applicant instead.', other.first_name, other.last_name
      USING ERRCODE = 'DP002';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_applicant_phone_insert() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_zz_applicant_phone_guard ON public.applicants;
CREATE TRIGGER trg_zz_applicant_phone_guard BEFORE INSERT ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.guard_applicant_phone_insert();

DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.submit_public_application(uuid,jsonb,jsonb,uuid)'::regprocedure);
  n := replace(d,
    'IF conflict=''email'' THEN UPDATE public.applicants SET phone=ph WHERE id=a.id; ELSE',
    'IF conflict=''email'' AND EXISTS(SELECT 1 FROM public.applicants x WHERE x.id<>a.id AND public.normalize_phone(x.phone)=ph AND x.merged_into_id IS NULL AND x.status::text<>''archived'') THEN
       INSERT INTO public.contact_review_items(source,reason,submitted_first_name,submitted_last_name,submitted_email,submitted_phone,matched_entity_type,matched_entity_id,submission_entity_type,submission_entity_id,job_posting_id)
       VALUES(''apply'',''phone_belongs_to_other_applicant'',btrim(p_applicant->>''first_name''),btrim(p_applicant->>''last_name''),e,nullif(ph,''''),''applicant'',a.id,''applicant'',a.id,p_posting);
      ELSIF conflict=''email'' THEN UPDATE public.applicants SET phone=ph WHERE id=a.id; ELSE');
  IF n = d THEN RAISE EXCEPTION 'submit_public_application verified-update anchor not found'; END IF;
  d := n;
  n := replace(d, 'ELSIF conflict=''phone'' THEN', 'ELSIF conflict=''phone'' THEN PERFORM set_config(''app.allow_shared_phone'',''on'',true);');
  IF n = d THEN RAISE EXCEPTION 'submit_public_application shared-phone anchor not found'; END IF;
  EXECUTE n;
END $$;

DO $$
DECLARE d text; n text;
BEGIN
  d := pg_get_functiondef('public.find_duplicate_applicant_groups()'::regprocedure);
  n := replace(d,
    'nullif(regexp_replace(regexp_replace(coalesce(phone,''''),''[^0-9]'','''',''g''),''^1([0-9]{10})$'',''\1''),'''') n_phone',
    'nullif(right(regexp_replace(coalesce(phone,''''),''[^0-9]'','''',''g''),10),'''') n_phone');
  IF n = d THEN RAISE EXCEPTION 'find_duplicate_applicant_groups anchor not found'; END IF;
  EXECUTE n;
END $$;

REVOKE SELECT ON public.company_settings FROM anon;
GRANT SELECT (id, company_name, legal_name, logo_url, address, city, state, zip, phone, email, website, invoice_footer, estimate_footer, default_form_template_id, created_at, updated_at) ON public.company_settings TO anon;

ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS capabilities_attempts integer NOT NULL DEFAULT 0;