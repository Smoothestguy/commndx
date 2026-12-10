import { supabase } from "@/integrations/supabase/client";

/** Columns that must never be requested from the browser: plaintext is always NULL and ciphertext is useless there. */
export const SENSITIVE_PERSONNEL_COLUMNS = [
  "ssn_full",
  "itin",
  "bank_routing_number",
  "bank_account_number",
  "ssn_encrypted",
  "itin_encrypted",
  "bank_routing_number_encrypted",
  "bank_account_number_encrypted",
] as const;

export interface PersonnelTaxIdentity {
  ssn: string | null;
  itin: string | null;
  ssn_last_four: string | null;
}

export interface PersonnelBanking {
  bank_name: string | null;
  bank_account_type: string | null;
  bank_routing_number: string | null;
  bank_account_number: string | null;
  bank_account_last4: string | null;
}

export const maskSsn = (lastFour?: string | null) => `•••-••-${lastFour && lastFour.length === 4 ? lastFour : "••••"}`;
export const maskAccount = (lastFour?: string | null) => (lastFour ? `••••${lastFour}` : "On file");

/** Decrypted SSN/ITIN. Server allows admins, or the worker for their own record, and logs every call. */
export async function fetchPersonnelTaxIdentity(personnelId: string, purpose: string): Promise<PersonnelTaxIdentity> {
  const { data, error } = await supabase.rpc("get_personnel_tax_identity", {
    p_personnel_id: personnelId,
    p_purpose: purpose,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return { ssn: row?.ssn ?? null, itin: row?.itin ?? null, ssn_last_four: row?.ssn_last_four ?? null };
}

/** Decrypted bank numbers. Server allows admin/accounting, or the worker for their own record, and logs every call. */
export async function fetchPersonnelBanking(personnelId: string): Promise<PersonnelBanking | null> {
  const { data, error } = await supabase.rpc("admin_get_personnel_banking", { _personnel_id: personnelId });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return (row as PersonnelBanking) ?? null;
}
