-- 1. Explicit staffing-agency marker -------------------------------------------------------------------------------
ALTER TABLE public.vendors ADD COLUMN is_staffing_agency boolean NOT NULL DEFAULT false;
UPDATE public.vendors v SET is_staffing_agency = true
 WHERE v.deleted_at IS NULL
   AND (SELECT count(*) FROM public.personnel q WHERE q.vendor_id = v.id AND q.deleted_at IS NULL AND q.merged_into_id IS NULL) > 1;

CREATE OR REPLACE FUNCTION public.personnel_kind(p_id uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT CASE
           WHEN p.user_id IS NOT NULL AND public.is_office_staff(p.user_id) THEN 'office'
           WHEN p.employer_customer_id IS NOT NULL THEN 'customer'
           WHEN p.vendor_id IS NOT NULL AND (
                  (SELECT v.is_staffing_agency FROM public.vendors v WHERE v.id = p.vendor_id)
                  OR (SELECT count(*) FROM public.personnel q WHERE q.vendor_id = p.vendor_id AND q.deleted_at IS NULL AND q.merged_into_id IS NULL) > 1
                ) THEN 'agency'
           ELSE 'contract' END
    FROM public.personnel p WHERE p.id = p_id;
$function$;

-- 2. Sign-in codes may be issued for the agency portal -----------------------------------------------------------
DO $do$
DECLARE c text;
BEGIN
  SELECT conname INTO c FROM pg_constraint WHERE conrelid = 'public.contact_verification_codes'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%purpose%';
  IF c IS NOT NULL THEN EXECUTE format('ALTER TABLE public.contact_verification_codes DROP CONSTRAINT %I', c); END IF;
END $do$;
ALTER TABLE public.contact_verification_codes ADD CONSTRAINT contact_verification_codes_purpose_check
  CHECK (purpose = ANY (ARRAY['onboarding'::text, 'registration'::text, 'apply'::text, 'agency_portal'::text]));

-- 3. Agency portal users ------------------------------------------------------------------------------------------
CREATE TABLE public.agency_portal_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  user_id uuid,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND email LIKE '%_@_%'),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 120),
  role text NOT NULL CHECK (role IN ('agency_admin', 'agency_coordinator')),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'revoked')),
  invited_by uuid, invited_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz, last_sign_in_at timestamptz,
  revoked_at timestamptz, revoked_by uuid
);
CREATE UNIQUE INDEX agency_portal_users_email_live ON public.agency_portal_users (email) WHERE status <> 'revoked';
CREATE INDEX agency_portal_users_vendor ON public.agency_portal_users (vendor_id);
CREATE INDEX agency_portal_users_user ON public.agency_portal_users (user_id) WHERE status = 'active';
GRANT SELECT ON public.agency_portal_users TO authenticated;
GRANT ALL ON public.agency_portal_users TO service_role;
ALTER TABLE public.agency_portal_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers view agency portal users" ON public.agency_portal_users FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));

CREATE FUNCTION public.agency_vendor_for(_user uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT u.vendor_id FROM public.agency_portal_users u JOIN public.vendors v ON v.id = u.vendor_id
   WHERE u.user_id = _user AND u.status = 'active' AND v.is_staffing_agency AND v.deleted_at IS NULL AND v.status = 'active' LIMIT 1;
$fn$;
CREATE FUNCTION public.agency_role_for(_user uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT u.role FROM public.agency_portal_users u WHERE u.user_id = _user AND u.status = 'active' AND u.vendor_id = public.agency_vendor_for(_user) LIMIT 1;
$fn$;
REVOKE ALL ON FUNCTION public.agency_vendor_for(uuid), public.agency_role_for(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_vendor_for(uuid), public.agency_role_for(uuid) TO service_role;

-- 4. Agency task orders -------------------------------------------------------------------------------------------
CREATE SEQUENCE public.agency_task_order_seq;
CREATE TABLE public.agency_task_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  location_id uuid NOT NULL REFERENCES public.project_locations(id),
  number text NOT NULL UNIQUE DEFAULT ('ATO-' || lpad(nextval('public.agency_task_order_seq')::text, 4, '0')),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 160),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'issued', 'accepted', 'closed', 'cancelled')),
  start_date date, end_date date,
  shifts jsonb NOT NULL DEFAULT '[]'::jsonb,
  per_diem_rate numeric CHECK (per_diem_rate IS NULL OR per_diem_rate >= 0),
  lodging text NOT NULL DEFAULT 'not_included' CHECK (lodging IN ('not_included', 'provided_by_ff', 'allowance')),
  lodging_rate numeric CHECK (lodging_rate IS NULL OR lodging_rate >= 0),
  lodging_note text,
  mob_demob text NOT NULL DEFAULT 'not_paid' CHECK (mob_demob IN ('not_paid', 'paid')),
  mob_demob_amount numeric CHECK (mob_demob_amount IS NULL OR mob_demob_amount >= 0),
  mob_demob_note text,
  payment_terms text, timesheet_cadence text NOT NULL DEFAULT 'weekly' CHECK (timesheet_cadence IN ('weekly', 'biweekly')),
  terms_text text,
  current_version integer NOT NULL DEFAULT 0, issued_at timestamptz,
  accepted_version integer, accepted_at timestamptz,
  created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX agency_task_orders_vendor ON public.agency_task_orders (vendor_id);
