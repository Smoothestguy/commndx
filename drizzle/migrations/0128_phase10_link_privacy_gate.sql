CREATE TABLE public.link_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_type text NOT NULL CHECK (contact_type IN ('phone', 'email')),
  contact text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  link_kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  last_used_at timestamptz
);
CREATE INDEX link_devices_contact_idx ON public.link_devices (contact, expires_at);
REVOKE ALL ON public.link_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.link_devices TO service_role;
ALTER TABLE public.link_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages link devices" ON public.link_devices FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TABLE public.link_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_kind text NOT NULL,
  link_hash text NOT NULL,
  contact_type text NOT NULL CHECK (contact_type IN ('phone', 'email')),
  contact text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  send_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  verified_at timestamptz
);
CREATE INDEX link_codes_link_idx ON public.link_codes (link_hash, created_at DESC);
CREATE INDEX link_codes_contact_idx ON public.link_codes (contact, created_at DESC);
REVOKE ALL ON public.link_codes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.link_codes TO service_role;
ALTER TABLE public.link_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Service role manages link codes" ON public.link_codes FOR ALL TO service_role USING (true) WITH CHECK (true);

-- True when one of the device keys the browser holds was verified (by a texted or emailed code) for one of
-- these contacts within the last 14 days. Only fingerprints are stored.
CREATE OR REPLACE FUNCTION public._link_device_ok(p_contacts text[], p_devices text[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(array_length(p_devices, 1), 0) BETWEEN 1 AND 8 AND EXISTS (
    SELECT 1 FROM public.link_devices d
     WHERE d.expires_at > now() AND d.contact = ANY (p_contacts)
       AND d.token_hash IN (SELECT encode(sha256(convert_to(x, 'UTF8')), 'hex') FROM unnest(p_devices) x WHERE length(x) BETWEEN 20 AND 100))
$$;
REVOKE ALL ON FUNCTION public._link_device_ok(text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._link_device_ok(text[], text[]) TO service_role;

-- Onboarding link: nothing about the person until this device entered the code sent to the phone (or email)
-- on file. Signed-in admins and managers are not asked.
CREATE OR REPLACE FUNCTION public.onboarding_link_open(p_token text, p_devices text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v jsonb := public.validate_onboarding_token(p_token);
  v_phone text; v_email text;
BEGIN
  IF v->>'status' IS DISTINCT FROM 'valid' THEN RETURN v; END IF;
  IF auth.uid() IS NOT NULL AND (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'manager'::public.app_role)) THEN RETURN v; END IF;
  v_phone := public.normalize_phone(v->'personnel'->>'phone');
  IF v_phone IS NOT NULL AND v_phone !~ '^[0-9]{10}$' THEN v_phone := NULL; END IF;
  v_email := lower(btrim(COALESCE(v->'personnel'->>'email', '')));
  IF v_email = '' OR v_email LIKE '%@no-email.%' OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN v_email := NULL; END IF;
  IF public._link_device_ok(array_remove(ARRAY[v_phone, v_email], NULL), p_devices) THEN RETURN v; END IF;
  RETURN jsonb_build_object('status', 'locked', 'expires_at', v->'token'->'expires_at',
    'channel', CASE WHEN v_phone IS NOT NULL THEN 'sms' WHEN v_email IS NOT NULL THEN 'email' END,
    'hint', CASE WHEN v_phone IS NOT NULL THEN right(v_phone, 4)
                 WHEN v_email IS NOT NULL THEN left(v_email, 1) || '•••@' || split_part(v_email, '@', 2) END);
END $$;
REVOKE ALL ON FUNCTION public.onboarding_link_open(text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_link_open(text, text[]) TO anon, authenticated, service_role;

-- Older quick-apply link: the job and the masked last 4 only.
CREATE OR REPLACE FUNCTION public.get_quick_apply_invite(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_row RECORD;
BEGIN
  SELECT q.expires_at, q.used_at, a.phone, p.public_token, p.is_open, q.job_posting_id,
         pto.title AS task_title, pr.name AS project_name, pr.city AS project_city, pr.state AS project_state
    INTO v_row
    FROM public.quick_apply_invites q
    JOIN public.applicants a ON a.id = q.applicant_id
    JOIN public.job_postings p ON p.id = q.job_posting_id
    LEFT JOIN public.project_task_orders pto ON pto.id = p.task_order_id
    LEFT JOIN public.projects pr ON pr.id = pto.project_id
   WHERE q.token = _token LIMIT 1;
  IF v_row IS NULL THEN RETURN jsonb_build_object('valid', false, 'reason', 'not_found'); END IF;
  IF v_row.expires_at < now() AND v_row.used_at IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired', 'public_token', v_row.public_token);
  END IF;
  RETURN jsonb_build_object('valid', true, 'used', v_row.used_at IS NOT NULL, 'locked', true,
    'public_token', v_row.public_token, 'posting_title', COALESCE(v_row.task_title, v_row.project_name),
    'last4', right(regexp_replace(COALESCE(v_row.phone, ''), '\D', '', 'g'), 4),
    'posting', jsonb_build_object('id', v_row.job_posting_id, 'public_token', v_row.public_token, 'is_open', v_row.is_open,
      'title', COALESCE(v_row.task_title, v_row.project_name), 'project_name', v_row.project_name,
      'project_city', v_row.project_city, 'project_state', v_row.project_state));
END $$;

CREATE OR REPLACE FUNCTION public.get_workforce_invite(_token text)
RETURNS TABLE(first_name text, last_name text, phone text, email text, job_posting_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT NULL::text, NULL::text, NULL::text, NULL::text, i.job_posting_id
    FROM public.quick_apply_invites i
   WHERE i.token = _token AND i.used_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > now())
   LIMIT 1;
$$;

-- Photo request link: confirms the link is live without naming the person.
CREATE OR REPLACE FUNCTION public.get_photo_request_info(_token text)
RETURNS TABLE(first_name text) LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT 'there'::text FROM public.photo_request_tokens t
   WHERE t.token = _token AND t.used_at IS NULL AND t.expires_at > now();
$$;

ALTER TABLE public.applications ADD COLUMN IF NOT EXISTS referrer_applicant_id uuid, ADD COLUMN IF NOT EXISTS shared_invite_link_id uuid;
COMMENT ON COLUMN public.applications.referrer_applicant_id IS 'Applicant whose personal invite was shared with this person (referral).';
COMMENT ON COLUMN public.applications.shared_invite_link_id IS 'Personal invite link that was forwarded to this applicant.';

CREATE OR REPLACE FUNCTION public.normalize_application_source(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE
    WHEN NULLIF(btrim(p), '') IS NULL THEN 'unknown'
    WHEN lower(btrim(p)) IN ('qr','direct','sms_invite','recall','nearby','past_workers','facebook','indeed','craigslist','referral','website','agency','jobs_text','shared_invite','other','unknown')
      THEN lower(btrim(p))
    ELSE 'other' END
$$;