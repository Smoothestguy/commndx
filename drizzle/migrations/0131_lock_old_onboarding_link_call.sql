REVOKE ALL ON FUNCTION public.validate_onboarding_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validate_onboarding_token(text) TO service_role;