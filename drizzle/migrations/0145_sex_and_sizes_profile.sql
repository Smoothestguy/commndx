ALTER TABLE public.applicants ADD COLUMN IF NOT EXISTS shirt_size text, ADD COLUMN IF NOT EXISTS boot_size text;

-- Hire / link: the worker inherits sizes with the rest of the intake answers.
DO $$
DECLARE d text; old text := $q$NEW.gender := coalesce(NEW.gender, a.gender);$q$;
  new text := $q$NEW.gender := coalesce(NEW.gender, a.gender);
  NEW.shirt_size := coalesce(NULLIF(NEW.shirt_size, ''), a.shirt_size);
  NEW.boot_size := coalesce(NULLIF(NEW.boot_size, ''), a.boot_size);$q$;
BEGIN
  SELECT pg_get_functiondef('public.personnel_inherit_applicant_intake()'::regprocedure) INTO d;
  IF position(old IN d) = 0 THEN RAISE EXCEPTION 'inherit patch: expected text not found'; END IF;
  EXECUTE replace(d, old, new);
END $$;

-- An applicant answers later: fill the linked worker's empty fields only.
CREATE OR REPLACE FUNCTION public.applicant_basics_to_personnel()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.personnel p
     SET gender = COALESCE(p.gender, NEW.gender),
         shirt_size = COALESCE(NULLIF(p.shirt_size, ''), NEW.shirt_size),
         boot_size = COALESCE(NULLIF(p.boot_size, ''), NEW.boot_size)
   WHERE p.applicant_id = NEW.id AND p.deleted_at IS NULL
     AND ((p.gender IS NULL AND NEW.gender IS NOT NULL)
       OR (NULLIF(p.shirt_size, '') IS NULL AND NEW.shirt_size IS NOT NULL)
       OR (NULLIF(p.boot_size, '') IS NULL AND NEW.boot_size IS NOT NULL));
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.applicant_basics_to_personnel() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_applicant_basics_to_personnel ON public.applicants;
CREATE TRIGGER trg_applicant_basics_to_personnel AFTER UPDATE OF gender, shirt_size, boot_size ON public.applicants
  FOR EACH ROW EXECUTE FUNCTION public.applicant_basics_to_personnel();

UPDATE public.personnel p SET gender = a.gender
  FROM public.applicants a
 WHERE a.id = p.applicant_id AND p.gender IS NULL AND a.gender IN ('male', 'female') AND p.deleted_at IS NULL;

-- Missing-items rule: three more items, optional for staff completeness; the person's own screens always ask them.
DO $$
DECLARE d text; n text;
  o1 text := $q$AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL) AS wa$q$;
  n1 text := $q$AND NULLIF(x.answers->>'work_auth', '') IS NOT NULL) AS wa,
           COALESCE(a.gender IN ('male', 'female'), false) AS has_sex,
           (NULLIF(btrim(a.shirt_size), '') IS NOT NULL OR EXISTS (SELECT 1 FROM public.personnel pp WHERE pp.applicant_id = a.id AND NULLIF(btrim(pp.shirt_size), '') IS NOT NULL)) AS has_shirt,
           (NULLIF(btrim(a.boot_size), '') IS NOT NULL OR EXISTS (SELECT 1 FROM public.personnel pp WHERE pp.applicant_id = a.id AND NULLIF(btrim(pp.boot_size), '') IS NOT NULL)) AS has_boot$q$;
  o2 text := $q$FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id CROSS JOIN v$q$;
  n2 text := $q$, COALESCE(COALESCE(p.gender, a.gender) IN ('male', 'female'), false),
            (COALESCE(NULLIF(btrim(p.shirt_size), ''), NULLIF(btrim(a.shirt_size), '')) IS NOT NULL),
            (COALESCE(NULLIF(btrim(p.boot_size), ''), NULLIF(btrim(a.boot_size), '')) IS NOT NULL)
       FROM public.personnel p LEFT JOIN public.applicants a ON a.id = p.applicant_id CROSS JOIN v$q$;
  o3 text := $q$('work_auth', 'optional', 'Work authorization not answered', 8, NOT s.wa)$q$;
  n3 text := $q$('work_auth', 'optional', 'Work authorization not answered', 8, NOT s.wa),
      ('sex', 'optional', 'Sex not answered', 9, NOT s.has_sex),
      ('shirt_size', 'optional', 'No shirt size', 10, NOT s.has_shirt),
      ('boot_size', 'optional', 'No boot size', 11, NOT s.has_boot)$q$;
