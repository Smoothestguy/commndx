CREATE INDEX IF NOT EXISTS applicants_normalized_phone_idx ON public.applicants (public.normalize_phone(phone));

-- Read-only proof check for lookups; never consumes (submit_public_application consumes).
CREATE OR REPLACE FUNCTION public.check_contact_proof(p_proof uuid, p_type text, p_contact text, p_purpose text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT p_proof IS NOT NULL AND EXISTS (SELECT 1 FROM public.contact_verification_codes
    WHERE id=p_proof AND contact_type=p_type AND purpose=p_purpose AND verified_at IS NOT NULL AND consumed_at IS NULL
      AND verified_at>now()-interval '30 minutes'
      AND contact=CASE p_type WHEN 'email' THEN public.normalize_email(p_contact) ELSE public.normalize_phone(p_contact) END)
$$;
REVOKE ALL ON FUNCTION public.check_contact_proof(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_contact_proof(uuid,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.submit_public_application(p_posting uuid, p_applicant jsonb, p_submission jsonb, p_vendor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a public.applicants%ROWTYPE; app public.applications%ROWTYPE; e text:=lower(btrim(p_applicant->>'email')); ph text:=regexp_replace(coalesce(p_applicant->>'phone',''),'[^0-9]','','g'); existing boolean:=false; created boolean:=false; next_id uuid; conflict text; proof timestamptz; old_contact jsonb; review_source uuid; stamp timestamptz:=coalesce((p_submission->>'clientSubmittedAt')::timestamptz,now());
BEGIN
 IF coalesce(auth.role(),'')<>'service_role' THEN RAISE EXCEPTION 'Secure submission required' USING ERRCODE='42501'; END IF;
 IF e IS NULL OR e='' OR nullif(btrim(p_applicant->>'first_name'),'') IS NULL OR nullif(btrim(p_applicant->>'last_name'),'') IS NULL THEN RAISE EXCEPTION 'Invalid application' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.job_postings WHERE id=p_posting AND is_open) THEN RAISE EXCEPTION 'Posting unavailable' USING ERRCODE='22023'; END IF;
 IF length(ph)=11 AND left(ph,1)='1' THEN ph:=substr(ph,2); END IF;
 -- Ordered contact locks serialize retries and either-contact matches without locking unrelated applicants.

 PERFORM pg_advisory_xact_lock(hashtextextended(k,0)) FROM (SELECT 'email:'||e AS k UNION SELECT 'phone:'||ph WHERE length(ph)>=10) keys ORDER BY k;
 SELECT * INTO a FROM public.applicants WHERE lower(btrim(email))=e OR (length(ph)>=10 AND CASE WHEN length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))=11 AND left(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),1)='1' THEN substr(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),2) ELSE regexp_replace(coalesce(phone,''),'[^0-9]','','g') END=ph) ORDER BY (lower(btrim(email))=e) DESC,created_at,id LIMIT 1 FOR UPDATE;
 existing:=FOUND;
 IF existing THEN
  WHILE a.merged_into_id IS NOT NULL LOOP
   SELECT * INTO a FROM public.applicants WHERE id=a.merged_into_id FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Applicant unavailable'; END IF;
  END LOOP;
  -- Contact fields may change; names/address/photo only fill blanks. No staff-managed fields are accepted.
  conflict:=NULL;
   IF lower(btrim(a.email))=e THEN
    IF length(ph)>=10 AND public.normalize_phone(a.phone) IS NOT NULL AND public.normalize_phone(a.phone)<>ph THEN conflict:='email'; END IF;
   ELSE conflict:='phone'; END IF;
   IF conflict IS NOT NULL THEN
    proof:=public.consume_contact_proof(nullif(p_submission#>>'{verification,proof_id}','')::uuid, CASE conflict WHEN 'email' THEN 'email' ELSE 'phone' END, CASE conflict WHEN 'email' THEN e ELSE ph END, 'apply');
    IF proof IS NOT NULL THEN
     old_contact:=jsonb_build_object('email',a.email,'phone',a.phone);
     IF conflict='email' THEN UPDATE public.applicants SET phone=ph WHERE id=a.id; ELSE UPDATE public.applicants SET email=e WHERE id=a.id; END IF;
     INSERT INTO public.audit_logs(user_email,action_type,resource_type,resource_id,changes_before,changes_after,success,metadata)
     VALUES('public-apply','contact_verified_update','applicant',a.id,old_contact,jsonb_build_object('email',e,'phone',ph),true,jsonb_build_object('verified_channel',conflict,'job_posting_id',p_posting));
    ELSIF coalesce((p_submission#>>'{verification,skip}')::boolean,false) THEN
     review_source:=a.id;
     -- Exactly one live phone match: attach to it (email stays unchanged until review). Shared phones keep a new record.
     IF conflict='phone' AND a.merged_into_id IS NULL AND a.status::text<>'archived' AND public.normalize_phone(a.phone)=ph
        AND (SELECT count(*) FROM public.applicants x WHERE public.normalize_phone(x.phone)=ph AND x.merged_into_id IS NULL AND x.status::text<>'archived')=1 THEN
      NULL;
     ELSIF conflict='phone' THEN
      INSERT INTO public.applicants(first_name,last_name,email,phone,address,city,state,home_zip,photo_url,vendor_id) VALUES(btrim(p_applicant->>'first_name'),btrim(p_applicant->>'last_name'),e,nullif(ph,''),nullif(btrim(p_applicant->>'address'),''),nullif(btrim(p_applicant->>'city'),''),nullif(btrim(p_applicant->>'state'),''),nullif(btrim(p_applicant->>'home_zip'),''),nullif(p_applicant->>'photo_url',''),p_vendor) RETURNING * INTO a;
      existing:=false;
     END IF;
     IF NOT EXISTS(SELECT 1 FROM public.contact_review_items WHERE status='open' AND source='apply' AND matched_entity_id=review_source AND submitted_email=e AND submitted_phone IS NOT DISTINCT FROM nullif(ph,'') AND job_posting_id=p_posting) THEN
      INSERT INTO public.contact_review_items(source,reason,submitted_first_name,submitted_last_name,submitted_email,submitted_phone,matched_entity_type,matched_entity_id,submission_entity_type,submission_entity_id,job_posting_id)
      VALUES('apply',CASE conflict WHEN 'email' THEN 'email_match_phone_differs' ELSE 'phone_match_email_differs' END,btrim(p_applicant->>'first_name'),btrim(p_applicant->>'last_name'),e,nullif(ph,''),'applicant',review_source,'applicant',a.id,p_posting);
     END IF;
    ELSE
     RETURN jsonb_build_object('status','verification_required','channel',CASE conflict WHEN 'email' THEN 'email' ELSE 'sms' END);
    END IF;
   END IF;
   UPDATE public.applicants SET phone=coalesce(nullif(phone,''),nullif(ph,'')),first_name=coalesce(nullif(btrim(first_name),''),btrim(p_applicant->>'first_name')),last_name=coalesce(nullif(btrim(last_name),''),btrim(p_applicant->>'last_name')),address=coalesce(nullif(btrim(address),''),nullif(btrim(p_applicant->>'address'),'')),city=coalesce(nullif(btrim(city),''),nullif(btrim(p_applicant->>'city'),'')),state=coalesce(nullif(btrim(state),''),nullif(btrim(p_applicant->>'state'),'')),home_zip=coalesce(nullif(btrim(home_zip),''),nullif(btrim(p_applicant->>'home_zip'),'')),photo_url=coalesce(nullif(photo_url,''),nullif(p_applicant->>'photo_url','')) WHERE id=a.id;
 ELSE
  INSERT INTO public.applicants(first_name,last_name,email,phone,address,city,state,home_zip,photo_url,vendor_id) VALUES(btrim(p_applicant->>'first_name'),btrim(p_applicant->>'last_name'),e,nullif(ph,''),nullif(btrim(p_applicant->>'address'),''),nullif(btrim(p_applicant->>'city'),''),nullif(btrim(p_applicant->>'state'),''),nullif(btrim(p_applicant->>'home_zip'),''),nullif(p_applicant->>'photo_url',''),p_vendor) RETURNING * INTO a;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('application:'||a.id::text||':'||p_posting::text,0));
 SELECT * INTO app FROM public.applications WHERE applicant_id=a.id AND job_posting_id=p_posting ORDER BY created_at DESC,id LIMIT 1 FOR UPDATE;
 IF FOUND THEN
  UPDATE public.applications SET answers=coalesce(answers,'{}'::jsonb)||coalesce(p_submission->'answers','{}'::jsonb),submitted_at=now(),client_submitted_at=stamp,intake_receipt_at=now(),geo_lat=coalesce((p_submission#>>'{geo,lat}')::double precision,geo_lat),geo_lng=coalesce((p_submission#>>'{geo,lng}')::double precision,geo_lng),geo_accuracy=coalesce((p_submission#>>'{geo,accuracy}')::double precision,geo_accuracy),geo_source=coalesce(p_submission#>>'{geo,source}',geo_source),geo_captured_at=coalesce((p_submission#>>'{geo,capturedAt}')::timestamptz,geo_captured_at),geo_error=p_submission#>>'{geo,error}',user_agent=coalesce(p_submission->>'userAgent',user_agent),sms_consent=coalesce((p_submission->>'smsConsent')::boolean,sms_consent),sms_consent_phone=coalesce(p_submission->>'smsConsentPhone',sms_consent_phone),sms_consent_at=CASE WHEN coalesce((p_submission->>'smsConsent')::boolean,false) THEN now() ELSE sms_consent_at END,sms_consent_text_version=coalesce(p_submission->>'smsConsentTextVersion',sms_consent_text_version),intake_token=CASE WHEN client_submitted_at IS NOT DISTINCT FROM stamp THEN intake_token ELSE gen_random_uuid() END WHERE id=app.id RETURNING * INTO app;
 ELSE
  next_id:=public.create_application_return_id(p_posting,a.id,coalesce(p_submission->'answers','{}'::jsonb),stamp,(p_submission#>>'{geo,lat}')::double precision,(p_submission#>>'{geo,lng}')::double precision,(p_submission#>>'{geo,accuracy}')::double precision,p_submission#>>'{geo,source}',(p_submission#>>'{geo,capturedAt}')::timestamptz,p_submission#>>'{geo,error}',p_submission->>'userAgent',coalesce((p_submission->>'smsConsent')::boolean,false),p_submission->>'smsConsentPhone',p_submission->>'smsConsentTextVersion');
  UPDATE public.applications SET intake_receipt_at=now() WHERE id=next_id RETURNING * INTO app; created:=true;
 END IF;
 RETURN jsonb_build_object('id',app.id,'intake_token',app.intake_token,'agency_retained',existing,'created',created);
END $function$;
