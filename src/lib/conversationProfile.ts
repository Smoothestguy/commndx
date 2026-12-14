export type ConversationProfile = {
  other_participant_id?: string | null;
  other_participant_type?: string | null;
};

/** Profile destinations use only the participant identity returned with the conversation list. */
export function conversationProfileHref(contact: ConversationProfile): string | null {
  const id = contact.other_participant_id?.trim();
  if (!id) return null;
  const encodedId = encodeURIComponent(id);

  switch (contact.other_participant_type) {
    case "personnel":
      return `/personnel/${encodedId}`;
    case "applicant":
      return `/staffing/applicants?applicant=${encodedId}`;
    case "customer":
      return `/customers/${encodedId}`;
    case "vendor":
      return `/vendors/${encodedId}`;
    default:
      return null;
  }
}
