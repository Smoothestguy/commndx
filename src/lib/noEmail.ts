// Browser copy of supabase/functions/_shared/noEmail.ts: applicants who applied without an email carry a
// marked stand-in address. Treat it as "no email" everywhere staff see or use it.
export const NO_EMAIL_DOMAIN = "no-email.fairfieldrg.com";
export const isNoEmail = (email?: string | null) => !email || email.trim().toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`);
/** The address to show or use; empty when the applicant gave none. */
export const realEmail = (email?: string | null) => (isNoEmail(email) ? "" : String(email).trim());
