// Applicants may apply without an email. Because every applicant record needs one, the server stores a
// clearly marked stand-in until a real address is given. Never send mail to it and never show it to staff.
export const NO_EMAIL_DOMAIN = 'no-email.fairfieldrg.com';
export const placeholderEmail = (phone10: string) => `phone-${phone10}@${NO_EMAIL_DOMAIN}`;
export const isNoEmail = (email?: string | null) => !email || email.trim().toLowerCase().endsWith(`@${NO_EMAIL_DOMAIN}`);