CREATE INDEX agency_task_orders_location ON public.agency_task_orders (location_id);

CREATE TABLE public.agency_task_order_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 2 AND 120),
  headcount integer NOT NULL CHECK (headcount > 0),
  agency_rate numeric NOT NULL CHECK (agency_rate >= 0),
  ot_multiplier numeric NOT NULL DEFAULT 1.5 CHECK (ot_multiplier >= 1 AND ot_multiplier <= 3),
  rate_bracket_id uuid REFERENCES public.project_rate_brackets(id),
  sort integer NOT NULL DEFAULT 0
);
CREATE INDEX agency_to_positions_order ON public.agency_task_order_positions (task_order_id);
CREATE INDEX agency_to_positions_bracket ON public.agency_task_order_positions (rate_bracket_id);

CREATE TABLE public.agency_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('company', 'worker')),
  key text NOT NULL CHECK (key ~ '^[a-z0-9_]{2,40}$'),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 2 AND 160),
  sort integer NOT NULL DEFAULT 0,
  UNIQUE (task_order_id, scope, key)
);

CREATE TABLE public.agency_task_order_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  version integer NOT NULL CHECK (version > 0),
  snapshot jsonb NOT NULL, sha256 text NOT NULL,
  issued_by uuid, issued_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_order_id, version)
);
CREATE TABLE public.agency_terms_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL UNIQUE REFERENCES public.agency_task_order_versions(id),
  task_order_id uuid NOT NULL REFERENCES public.agency_task_orders(id),
  vendor_id uuid NOT NULL REFERENCES public.vendors(id),
  user_id uuid NOT NULL, signer_name text NOT NULL, signer_title text NOT NULL,
  signature_png text NOT NULL, snapshot_sha256 text NOT NULL,
  ip text, user_agent text, accepted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_terms_acceptances_order ON public.agency_terms_acceptances (task_order_id);
CREATE INDEX agency_terms_acceptances_vendor ON public.agency_terms_acceptances (vendor_id);

GRANT SELECT, INSERT, UPDATE ON public.agency_task_orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_task_order_positions, public.agency_requirements TO authenticated;
GRANT SELECT ON public.agency_task_order_versions, public.agency_terms_acceptances TO authenticated;
GRANT ALL ON public.agency_task_orders, public.agency_task_order_positions, public.agency_requirements, public.agency_task_order_versions, public.agency_terms_acceptances TO service_role;
GRANT USAGE ON SEQUENCE public.agency_task_order_seq TO authenticated, service_role;
ALTER TABLE public.agency_task_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_task_order_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_task_order_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_terms_acceptances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Managers read agency task orders" ON public.agency_task_orders FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers add agency task orders" ON public.agency_task_orders FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers edit agency task orders" ON public.agency_task_orders FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers manage agency positions" ON public.agency_task_order_positions FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers manage agency requirements" ON public.agency_requirements FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers read agency versions" ON public.agency_task_order_versions FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers read agency acceptances" ON public.agency_terms_acceptances FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));

