CREATE TABLE public.email_templates (
  template_key text PRIMARY KEY,
  subject_en text NOT NULL,
  preheader_en text NOT NULL DEFAULT '',
  body_en text NOT NULL,
  subject_es text NOT NULL,
  preheader_es text NOT NULL DEFAULT '',
  body_es text NOT NULL,
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.email_templates FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_templates TO authenticated;
GRANT ALL ON public.email_templates TO service_role;

ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff can read email templates" ON public.email_templates
  FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'user'::app_role)));

CREATE POLICY "Admins add email templates" ON public.email_templates
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)));

CREATE POLICY "Admins change email templates" ON public.email_templates
  FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)));

CREATE POLICY "Admins remove email templates" ON public.email_templates
  FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)));

CREATE POLICY "customer_ops_no_direct_access" ON public.email_templates
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))))
  WITH CHECK (NOT (SELECT public.is_customer_ops((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.email_templates_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_required text;
  v_uid uuid := auth.uid();
BEGIN
  IF NEW.template_key NOT IN ('onboarding_link','onboarding_resend','onboarding_complete','verification_code','application_edit','workforce_invite','portal_invitation') THEN
    RAISE EXCEPTION 'Unknown email template %', NEW.template_key;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.template_key <> OLD.template_key THEN
    RAISE EXCEPTION 'The email a wording belongs to cannot be changed';
  END IF;
  IF btrim(NEW.subject_en) = '' OR btrim(NEW.subject_es) = '' OR btrim(NEW.body_en) = '' OR btrim(NEW.body_es) = '' THEN
    RAISE EXCEPTION 'Subject and message are required in English and Spanish';
  END IF;
  IF length(NEW.subject_en) > 200 OR length(NEW.subject_es) > 200 OR length(NEW.preheader_en) > 200 OR length(NEW.preheader_es) > 200
     OR length(NEW.body_en) > 6000 OR length(NEW.body_es) > 6000 THEN
    RAISE EXCEPTION 'Email wording is too long';
  END IF;
  v_required := CASE NEW.template_key
    WHEN 'verification_code' THEN '{code}'
    WHEN 'onboarding_complete' THEN NULL
    ELSE '{link}' END;
  IF v_required IS NOT NULL AND (position(v_required IN NEW.body_en) = 0 OR position(v_required IN NEW.body_es) = 0) THEN
    RAISE EXCEPTION 'The message must keep % in English and Spanish', v_required;
  END IF;
  NEW.updated_at := now();
  IF v_uid IS NOT NULL THEN
    NEW.updated_by := v_uid;
    NEW.updated_by_name := (SELECT NULLIF(btrim(coalesce(p.first_name,'') || ' ' || coalesce(p.last_name,'')), '') FROM public.profiles p WHERE p.id = v_uid);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.email_templates_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER email_templates_guard
  BEFORE INSERT OR UPDATE ON public.email_templates
  FOR EACH ROW EXECUTE FUNCTION public.email_templates_guard();