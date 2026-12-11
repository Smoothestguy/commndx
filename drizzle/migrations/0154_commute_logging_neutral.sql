ALTER TABLE public.location_assignments ADD COLUMN IF NOT EXISTS commute_declined_at timestamptz;
COMMENT ON COLUMN public.location_assignments.commute_declined_at IS 'The worker answered "Don''t allow" to commute logging on this assignment: times only, no location points, not asked again here.';
ALTER TABLE public.travel_trips ADD COLUMN IF NOT EXISTS for_review boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.travel_trips.for_review IS 'Travel time is on for the site and the home estimate is over the threshold: shown to staff as a Travel line. Never shown to the worker.';
CREATE INDEX IF NOT EXISTS travel_trips_review_idx ON public.travel_trips (location_id, work_date DESC) WHERE for_review;
DROP POLICY IF EXISTS "Office staff and the worker read travel trips" ON public.travel_trips;
CREATE POLICY "Office staff read travel trips" ON public.travel_trips FOR SELECT TO authenticated
  USING ((SELECT public.is_office_staff((SELECT auth.uid()))));