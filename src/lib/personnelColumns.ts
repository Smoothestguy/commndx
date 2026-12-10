// Explicit column lists for personnel and personnel_registrations reads.
// SSN, ITIN and bank numbers (readable or encrypted) are never selected: they are read only through the
// logged, role-checked server functions in sensitivePersonnelData. A wildcard select on these tables is
// refused by the guard test (personnelColumns.test.js), so the sensitive columns can be locked down.
export const SENSITIVE_PERSONNEL_COLUMNS = ["ssn_full", "itin", "bank_routing_number", "bank_account_number", "ssn_encrypted", "itin_encrypted", "bank_routing_number_encrypted", "bank_account_number_encrypted"] as const;

/** Every personnel column except the sensitive ones. */
export const PERSONNEL_SAFE_COLUMNS =
  "address,applicant_id,background_consent_at,background_consent_version,bank_account_last4,bank_account_type,bank_name,banking_info_updated_at,banking_info_updated_by,bench_note,bench_rank,bill_rate,citizenship_status,city,created_at,date_of_birth,deleted_at,deleted_by,direct_deposit_signature,direct_deposit_signed_at,email,email_bounced_at,email_verified_at,email_verified_source,employer_customer_id,everify_case_number,everify_expiry,everify_status,everify_verified_at,first_name,gender,geocode_source,geocoded_at,home_lat,home_lng,hourly_rate,i9_completed_at,ica_signature,ica_signed_at,id,id_document_url,immigration_status,is_geocodable,last_name,linked_vendor_id,merge_reason,merged_at,merged_by,merged_into_id,non_billable,notes,on_bench,onboarding_completed_at,onboarding_status,pay_rate,personnel_number,phone,phone_confirmed_at,phone_verified_at,phone_verified_source,photo_consent_at,photo_consent_version,photo_url,portal_required,rating,referral_code,sms_consent_at,sms_consent_requested_at,sms_consent_version,sms_opted_out,ssn_last_four,state,status,tax_business_name,tax_classification,tax_ein,updated_at,user_id,vendor_id,w9_certification,w9_signature,w9_signed_at,work_auth_expiry,work_authorization_status,work_authorization_type,zip";

/** Every personnel_registrations column except the sensitive ones. */
export const REGISTRATION_SAFE_COLUMNS =
  "address,citizenship_status,city,created_at,date_of_birth,documents,email,email_verification_proof,email_verified_at,email_verified_source,emergency_contacts,first_name,id,immigration_status,invite_token,last_name,personnel_id,phone,phone_verification_proof,phone_verified_at,phone_verified_source,rejection_reason,reverse_reason,reversed_at,reversed_by,reviewed_at,reviewed_by,ssn_last_four,state,status,updated_at,work_auth_expiry,work_authorization_type,zip";