-- Guards: a task order keeps its agency and site; issue/accept fields change only through the functions below;
-- a closed or cancelled order is reopened by an admin only; children of a closed order are frozen.
CREATE FUNCTION public.agency_task_order_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    IF NOT (SELECT v.is_staffing_agency FROM public.vendors v WHERE v.id = NEW.vendor_id) THEN RAISE EXCEPTION 'This vendor is not marked as a staffing agency'; END IF;
    IF current_setting('app.agency_to_fn', true) IS DISTINCT FROM 'on' THEN
      NEW.status := 'draft'; NEW.current_version := 0; NEW.issued_at := NULL; NEW.accepted_version := NULL; NEW.accepted_at := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.vendor_id <> OLD.vendor_id OR NEW.location_id <> OLD.location_id OR NEW.number <> OLD.number THEN RAISE EXCEPTION 'The agency, site and number of a task order cannot change'; END IF;
  IF current_setting('app.agency_to_fn', true) IS DISTINCT FROM 'on' THEN
    IF NEW.current_version IS DISTINCT FROM OLD.current_version OR NEW.accepted_version IS DISTINCT FROM OLD.accepted_version
       OR NEW.issued_at IS DISTINCT FROM OLD.issued_at OR NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN
      RAISE EXCEPTION 'Issue and acceptance are recorded by the app, not edited';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status IN ('closed', 'cancelled') AND NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Only an admin can reopen a task order'; END IF;
      IF NEW.status NOT IN ('closed', 'cancelled') THEN
        NEW.status := CASE WHEN OLD.current_version = 0 THEN 'draft' WHEN OLD.accepted_version = OLD.current_version THEN 'accepted' ELSE 'issued' END;
      END IF;
    ELSIF OLD.status IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'This task order is closed';
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
CREATE TRIGGER agency_task_order_guard BEFORE INSERT OR UPDATE ON public.agency_task_orders FOR EACH ROW EXECUTE FUNCTION public.agency_task_order_guard();

CREATE FUNCTION public.agency_task_order_child_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s text;
BEGIN
  SELECT t.status INTO s FROM public.agency_task_orders t WHERE t.id = COALESCE(NEW.task_order_id, OLD.task_order_id);
  IF s IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  RETURN COALESCE(NEW, OLD);
END $fn$;
CREATE TRIGGER agency_position_guard BEFORE INSERT OR UPDATE OR DELETE ON public.agency_task_order_positions FOR EACH ROW EXECUTE FUNCTION public.agency_task_order_child_guard();
CREATE TRIGGER agency_requirement_guard BEFORE INSERT OR UPDATE OR DELETE ON public.agency_requirements FOR EACH ROW EXECUTE FUNCTION public.agency_task_order_child_guard();

-- Issued versions and acceptances are evidence: never edited; removed only for made-up "ZZ TEST" agencies.
CREATE FUNCTION public.agency_evidence_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF TG_OP = 'DELETE' AND EXISTS (SELECT 1 FROM public.agency_task_orders t JOIN public.vendors v ON v.id = t.vendor_id WHERE t.id = OLD.task_order_id AND v.name LIKE 'ZZ TEST%') THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Issued versions and acceptances cannot be changed';
END $fn$;
CREATE TRIGGER agency_version_guard BEFORE UPDATE OR DELETE ON public.agency_task_order_versions FOR EACH ROW EXECUTE FUNCTION public.agency_evidence_guard();
CREATE TRIGGER agency_acceptance_guard BEFORE UPDATE OR DELETE ON public.agency_terms_acceptances FOR EACH ROW EXECUTE FUNCTION public.agency_evidence_guard();

-- 5. What the agency is shown: a fixed field list. No customer rate, no rate bracket, no internal ids. ------------
CREATE FUNCTION public._agency_to_snapshot(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'number', t.number, 'title', t.title, 'agency', v.name,
    'site', jsonb_build_object('name', l.name, 'address', l.address, 'city', l.city, 'state', l.state),
    'start_date', t.start_date, 'end_date', t.end_date, 'shifts', t.shifts,
    'positions', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', p.label, 'headcount', p.headcount, 'agency_rate', p.agency_rate, 'ot_multiplier', p.ot_multiplier) ORDER BY p.sort, p.label)
                             FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id), '[]'::jsonb),
    'per_diem_rate', t.per_diem_rate,
    'lodging', t.lodging, 'lodging_rate', t.lodging_rate, 'lodging_note', t.lodging_note,
    'mob_demob', t.mob_demob, 'mob_demob_amount', t.mob_demob_amount, 'mob_demob_note', t.mob_demob_note,
    'payment_terms', t.payment_terms, 'timesheet_cadence', t.timesheet_cadence, 'terms_text', t.terms_text,
    'company_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'company'), '[]'::jsonb),
    'worker_requirements', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label) ORDER BY r.sort, r.key) FROM public.agency_requirements r WHERE r.task_order_id = t.id AND r.scope = 'worker'), '[]'::jsonb))
  FROM public.agency_task_orders t JOIN public.vendors v ON v.id = t.vendor_id JOIN public.project_locations l ON l.id = t.location_id
  WHERE t.id = p_id;
