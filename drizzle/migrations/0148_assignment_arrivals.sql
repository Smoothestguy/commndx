CREATE TABLE public.assignment_arrivals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_assignment_id uuid NOT NULL UNIQUE REFERENCES public.location_assignments(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.project_locations(id) ON DELETE CASCADE,
  personnel_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
  report_at timestamptz,
  share_consent_at timestamptz,
  share_consent_version text,
  share_declined_at timestamptz,
  last_lat double precision,
  last_lng double precision,
  last_accuracy_m double precision,
  last_position_at timestamptz,
  eta_at timestamptz,
  eta_computed_at timestamptz,
  arrived_at timestamptz,
  arrived_lat double precision,
  arrived_lng double precision,
  arrived_accuracy_m double precision,
  in_geofence boolean,
  distance_m double precision,
  off_site_reason text,
  needs_review boolean NOT NULL DEFAULT false,
  reviewed_at timestamptz,
  reviewed_by uuid,
  signature_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.assignment_arrivals IS 'Day-one arrival confirmation per site assignment. An arrival record only: never a clock-in, never paid time. Latest position and ETA only, no history.';
CREATE INDEX assignment_arrivals_location_idx ON public.assignment_arrivals (location_id, report_at);
CREATE INDEX assignment_arrivals_personnel_idx ON public.assignment_arrivals (personnel_id);

GRANT SELECT ON public.assignment_arrivals TO authenticated;
GRANT UPDATE (needs_review, reviewed_at, reviewed_by) ON public.assignment_arrivals TO authenticated;
GRANT ALL ON public.assignment_arrivals TO service_role;

ALTER TABLE public.assignment_arrivals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Roster staff view arrivals" ON public.assignment_arrivals FOR SELECT TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'user'::public.app_role)));

CREATE POLICY "Managers review arrivals" ON public.assignment_arrivals FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role))
      OR (SELECT public.has_role((SELECT auth.uid()), 'manager'::public.app_role)));