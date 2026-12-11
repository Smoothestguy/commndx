ALTER ROLE authenticator SET pgrst.db_pre_request TO 'public.agency_request_gate';
NOTIFY pgrst, 'reload config';