$fn$;
CREATE FUNCTION public._agency_sha(p jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public', 'extensions' AS $fn$
  SELECT encode(extensions.digest(convert_to(p::text, 'UTF8'), 'sha256'), 'hex');
$fn$;

-- Required company documents: on file or not, from what FF already keeps about the vendor.
CREATE FUNCTION public._agency_company_docs(p_task_order uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label, 'on_file',
    CASE r.key
      WHEN 'w9' THEN COALESCE(v.w9_on_file, false) OR v.w9_signed_at IS NOT NULL
                     OR EXISTS (SELECT 1 FROM public.vendor_documents d WHERE d.vendor_id = v.id AND (d.document_type ILIKE '%w9%' OR d.document_type ILIKE '%w-9%'))
      WHEN 'coi' THEN EXISTS (SELECT 1 FROM public.vendor_documents d WHERE d.vendor_id = v.id AND (d.document_type ILIKE '%insurance%' OR d.document_type ILIKE '%coi%') AND (d.expiry_date IS NULL OR d.expiry_date >= current_date))
      WHEN 'msa' THEN (t.accepted_version IS NOT NULL AND t.accepted_version = t.current_version)
                     OR EXISTS (SELECT 1 FROM public.vendor_documents d WHERE d.vendor_id = v.id AND (d.document_type ILIKE '%agreement%' OR d.document_type ILIKE '%msa%' OR d.document_type ILIKE '%contract%'))
      ELSE EXISTS (SELECT 1 FROM public.vendor_documents d WHERE d.vendor_id = v.id AND lower(d.document_type) IN (lower(r.key), lower(r.label)))
    END) ORDER BY r.sort, r.key), '[]'::jsonb)
  FROM public.agency_requirements r JOIN public.agency_task_orders t ON t.id = r.task_order_id JOIN public.vendors v ON v.id = t.vendor_id
  WHERE r.task_order_id = p_task_order AND r.scope = 'company';
$fn$;
REVOKE ALL ON FUNCTION public._agency_to_snapshot(uuid), public._agency_sha(jsonb), public._agency_company_docs(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._agency_to_snapshot(uuid), public._agency_sha(jsonb), public._agency_company_docs(uuid) TO service_role;

-- 6. FF side ------------------------------------------------------------------------------------------------------
CREATE FUNCTION public.agency_task_order_issue(p_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE t public.agency_task_orders; snap jsonb; h text; last_h text; v int;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RAISE EXCEPTION 'Managers only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  IF t.status IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  IF t.start_date IS NULL THEN RAISE EXCEPTION 'Add a start date before issuing'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.agency_task_order_positions p WHERE p.task_order_id = p_id) THEN RAISE EXCEPTION 'Add at least one position before issuing'; END IF;
  snap := public._agency_to_snapshot(p_id); h := public._agency_sha(snap);
  SELECT sha256 INTO last_h FROM public.agency_task_order_versions WHERE task_order_id = p_id AND version = t.current_version;
  IF last_h = h THEN RAISE EXCEPTION 'Nothing changed since version %', t.current_version; END IF;
  v := t.current_version + 1;
  INSERT INTO public.agency_task_order_versions (task_order_id, version, snapshot, sha256, issued_by) VALUES (p_id, v, snap, h, auth.uid());
  PERFORM set_config('app.agency_to_fn', 'on', true);
  UPDATE public.agency_task_orders SET current_version = v, issued_at = now(), status = 'issued' WHERE id = p_id;
  PERFORM set_config('app.agency_to_fn', 'off', true);
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_task_order_issued', 'agency_task_order', p_id, t.number, true,
          jsonb_build_object('version', v, 'sha256', h, 'vendor_id', t.vendor_id, 'location_id', t.location_id));
  RETURN jsonb_build_object('version', v, 'sha256', h);
END $fn$;

CREATE FUNCTION public.agency_task_orders_staff(p_vendor uuid DEFAULT NULL, p_location uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN RETURN '[]'::jsonb; END IF;
  IF p_vendor IS NULL AND p_location IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'number', t.number, 'title', t.title, 'status', t.status,
      'vendor_id', t.vendor_id, 'vendor_name', v.name, 'location_id', t.location_id, 'location_name', l.name, 'project_name', pr.name,
      'start_date', t.start_date, 'end_date', t.end_date,
      'current_version', t.current_version, 'issued_at', t.issued_at, 'accepted_version', t.accepted_version, 'accepted_at', t.accepted_at,
      'changed_since_issue', t.current_version > 0 AND public._agency_sha(public._agency_to_snapshot(t.id)) IS DISTINCT FROM
                              (SELECT x.sha256 FROM public.agency_task_order_versions x WHERE x.task_order_id = t.id AND x.version = t.current_version),
      'positions', (SELECT count(*) FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id),
      'headcount', COALESCE((SELECT sum(p.headcount) FROM public.agency_task_order_positions p WHERE p.task_order_id = t.id), 0),
      'accepted_by', (SELECT jsonb_build_object('name', a.signer_name, 'title', a.signer_title, 'at', a.accepted_at, 'version', x.version)
                        FROM public.agency_terms_acceptances a JOIN public.agency_task_order_versions x ON x.id = a.version_id
                       WHERE a.task_order_id = t.id ORDER BY x.version DESC LIMIT 1),
      'company_documents', public._agency_company_docs(t.id)) ORDER BY t.created_at DESC)
    FROM public.agency_task_orders t JOIN public.vendors v ON v.id = t.vendor_id JOIN public.project_locations l ON l.id = t.location_id
    LEFT JOIN public.projects pr ON pr.id = l.project_id
    WHERE (p_vendor IS NULL OR t.vendor_id = p_vendor) AND (p_location IS NULL OR t.location_id = p_location) AND t.status <> 'cancelled'), '[]'::jsonb);
