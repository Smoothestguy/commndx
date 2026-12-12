import { supabase } from "@/integrations/supabase/client";
import { cropSquare } from "@/components/intake/ProfilePhotoCapture";
import type { Gap, ProfilePatch } from "@/lib/profileGaps";
import { readDevices, type LinkLock } from "@/lib/linkGate";
import type { AgencyForm } from "@/lib/agencyWorkerForm";

/** How the server knows whose profile this is: a texted personal link, an assignment confirmation link, or the signed-in worker. */
export type ProfileAuth = { token: string } | { confirm_token: string } | Record<string, never>;

async function call<T>(body: Record<string, unknown>): Promise<T> {
  // Link-identified requests carry this browser's remembered device keys; the link alone unlocks nothing personal.
  const viaLink = "token" in body || "confirm_token" in body;
  const { data, error } = await supabase.functions.invoke("profile-update", { body: viaLink ? { ...body, devices: readDevices() } : body });
  if (error) {
    let message = "Request failed";
    try { message = (await (error as { context?: Response }).context?.json())?.error ?? message; } catch { /* body already read */ }
    throw new Error(message);
  }
  return data as T;
}

/** Agency workers only: what they put on file besides the shared profile items. */
export type WorkerExtras = { emergency: { name: string; relationship: string | null; phone: string } | null; languages: string[];
  certifications: { id: string; name: string; organization: string | null; expiry_date: string | null; has_file?: boolean }[]; id_on_file: boolean };
export type ExtrasPatch = { emergency?: { name: string; relationship?: string; phone: string }; languages?: string[];
  add_certifications?: { name: string; organization?: string; expiry_date?: string }[]; remove_certifications?: string[] };
/** A staffing agency worker's page shows the agency's own name and logo, "for Fairfield Response Group". */
export type AgencyBrand = { name: string; logo_url: string | null };
export const fetchProfileGaps = (auth: ProfileAuth) => call<{ ok: true; first_name: string; gaps: Gap[]; extras?: WorkerExtras | null; form?: AgencyForm | null; brand?: AgencyBrand | null } & Partial<LinkLock>>({ action: "get", ...auth });
export const saveWorkerExtras = (auth: ProfileAuth, extras: ExtrasPatch) => call<{ ok: true; extras: WorkerExtras }>({ action: "extras_save", ...auth, extras });
const fileBase64 = async (file: File) => {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
};
export const uploadWorkerId = async (auth: ProfileAuth, file: File) =>
  call<{ ok: true; extras: WorkerExtras }>({ action: "id_upload", ...auth, type: file.type, bytes: await fileBase64(file) });
/** Optional copy of a certification the worker listed. */
export const uploadWorkerCert = async (auth: ProfileAuth, certId: string, file: File) =>
  call<{ ok: true; extras: WorkerExtras }>({ action: "cert_upload", ...auth, cert_id: certId, type: file.type, bytes: await fileBase64(file) });
/** Agency worker form: legal name, plus email and home ZIP when the worker typed them (both optional). */
export const saveAgencyBasics = (auth: ProfileAuth, basics: { first_name: string; last_name: string; email?: string; zip?: string }) =>
  call<{ ok: true; errors: string[]; form: AgencyForm | null }>({ action: "agency_save", ...auth, basics });
export const submitAgencyForm = (auth: ProfileAuth, v: { employer_ack: boolean; /** Answer to the location check-in question. */ location: boolean; /** Required. */ text_consent: boolean; /** Required when an email is on file. */ email_consent: boolean; language: "en" | "es" }) =>
  call<{ ok: boolean; missing: string[]; form: AgencyForm | null }>({ action: "agency_submit", ...auth, ...v });
export const saveProfileGaps = (auth: ProfileAuth, patch: ProfilePatch) => call<{ ok: true; gaps: Gap[]; errors: string[] }>({ action: "save", ...auth, patch });

/** Square-crops the photo and stores it through the profile service; returns the private reference to save. */
export const profilePhotoUploader = (auth: ProfileAuth) => async (file: File): Promise<string> => {
  const blob = await cropSquare(file);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const type = blob.type === "image/png" ? "image/png" : blob.type === "image/webp" ? "image/webp" : "image/jpeg";
  return (await call<{ reference: string }>({ action: "photo", ...auth, type, bytes: btoa(binary) })).reference;
};

export type ProfileRequestPreview = { message: string; language: "en" | "es"; can_text: boolean; reason: string | null; gaps: Gap[] };
export const previewProfileRequest = (entity_type: "applicant" | "personnel", entity_id: string) =>
  call<ProfileRequestPreview>({ action: "request_preview", entity_type, entity_id });
export const sendProfileRequest = (entity_type: "applicant" | "personnel", entity_id: string) =>
  call<{ sent: boolean; error?: string }>({ action: "request_send", entity_type, entity_id });
