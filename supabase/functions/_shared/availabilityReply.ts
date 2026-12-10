// Availability check-in replies. Only an exact, whole-message answer counts, so normal
// conversation ("no problem", "yes I can send it") is never read as an availability answer.
export type AvailabilityChoice = { choice: 1 | 2 | 3; spanish: boolean };

const WORDS: Record<string, AvailabilityChoice> = {
  "1": { choice: 1, spanish: false }, "2": { choice: 2, spanish: false }, "3": { choice: 3, spanish: false },
  yes: { choice: 1, spanish: false }, available: { choice: 1, spanish: false }, no: { choice: 3, spanish: false },
  uno: { choice: 1, spanish: true }, dos: { choice: 2, spanish: true }, tres: { choice: 3, spanish: true },
  si: { choice: 1, spanish: true }, disponible: { choice: 1, spanish: true },
};

export function parseAvailabilityReply(body: string | null | undefined): AvailabilityChoice | null {
  const key = String(body ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.!\s]+$/g, "");
  return Object.prototype.hasOwnProperty.call(WORDS, key) ? WORDS[key] : null;
}

export function availabilityConfirmation(c: AvailabilityChoice): string {
  if (c.spanish) {
    if (c.choice === 1) return "Fairfield Response Group: Gracias. Queda como disponible ahora. Le avisaremos cuando haya trabajo.";
    if (c.choice === 2) return "Fairfield Response Group: Gracias. Queda como disponible en 2 semanas.";
    return "Fairfield Response Group: Entendido, no por ahora. Responda 1 cuando este disponible.";
  }
  if (c.choice === 1) return "Fairfield Response Group: Thanks. You're marked available now. We'll text you when a job opens.";
  if (c.choice === 2) return "Fairfield Response Group: Thanks. You're marked available in 2 weeks.";
  return "Fairfield Response Group: Got it, not right now. Reply 1 anytime you're ready to work.";
}
