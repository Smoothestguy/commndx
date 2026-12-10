// Text consent replies. Only an exact, whole-message keyword counts, so normal conversation is never
// read as consent or as an opt-out.
const clean = (body: string | null | undefined) =>
  String(body ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!\s]+$/g, "");

/** YES / SI — recorded as consent only when staff asked that number in the last 14 days (checked in the database). */
export const isOptInReply = (body: string | null | undefined) => ["yes", "si"].includes(clean(body));

/** Carrier-standard opt-out keywords. */
export const isStopReply = (body: string | null | undefined) =>
  ["stop", "stopall", "unsubscribe", "cancel", "end", "quit"].includes(clean(body));

export const CONSENT_REQUEST_TEXT =
  "Reply YES to get job alerts from Fairfield Response Group. Msg&data rates may apply. Reply STOP to opt out.";
export const CONSENT_CONFIRMATION =
  "Fairfield Response Group: Thanks, you're signed up for job alerts. Reply STOP anytime to opt out.";