END $fn$;

-- 7. Agency side: everything is keyed to the caller's own agency -------------------------------------------------
CREATE FUNCTION public.agency_portal_me() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('agency_name', v.name, 'logo_url', v.logo_url, 'role', u.role, 'full_name', u.full_name, 'email', u.email)
    FROM public.agency_portal_users u JOIN public.vendors v ON v.id = u.vendor_id
   WHERE u.user_id = auth.uid() AND u.status = 'active' AND u.vendor_id = public.agency_vendor_for(auth.uid()) LIMIT 1;
$fn$;

CREATE FUNCTION public.agency_portal_task_orders() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL THEN RAISE EXCEPTION 'Not an agency account' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'status', t.status, 'version', x.version, 'issued_at', x.issued_at, 'sha256', x.sha256, 'terms', x.snapshot,
      'needs_acceptance', t.status NOT IN ('closed') AND t.accepted_version IS DISTINCT FROM t.current_version,
      'accepted', (SELECT jsonb_build_object('version', ax.version, 'name', a.signer_name, 'title', a.signer_title, 'at', a.accepted_at)
                     FROM public.agency_terms_acceptances a JOIN public.agency_task_order_versions ax ON ax.id = a.version_id
                    WHERE a.task_order_id = t.id ORDER BY ax.version DESC LIMIT 1),
      'company_documents', public._agency_company_docs(t.id)) ORDER BY x.issued_at DESC)
    FROM public.agency_task_orders t JOIN public.agency_task_order_versions x ON x.task_order_id = t.id AND x.version = t.current_version
    WHERE t.vendor_id = vid AND t.current_version > 0 AND t.status <> 'cancelled'), '[]'::jsonb);
END $fn$;

CREATE FUNCTION public.agency_portal_users_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid());
BEGIN
  IF vid IS NULL OR public.agency_role_for(auth.uid()) <> 'agency_admin' THEN RAISE EXCEPTION 'Agency admins only' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('full_name', u.full_name, 'email', u.email, 'role', u.role, 'status', u.status, 'last_sign_in_at', u.last_sign_in_at) ORDER BY u.full_name)
                     FROM public.agency_portal_users u WHERE u.vendor_id = vid AND u.status <> 'revoked'), '[]'::jsonb);
END $fn$;