BEGIN
  SELECT pg_get_functiondef('public._profile_gaps_core(text, uuid, uuid)'::regprocedure) INTO d;
  IF position(o1 IN d) = 0 OR position(o2 IN d) = 0 OR position(o3 IN d) = 0 THEN RAISE EXCEPTION 'profile gaps patch: expected text not found'; END IF;
  n := replace(replace(replace(d, o1, n1), o2, n2), o3, n3);
  EXECUTE n;
END $$;
REVOKE ALL ON FUNCTION public._profile_gaps_core(text, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._profile_gaps_core(text, uuid, uuid) TO service_role;

DO $$
DECLARE d text; n text;
  o1 text := $q$  v_err text[] := '{}';$q$;
  n1 text := $q$  v_err text[] := '{}';
  v_gender text := lower(NULLIF(btrim(p_patch->>'gender'), ''));
  v_shirt text := upper(NULLIF(btrim(p_patch->>'shirt_size'), ''));
  v_boot text := NULLIF(btrim(p_patch->>'boot_size'), '');$q$;
  o2 text := $q$  -- Availability: the chip answer also sets$q$;
  n2 text := $q$  -- Sex and sizes: the person's own answers; a worker's record is the one staff order from.
  IF v_gender IS NOT NULL THEN
    IF v_gender NOT IN ('male', 'female') THEN v_err := v_err || 'sex';
    ELSE
      IF v_app IS NOT NULL THEN UPDATE public.applicants SET gender = v_gender WHERE id = v_app AND gender IS DISTINCT FROM v_gender; END IF;
      IF v_per IS NOT NULL THEN UPDATE public.personnel SET gender = v_gender WHERE id = v_per AND gender IS DISTINCT FROM v_gender; END IF;
    END IF;
  END IF;
  IF v_shirt IS NOT NULL THEN
    IF v_shirt NOT IN ('S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL') THEN v_err := v_err || 'shirt_size';
    ELSIF v_per IS NOT NULL THEN UPDATE public.personnel SET shirt_size = v_shirt, gear_updated_at = v_now WHERE id = v_per AND shirt_size IS DISTINCT FROM v_shirt;
    ELSE UPDATE public.applicants SET shirt_size = v_shirt WHERE id = v_app AND shirt_size IS DISTINCT FROM v_shirt;
    END IF;
  END IF;
  IF v_boot IS NOT NULL THEN
    IF v_boot !~ '^\d{1,2}(\.5)?$' OR v_boot::numeric < 5 OR v_boot::numeric > 16 THEN v_err := v_err || 'boot_size';
    ELSIF v_per IS NOT NULL THEN UPDATE public.personnel SET boot_size = v_boot, gear_updated_at = v_now WHERE id = v_per AND boot_size IS DISTINCT FROM v_boot;
    ELSE UPDATE public.applicants SET boot_size = v_boot WHERE id = v_app AND boot_size IS DISTINCT FROM v_boot;
    END IF;
  END IF;

  -- Availability: the chip answer also sets$q$;
BEGIN
  SELECT pg_get_functiondef('public.save_profile_update(text, uuid, jsonb, uuid)'::regprocedure) INTO d;
  IF position(o1 IN d) = 0 OR position(o2 IN d) = 0 THEN RAISE EXCEPTION 'save profile patch: expected text not found'; END IF;
  n := replace(replace(d, o1, n1), o2, n2);
  EXECUTE n;
END $$;

-- Onboarding: the two sizes, saved only from a phone that passed the code step.
CREATE OR REPLACE FUNCTION public.onboarding_set_sizes(p_token text, p_devices text[], p_shirt text, p_boot text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_per uuid; v_shirt text := upper(NULLIF(btrim(p_shirt), '')); v_boot text := NULLIF(btrim(p_boot), '');
BEGIN
  IF public.onboarding_link_open(p_token, p_devices)->>'status' IS DISTINCT FROM 'valid' THEN RETURN jsonb_build_object('ok', false, 'error', 'locked'); END IF;
  SELECT t.personnel_id INTO v_per FROM public.personnel_onboarding_tokens t WHERE t.token = p_token AND t.used_at IS NULL AND t.expires_at > now();
  IF v_per IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid'); END IF;
  IF v_shirt IS NULL OR v_shirt NOT IN ('S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL')
     OR v_boot IS NULL OR v_boot !~ '^\d{1,2}(\.5)?$' OR v_boot::numeric < 5 OR v_boot::numeric > 16 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'sizes');
  END IF;
  UPDATE public.personnel SET shirt_size = v_shirt, boot_size = v_boot, gear_updated_at = now() WHERE id = v_per;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.onboarding_set_sizes(text, text[], text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.onboarding_set_sizes(text, text[], text, text) TO anon, authenticated;