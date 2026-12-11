import { supabase } from "@/integrations/supabase/client";
import { cropSquare } from "@/components/intake/ProfilePhotoCapture";
import type { Gap, ProfilePatch } from "@/lib/profileGaps";
import { readDevices, type LinkLock } from "@/lib/linkGate";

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

export const fetchProfileGaps = (auth: ProfileAuth) => call<{ ok: true; first_name: string; gaps: Gap[] } & Partial<LinkLock>>({ action: "get", ...auth });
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