CREATE FUNCTION public.agency_accept_terms(p_task_order uuid, p_version integer, p_sha256 text, p_name text, p_title text, p_signature text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE vid uuid := public.agency_vendor_for(auth.uid()); t public.agency_task_orders; x public.agency_task_order_versions; hdr jsonb; vname text;
BEGIN
  IF vid IS NULL OR public.agency_role_for(auth.uid()) <> 'agency_admin' THEN RAISE EXCEPTION 'Only the agency admin can accept terms' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM public.agency_task_orders WHERE id = p_task_order AND vendor_id = vid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Task order not found'; END IF;
  IF t.status IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'This task order is closed'; END IF;
  IF t.current_version = 0 OR p_version IS DISTINCT FROM t.current_version THEN RAISE EXCEPTION 'These terms were updated. Reload to see the current version.'; END IF;
  SELECT * INTO x FROM public.agency_task_order_versions WHERE task_order_id = t.id AND version = t.current_version;
  IF x.sha256 IS DISTINCT FROM p_sha256 THEN RAISE EXCEPTION 'These terms were updated. Reload to see the current version.'; END IF;
  IF t.accepted_version = t.current_version THEN RAISE EXCEPTION 'This version is already accepted'; END IF;
  IF length(btrim(COALESCE(p_name, ''))) NOT BETWEEN 2 AND 120 OR length(btrim(COALESCE(p_title, ''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Name and title are required'; END IF;
  IF p_signature IS NULL OR p_signature NOT LIKE 'data:image/png;base64,%' OR length(p_signature) NOT BETWEEN 200 AND 400000 THEN RAISE EXCEPTION 'A signature is required'; END IF;
  BEGIN hdr := current_setting('request.headers', true)::jsonb; EXCEPTION WHEN OTHERS THEN hdr := NULL; END;
  INSERT INTO public.agency_terms_acceptances (version_id, task_order_id, vendor_id, user_id, signer_name, signer_title, signature_png, snapshot_sha256, ip, user_agent)
  VALUES (x.id, t.id, vid, auth.uid(), btrim(p_name), btrim(p_title), p_signature, x.sha256,
          left(split_part(COALESCE(hdr->>'x-forwarded-for', ''), ',', 1), 64), left(hdr->>'user-agent', 300));
  PERFORM set_config('app.agency_to_fn', 'on', true);
  UPDATE public.agency_task_orders SET accepted_version = t.current_version, accepted_at = now(), status = 'accepted' WHERE id = t.id;
  PERFORM set_config('app.agency_to_fn', 'off', true);
  SELECT name INTO vname FROM public.vendors WHERE id = vid;
  INSERT INTO public.audit_logs (user_id, user_email, action_type, resource_type, resource_id, resource_number, success, metadata)
  VALUES (auth.uid(), COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), ''), 'agency_terms_accepted', 'agency_task_order', t.id, t.number, true,
          jsonb_build_object('version', t.current_version, 'sha256', x.sha256, 'vendor_id', vid, 'signer_name', btrim(p_name), 'signer_title', btrim(p_title)));
  IF vname NOT LIKE 'ZZ TEST%' THEN
    INSERT INTO public.admin_notifications (user_id, title, message, notification_type, is_read, priority, link_url, related_id, group_key)
    SELECT DISTINCT r.user_id, 'Agency terms accepted: ' || vname, vname || ' accepted ' || t.number || ' version ' || t.current_version || ' (' || btrim(p_name) || ', ' || btrim(p_title) || ').',
           'agency_terms_accepted', false, 'normal', '/vendors/' || vid || '?tab=agency', t.id, 'agency_terms_' || t.id
      FROM public.user_roles r WHERE r.role IN ('admin', 'manager');
  END IF;
  RETURN jsonb_build_object('accepted', true, 'version', t.current_version);
END $fn$;

REVOKE ALL ON FUNCTION public.agency_task_order_issue(uuid), public.agency_task_orders_staff(uuid, uuid), public.agency_portal_me(), public.agency_portal_task_orders(),
  public.agency_portal_users_list(), public.agency_accept_terms(uuid, integer, text, text, text, text),
  public.agency_task_order_guard(), public.agency_task_order_child_guard(), public.agency_evidence_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.agency_task_order_issue(uuid), public.agency_task_orders_staff(uuid, uuid), public.agency_portal_me(), public.agency_portal_task_orders(),
  public.agency_portal_users_list(), public.agency_accept_terms(uuid, integer, text, text, text, text) TO authenticated, service_role;