CREATE OR REPLACE FUNCTION public.portal_not_required_on_onboarding_completed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- Only on the transition into 'completed', and only while the I-9 is not completed.
  IF NEW.onboarding_status = 'completed'
     AND OLD.onboarding_status IS DISTINCT FROM 'completed'
     AND NEW.i9_completed_at IS NULL THEN
    NEW.portal_required := false;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.portal_not_required_on_onboarding_completed() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_portal_not_required_on_onboarding_completed ON public.personnel;
CREATE TRIGGER trg_portal_not_required_on_onboarding_completed
  BEFORE UPDATE ON public.personnel
  FOR EACH ROW
  EXECUTE FUNCTION public.portal_not_required_on_onboarding_completed();

-- Self-check on a throwaway table (never real workers); a failure rolls this migration back.
DO $$
DECLARE v boolean;
BEGIN
  CREATE TEMP TABLE _portal_rule_check (
    id int PRIMARY KEY, onboarding_status text, i9_completed_at timestamptz, portal_required boolean
  ) ON COMMIT DROP;
  CREATE TRIGGER t BEFORE UPDATE ON _portal_rule_check
    FOR EACH ROW EXECUTE FUNCTION public.portal_not_required_on_onboarding_completed();
  INSERT INTO _portal_rule_check VALUES
    (1, 'pending', NULL, true),      -- completes without I-9: unchecked
    (2, 'pending', now(), true),     -- completes with I-9: stays checked
    (3, NULL, NULL, NULL),           -- empty values complete: unchecked
    (4, 'completed', NULL, false),   -- already completed, manager re-checks: stays checked
    (5, 'pending', NULL, true);      -- other update, not completing: untouched

  UPDATE _portal_rule_check SET onboarding_status = 'completed' WHERE id IN (1, 2, 3);
  UPDATE _portal_rule_check SET portal_required = true WHERE id = 4;
  UPDATE _portal_rule_check SET onboarding_status = 'in_progress' WHERE id = 5;
  -- completing in the same update that asks for true still ends unchecked
  UPDATE _portal_rule_check SET onboarding_status = 'pending' WHERE id = 1;
  UPDATE _portal_rule_check SET onboarding_status = 'completed', portal_required = true WHERE id = 1;

  SELECT portal_required INTO v FROM _portal_rule_check WHERE id = 1;
  IF v IS DISTINCT FROM false THEN RAISE EXCEPTION 'portal rule check 1 failed'; END IF;
  SELECT portal_required INTO v FROM _portal_rule_check WHERE id = 2;
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'portal rule check 2 failed'; END IF;
  SELECT portal_required INTO v FROM _portal_rule_check WHERE id = 3;
  IF v IS DISTINCT FROM false THEN RAISE EXCEPTION 'portal rule check 3 failed'; END IF;
  SELECT portal_required INTO v FROM _portal_rule_check WHERE id = 4;
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'portal rule check 4 failed'; END IF;
  SELECT portal_required INTO v FROM _portal_rule_check WHERE id = 5;
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'portal rule check 5 failed'; END IF;

  DROP TABLE _portal_rule_check;
END;
$$;