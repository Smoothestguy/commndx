CREATE OR REPLACE FUNCTION public.trg_rescore_applicant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_applicant uuid; v_previous uuid;
BEGIN
  IF TG_TABLE_NAME = 'applicants' THEN
    v_applicant := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    v_applicant := OLD.applicant_id;
  ELSE
    v_applicant := NEW.applicant_id;
    IF TG_OP = 'UPDATE' THEN
      IF TG_TABLE_NAME = 'personnel' THEN
        v_previous := OLD.applicant_id;
      END IF;
    END IF;
  END IF;
  BEGIN
    IF v_applicant IS NOT NULL THEN
      PERFORM public.score_application(x.id) FROM public.applications x WHERE x.applicant_id = v_applicant;
    END IF;
    IF v_previous IS NOT NULL AND v_previous IS DISTINCT FROM v_applicant THEN
      PERFORM public.score_application(x.id) FROM public.applications x WHERE x.applicant_id = v_previous;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'rescore for applicant % failed: %', v_applicant, SQLERRM;
  END;
  RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.trg_rescore_applicant() FROM PUBLIC, anon, authenticated;