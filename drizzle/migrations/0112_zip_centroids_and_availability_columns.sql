CREATE TABLE public.zip_centroids (
  zip text PRIMARY KEY CHECK (zip ~ '^\d{5}$'),
  lat double precision NOT NULL,
  lng double precision NOT NULL
);
GRANT SELECT ON public.zip_centroids TO authenticated;
GRANT ALL ON public.zip_centroids TO service_role;
ALTER TABLE public.zip_centroids ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users can read zip centroids" ON public.zip_centroids FOR SELECT TO authenticated USING (true);
COMMENT ON TABLE public.zip_centroids IS 'US Census 2023 ZCTA gazetteer internal points. Reference data; used to place people who have a ZIP but no geocoded address.';

ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS availability_updated_at timestamptz;
ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS availability_asked_at timestamptz;
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS completed_at timestamptz;