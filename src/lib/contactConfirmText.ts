// Wording of the worker "Confirm your contact info" card, both languages (kept as a text map like profileGaps).
export const CONTACT_CONFIRM_TEXT = {
  en: { title: "Confirm your contact info", why: "We found two records for you and combined them. Check that we have the right phone and email.", phone: "Phone", email: "Email", primary: "Primary", alternate: "Alternate",
    usePhone: "Which phone should we use?", useEmail: "Which email should we use?", confirm: "Confirm", saving: "Saving…", problem: "Could not save. Please try again." },
  es: { title: "Confirma tus datos de contacto", why: "Encontramos dos registros tuyos y los unimos. Revisa que tengamos el teléfono y el correo correctos.", phone: "Teléfono", email: "Correo", primary: "Principal", alternate: "Alterno",
    usePhone: "¿Qué teléfono debemos usar?", useEmail: "¿Qué correo debemos usar?", confirm: "Confirmar", saving: "Guardando…", problem: "No se pudo guardar. Inténtalo de nuevo." },
} as const;
