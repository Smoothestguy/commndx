// Agency admin invitation: owner wording (never includes pay) and how long an unused invitation lasts.
export const INVITE_DAYS = 14;
export const INVITE_TEXT = {
  en: (agency: string, link: string, textLine: string) => `${agency} has been set up on the Fairfield Response Group contractor portal. Sign in here to add your team: ${link}. Questions? Text ${textLine}.`,
  es: (agency: string, link: string, textLine: string) => `${agency} ya está en el portal de contratistas de Fairfield Response Group. Entre aquí para agregar a su equipo: ${link}. ¿Preguntas? Envíe un mensaje al ${textLine}.`,
};
/** An invitation nobody used in time stops working; staff press Resend. Accounts that already signed in never expire here. */
export const inviteExpired = (u: { status: string; invite_expires_at?: string | null }, now = Date.now()) =>
  u.status === 'invited' && !!u.invite_expires_at && new Date(u.invite_expires_at).getTime() < now;
