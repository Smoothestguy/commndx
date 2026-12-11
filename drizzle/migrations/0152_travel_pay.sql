ALTER TABLE public.personnel
  ADD COLUMN IF NOT EXISTS travel_tracking boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS travel_tracking_at timestamptz,
  ADD COLUMN IF NOT EXISTS travel_consent_version text;
COMMENT ON COLUMN public.personnel.travel_tracking IS 'Worker opted in to commute tracking for travel pay (two taps each way, nothing in between). Off by default.';

CREATE TABLE public.travel_pay_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('company','project','location')),
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  location_id uuid REFERENCES public.project_locations(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  threshold_minutes integer NOT NULL DEFAULT 60 CHECK (threshold_minutes BETWEEN 0 AND 600),
  pay_basis text NOT NULL DEFAULT 'over_threshold' CHECK (pay_basis IN ('over_threshold','full')),
  rate_source text NOT NULL DEFAULT 'own' CHECK (rate_source IN ('own','travel')),
  travel_rate numeric(10,2) CHECK (travel_rate IS NULL OR travel_rate >= 0),
  daily_cap_hours numeric(5,2) CHECK (daily_cap_hours IS NULL OR (daily_cap_hours > 0 AND daily_cap_hours <= 24)),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_pay_rules_scope_target CHECK (
    (scope = 'company' AND project_id IS NULL AND location_id IS NULL) OR
    (scope = 'project' AND project_id IS NOT NULL AND location_id IS NULL) OR
    (scope = 'location' AND location_id IS NOT NULL AND project_id IS NULL))
);
CREATE UNIQUE INDEX travel_pay_rules_company_one ON public.travel_pay_rules ((true)) WHERE scope = 'company';
CREATE UNIQUE INDEX travel_pay_rules_project_one ON public.travel_pay_rules (project_id) WHERE scope = 'project';
CREATE UNIQUE INDEX travel_pay_rules_location_one ON public.travel_pay_rules (location_id) WHERE scope = 'location';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_pay_rules TO authenticated;
GRANT ALL ON public.travel_pay_rules TO service_role;
ALTER TABLE public.travel_pay_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Money staff read travel pay rules" ON public.travel_pay_rules FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting'::public.app_role)));
CREATE POLICY "Admins add travel pay rules" ON public.travel_pay_rules FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins change travel pay rules" ON public.travel_pay_rules FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "Admins remove travel pay rules" ON public.travel_pay_rules FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE public.travel_trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  personnel_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.project_locations(id) ON DELETE CASCADE,
  project_id uuid,
  location_assignment_id uuid NOT NULL REFERENCES public.location_assignments(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('to_work','from_work')),
  departed_at timestamptz NOT NULL,
  departed_lat double precision, departed_lng double precision, departed_accuracy_m double precision,
  ended_at timestamptz,
  ended_lat double precision, ended_lng double precision, ended_accuracy_m double precision,
  estimate_minutes integer,
  minutes integer,
  auto_closed boolean NOT NULL DEFAULT false,
  flags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','pending','approved','rejected')),
  approved_minutes integer CHECK (approved_minutes IS NULL OR approved_minutes BETWEEN 0 AND 1440),
  payable_minutes integer CHECK (payable_minutes IS NULL OR payable_minutes BETWEEN 0 AND 1440),
  reviewed_by uuid, reviewed_at timestamptz, review_note text,
  vendor_bill_id uuid, payment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (location_assignment_id, work_date, direction)
);
CREATE INDEX travel_trips_person_idx ON public.travel_trips (personnel_id, work_date DESC);
CREATE INDEX travel_trips_location_idx ON public.travel_trips (location_id, work_date DESC);
CREATE INDEX travel_trips_open_idx ON public.travel_trips (departed_at) WHERE status = 'open';
GRANT SELECT ON public.travel_trips TO authenticated;
GRANT ALL ON public.travel_trips TO service_role;
ALTER TABLE public.travel_trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office staff and the worker read travel trips" ON public.travel_trips FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))) OR personnel_id IN (SELECT p.id FROM public.personnel p WHERE p.user_id = (SELECT auth.uid())));

CREATE TABLE public.travel_trip_pay (
  trip_id uuid PRIMARY KEY REFERENCES public.travel_trips(id) ON DELETE CASCADE,
  rate numeric(10,2) NOT NULL,
  amount numeric(12,2) NOT NULL,
  rate_source text NOT NULL,
  pay_basis text NOT NULL,
  threshold_minutes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.travel_trip_pay TO authenticated;
GRANT ALL ON public.travel_trip_pay TO service_role;
ALTER TABLE public.travel_trip_pay ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Money staff read travel pay amounts" ON public.travel_trip_pay FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)) OR (SELECT public.has_role((SELECT auth.uid()), 'accounting'::public.app_role)));