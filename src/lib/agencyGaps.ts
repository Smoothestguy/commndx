// Agency workers on staff screens (owner decision, Dec 12 2026): FRG employee items (terms, tax forms, bank, sex,
// sizes, languages, photo ID) are never "missing" for them. The only profile gap is the photo, which blocks badge
// printing. Their other required items live on the agency form and show only as its status.
export const MISSING_PHOTO = "Missing: photo";
/** A photo is on file without the face-photo (biometric) consent: it may print on a badge, but is never used to identify the person until they consent. */
export const NEEDS_FACE_CONSENT = "Needs face-photo consent";
export const needsFaceConsent = (p: { agency: boolean; photoUrl?: string | null; consentAt?: string | null }) => p.agency && hasRealPhoto(p.photoUrl) && !p.consentAt;
export const agencyFormLabel = (complete: boolean) => `Agency form: ${complete ? "complete" : "incomplete"}`;

/** A generated initials avatar is not a photo. */
export const hasRealPhoto = (url?: string | null) => !!url && url.trim() !== "" && !url.startsWith("https://ui-avatars.com/");

/** The one marker an agency worker can carry on profile, roster and badge screens. */
export const agencyProfileMarker = (photoUrl?: string | null) => (hasRealPhoto(photoUrl) ? "" : MISSING_PHOTO);

/** Badge printing: an agency worker without a photo cannot get a badge; everyone else is unchanged. */
export const badgeBlock = (p: { agency: boolean; photoUrl?: string | null }) => (p.agency && !hasRealPhoto(p.photoUrl) ? MISSING_PHOTO : null);
