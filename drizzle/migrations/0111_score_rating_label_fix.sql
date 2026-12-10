DO $patch$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'score_application';
  IF position($a$trim(to_char(pr.rating, 'FM9.9'))$a$ IN v_def) = 0 THEN
    RAISE EXCEPTION 'score_application no longer matches the expected text';
  END IF;
  EXECUTE replace(v_def, $a$trim(to_char(pr.rating, 'FM9.9'))$a$, $b$rtrim(to_char(pr.rating, 'FM9.9'), '.')$b$);
  PERFORM public.score_application(a.id) FROM public.applications a
   WHERE EXISTS (SELECT 1 FROM public.personnel p WHERE p.applicant_id = a.applicant_id AND p.rating IS NOT NULL);
END;
$patch$;