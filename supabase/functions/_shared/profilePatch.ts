import { z } from 'npm:zod@3';

// What the "Finish your profile" card may send. The database function validates values again and ignores unknown keys.
export const ProfilePatch = z.object({
  photo_url: z.string().max(600).optional(),
  biometric_consent: z.boolean().optional(),
  terms: z.boolean().optional(),
  sms_consent: z.boolean().optional(),
  email: z.string().trim().max(255).optional(),
  zip: z.string().trim().max(10).optional(),
  available_start: z.string().trim().max(20).optional(),
  days_per_week: z.string().trim().max(2).optional(),
  shift_pref: z.string().trim().max(10).optional(),
  work_auth: z.string().trim().max(5).optional(),
  gender: z.enum(['male', 'female']).optional(),
  shirt_size: z.string().trim().max(4).optional(),
  boot_size: z.string().trim().max(5).optional(),
  language: z.enum(['en', 'es']).optional(),
}).strict();
export type ProfilePatchInput = z.infer<typeof ProfilePatch>;

/** A photo reference must point at a profile photo this project's upload functions wrote; anything else is dropped. */
export function cleanPatch(patch: ProfilePatchInput, supabaseUrl: string): ProfilePatchInput {
  const out = { ...patch };
  const prefix = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/application-files/profile-photos/`;
  if (out.photo_url && !(out.photo_url.startsWith(prefix) && /^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(out.photo_url.slice(prefix.length)))) delete out.photo_url;
  // A face photo is only kept with its biometric consent.
  if (out.photo_url && !out.biometric_consent) delete out.photo_url;
  return out;
}
