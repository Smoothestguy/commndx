// Readability check for ID and Social Security card photos picked in onboarding. Pure rules: what the on-device
// measurements mean, what the automatic check's answer means, when the worker must retake, the EN/ES wording and
// the small result saved with the document. Nothing read off the card is ever kept here.
export type CheckedType = "government_id" | "ssn_card";
export type PhotoReason = "too_dark" | "glare" | "blurry" | "cut_off" | "too_far" | "unreadable" | "wrong_document" | "not_accepted";
export type FieldKey = "name" | "date_of_birth" | "id_number" | "expiration_date" | "number";
export type CheckStatus = "passed" | "unclear" | "not_checked";
export type Lang = "en" | "es";

/** Tuned to pass normal good photos: only clearly bad ones are stopped on the device; the rest goes to the automatic check. */
export const PHOTO_THRESHOLDS = {
  /** Longer side, in pixels, of the copy the device measures. */
  analysisSize: 640,
  /** Variance of the Laplacian (0-255 grey) below this is blurry. */
  blurVariance: 20,
  /** Average brightness (0-255) below this is too dark. */
  darkMean: 55,
  /** A pixel is blown out when red, green and blue are all at least this. */
  glareLevel: 245,
  /** Squares along the longer side when looking for a blown-out patch. */
  glareGrid: 48,
  /** Share of a square's pixels that must be blown out. */
  glareCellShare: 0.6,
  /** A patch counts as glare from this share of the photo... */
  glareMinShare: 0.015,
  /** ...up to this share; anything larger is a white background, not glare. */
  glareMaxShare: 0.4,
  /** Longer side of the copy sent to the automatic check. */
  aiImageSize: 1600,
  /** How long the worker waits for the automatic check before the photo is saved as Not checked. */
  aiTimeoutMs: 10_000,
  /** Failed photos per document before the worker may continue with an unclear one. */
  maxAttempts: 3,
} as const;

export interface Box { x: number; y: number; w: number; h: number }
export interface PhotoMetrics { mean: number; blurVariance: number; glare: (Box & { share: number }) | null }

/** Measures an RGBA pixel buffer (already scaled down): brightness, sharpness and the largest blown-out patch inside the photo. */
export function measurePixels(rgba: ArrayLike<number>, width: number, height: number, t: typeof PHOTO_THRESHOLDS = PHOTO_THRESHOLDS): PhotoMetrics {
  const n = width * height;
  const grey = new Float32Array(n);
  const blown = new Uint8Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    grey[i] = y; sum += y;
    if (r >= t.glareLevel && g >= t.glareLevel && b >= t.glareLevel) blown[i] = 1;
  }
  let ls = 0, ls2 = 0, ln = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const l = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - width] - grey[i + width];
    ls += l; ls2 += l * l; ln++;
  }
  const blurVariance = ln ? ls2 / ln - (ls / ln) ** 2 : 0;

  const cell = Math.max(1, Math.ceil(Math.max(width, height) / t.glareGrid));
  const cols = Math.ceil(width / cell), rows = Math.ceil(height / cell);
  const hot = new Uint8Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    let c = 0, total = 0;
    for (let y = cy * cell; y < Math.min(height, (cy + 1) * cell); y++) for (let x = cx * cell; x < Math.min(width, (cx + 1) * cell); x++) { total++; c += blown[y * width + x]; }
    if (total && c / total >= t.glareCellShare) hot[cy * cols + cx] = 1;
  }
  const seen = new Uint8Array(cols * rows);
  let best: (Box & { share: number }) | null = null;
  for (let start = 0; start < hot.length; start++) {
    if (!hot[start] || seen[start]) continue;
    const stack = [start]; seen[start] = 1;
    let count = 0, x0 = cols, y0 = rows, x1 = -1, y1 = -1, edge = false;
    while (stack.length) {
      const k = stack.pop() as number; const cx = k % cols, cy = (k - cx) / cols;
      count++; x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
      if (cx === 0 || cy === 0 || cx === cols - 1 || cy === rows - 1) edge = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (hot[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    // A white patch that reaches the edge of the photo is the table or paper around the card, not glare on it.
    const share = count / (cols * rows);
    if (edge || share < t.glareMinShare || share > t.glareMaxShare) continue;
    if (!best || share > best.share) best = { share, x: x0 / cols, y: y0 / rows, w: (x1 - x0 + 1) / cols, h: (y1 - y0 + 1) / rows };
  }
  return { mean: n ? sum / n : 0, blurVariance, glare: best };
}

/** What the device alone can tell is wrong. A dark photo is reported only as dark: sharpness means nothing in the dark. */
export function deviceProblems(m: PhotoMetrics | null, t: typeof PHOTO_THRESHOLDS = PHOTO_THRESHOLDS): PhotoReason[] {
  if (!m) return [];
  if (m.mean < t.darkMean) return ["too_dark"];
  const out: PhotoReason[] = [];
  if (m.glare) out.push("glare");
  if (m.blurVariance < t.blurVariance) out.push("blurry");
  return out;
}

export const FIELDS: Record<CheckedType, FieldKey[]> = {
  government_id: ["name", "date_of_birth", "id_number", "expiration_date"],
  ssn_card: ["name", "number"],
};

/** The automatic check's answer, as far as these rules read it. */
export interface AiAnswer {
  verified?: boolean;
  documentType?: string;
  confidence?: string;
  readable?: Partial<Record<FieldKey, boolean>> | null;
  photo?: Partial<Record<"glare" | "blurry" | "cut_off" | "too_far" | "too_dark", boolean>> | null;
}
export interface AiProblems { reasons: PhotoReason[]; unreadable: FieldKey[]; seen: string | null }
const HINTS = ["glare", "blurry", "cut_off", "too_far", "too_dark"] as const;

/** What the automatic check found wrong with the photo. Empty reasons means it passed. */
export function aiProblems(a: AiAnswer, expected: CheckedType): AiProblems {
  const seen = typeof a.documentType === "string" ? a.documentType : null;
  const unreadable = FIELDS[expected].filter((f) => a.readable?.[f] === false);
  // The other card in this step is a plain mix-up. "Something else" with unreadable fields is more often a card hidden by glare.
  const mixedUp = seen === (expected === "government_id" ? "ssn_card" : "government_id");
  if (mixedUp || (seen === "other" && !unreadable.length)) return { reasons: ["wrong_document"], unreadable: [], seen };
  if (unreadable.length) return { reasons: ["unreadable", ...HINTS.filter((h) => a.photo?.[h] === true)], unreadable, seen };
  // An ID the check refuses for another reason was already not accepted before this check existed.
  if (expected === "government_id" && a.verified === false) return { reasons: ["not_accepted"], unreadable: [], seen };
  return { reasons: [], unreadable: [], seen };
}

/** After a photo is looked at: use it, take it again, or (from the third failed photo) let the worker choose. */
export function decide(reasons: PhotoReason[], failedSoFar: number, max: number = PHOTO_THRESHOLDS.maxAttempts): "pass" | "retake" | "retake_or_continue" {
  if (!reasons.length) return "pass";
  return failedSoFar + 1 >= max ? "retake_or_continue" : "retake";
}

/** What is saved with the document: words from fixed lists only. */
export interface StoredCheck { status: CheckStatus; reasons: PhotoReason[]; unreadable: FieldKey[]; attempts: number; confidence?: "high" | "medium" | "low" }
export function storedCheck(status: CheckStatus, attempts: number, problems?: { reasons: PhotoReason[]; unreadable?: FieldKey[] }, confidence?: string): StoredCheck {
  const c = confidence === "high" || confidence === "medium" || confidence === "low" ? confidence : undefined;
  return { status, reasons: status === "passed" ? [] : problems?.reasons ?? [], unreadable: status === "passed" ? [] : problems?.unreadable ?? [], attempts, ...(c ? { confidence: c } : {}) };
}
/** The check to send when onboarding is completed, read from an uploaded document kept in the form. */
export function checkForSave(doc: unknown): StoredCheck | null {
  const v = (doc as { verification?: { check?: StoredCheck; verified?: boolean; confidence?: string } } | null)?.verification;
  if (!v) return null;
  if (v.check && ["passed", "unclear", "not_checked"].includes(v.check.status)) return storedCheck(v.check.status, Number(v.check.attempts) || 0, v.check, v.check.confidence ?? v.confidence);
  return v.verified === true ? storedCheck("passed", 0, undefined, v.confidence) : null;
}
/** May the worker go on with this uploaded document? Unclear (after three tries) and Not checked never block. */
export function documentUsable(doc: unknown): boolean {
  const v = (doc as { verification?: { check?: StoredCheck; verified?: boolean } } | null)?.verification;
  if (!v) return true;
  if (v.check && (v.check.status === "unclear" || v.check.status === "not_checked")) return true;
  return v.verified === true;
}

/** Staff wording for a saved document. */
export const UNCLEAR_PHOTO = "Unclear photo";
export function savedCheckStatus(result: unknown): CheckStatus | null {
  const s = (result as { status?: unknown } | null)?.status;
  return s === "passed" || s === "unclear" || s === "not_checked" ? s : null;
}
export const isUnclearPhoto = (d: { ai_verification_result?: unknown }) => savedCheckStatus(d.ai_verification_result) === "unclear";

const DOC: Record<CheckedType, Record<Lang, { your: string; a: string; card: string }>> = {
  government_id: { en: { your: "ID", a: "an ID", card: "ID" }, es: { your: "ID", a: "una ID", card: "ID" } },
  ssn_card: {
    en: { your: "Social Security card", a: "a Social Security card", card: "card" },
    es: { your: "tarjeta de Seguro Social", a: "una tarjeta de Seguro Social", card: "tarjeta" },
  },
};
const OTHER: Record<Lang, string> = { en: "a different document", es: "un documento diferente" };
const FIELD_WORD: Record<CheckedType, Partial<Record<FieldKey, Record<Lang, string>>>> = {
  government_id: {
    id_number: { en: "ID number", es: "número de ID" }, expiration_date: { en: "expiration date", es: "fecha de vencimiento" },
    date_of_birth: { en: "date of birth", es: "fecha de nacimiento" }, name: { en: "name", es: "nombre" },
  },
  ssn_card: { number: { en: "Social Security number", es: "número de Seguro Social" }, name: { en: "name", es: "nombre" } },
};
const list = (words: string[], lang: Lang) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${lang === "es" ? "y" : "and"} ${words[words.length - 1]}`);

/** The worker's message for one problem, in one language. */
export function problemText(reason: PhotoReason, lang: Lang, type: CheckedType, ctx: { unreadable?: FieldKey[]; seen?: string | null } = {}): string {
  const d = DOC[type][lang];
  const es = lang === "es";
  switch (reason) {
    case "glare": return es ? `Hay reflejo en su ${d.card}. Apague el flash e incline la tarjeta un poco.` : `Light is shining on your ${d.card}. Turn off the flash and tilt the card slightly.`;
    case "blurry": return es ? "La foto está borrosa. Mantenga el teléfono quieto y toque la tarjeta en la pantalla para enfocar." : "Photo is blurry. Hold the phone steady and tap the card on screen to focus.";
    case "cut_off": return es ? `Falta parte de su ${d.card}. Ponga las 4 esquinas en la foto.` : `Part of your ${d.card} is missing. Fit all 4 corners in the photo.`;
    case "too_far": return es ? "Acérquese. La tarjeta debe llenar la foto." : "Move closer. The card should fill the photo.";
    case "too_dark": return es ? "Muy oscuro. Muévase a un lugar con más luz, sin flash." : "Too dark. Move to a brighter spot, without flash.";
    case "unreadable": {
      const words = (ctx.unreadable ?? []).map((f) => FIELD_WORD[type][f]?.[lang]).filter((w): w is string => !!w);
      if (!words.length) return es ? `No podemos leer su ${d.card}. Tome la foto otra vez.` : `We can't read your ${d.card}. Retake it so it's clear.`;
      return es ? `No podemos leer su ${list(words, lang)}. Tome la foto otra vez.` : `We can't read your ${list(words, lang)}. Retake it so ${words.length > 1 ? "they're" : "it's"} clear.`;
    }
    case "wrong_document": {
      const seen = ctx.seen === "government_id" || ctx.seen === "ssn_card" ? DOC[ctx.seen][lang].a : OTHER[lang];
      return es ? `Esto parece ${seen}. Suba su ${d.your} aquí.` : `This looks like ${seen}. Please upload your ${d.your} here.`;
    }
    case "not_accepted": return es ? `No podemos aceptar esta foto. Tome una foto clara de su ${d.card} original.` : `We can't accept this photo. Take a clear photo of your original ${d.card}.`;
  }
}

/** Fixed labels around the messages. */
export const CHECK_WORDS = {
  retake: { en: "Retake", es: "Tomar otra vez" },
  useAnyway: { en: "Continue with this photo", es: "Continuar con esta foto" },
  mayContinue: { en: "You can continue with this photo. Our office may ask you for a clearer one.", es: "Puede continuar con esta foto. Es posible que nuestra oficina le pida una más clara." },
  unclear: { en: "Unclear photo", es: "Foto poco clara" },
  notChecked: { en: "Not checked", es: "No revisada" },
  glareArea: { en: "Glare", es: "Reflejo" },
} as const satisfies Record<string, Record<Lang, string>>;

/** The automatic check's answer when it can be acted on; null (saved as Not checked) for anything else, such as an answer that could not be read. */
export function usableAnswer<T>(data: T): T | null {
  const a = data as { verified?: unknown; documentType?: unknown; readable?: unknown; unavailable?: unknown } | null;
  if (!a || typeof a !== "object" || a.unavailable === true || typeof a.verified !== "boolean") return null;
  const knownType = a.documentType === "government_id" || a.documentType === "ssn_card" || a.documentType === "other";
  if (!knownType && (!a.readable || typeof a.readable !== "object")) return null;
  return data;
}

/** Everything else the upload box says, in both languages. The label comes from the screen, so Spanish toasts do not repeat it. */
export const UPLOAD_WORDS = {
  selectFile: { en: "Select File", es: "Seleccionar archivo" },
  formats: { en: "JPG, PNG, WebP, or PDF (max 10MB)", es: "JPG, PNG, WebP o PDF (máx. 10MB)" },
  checking: { en: "AI is verifying document...", es: "La IA está verificando el documento..." },
  uploading: { en: "Uploading...", es: "Subiendo..." },
  checkEnabled: { en: "AI verification enabled", es: "Verificación con IA activada" },
  removed: { en: "Document removed", es: "Documento eliminado" },
  invalidType: { en: "Invalid file type. Please upload JPG, PNG, WebP, or PDF.", es: "Tipo de archivo no válido. Suba un JPG, PNG, WebP o PDF." },
  tooLarge: { en: "File too large. Maximum size is 10MB.", es: "El archivo es demasiado grande. El máximo es 10MB." },
} as const satisfies Record<string, Record<Lang, string>>;
export const uploadedText = (label: string, lang: Lang) => (lang === "es" ? "Documento subido correctamente" : `${label} uploaded successfully`);
export const verifiedText = (label: string, lang: Lang) => (lang === "es" ? "Documento verificado correctamente" : `${label} verified successfully`);
export const uploadFailedText = (fileName: string, lang: Lang) => (lang === "es" ? `No se pudo subir ${fileName}` : `Failed to upload ${fileName}`);

const CONFIDENCE: Record<string, Record<Lang, string>> = { high: { en: "high", es: "alta" }, medium: { en: "medium", es: "media" }, low: { en: "low", es: "baja" } };
/** The line under a saved document. Fixed wording only: the check's own free text is never shown to the worker. */
export function savedResultText(v: { verified?: boolean; confidence?: string; ssn_matches?: boolean }, lang: Lang): { ok: boolean; text: string } {
  const es = lang === "es";
  if (v.verified) {
    const c = CONFIDENCE[v.confidence ?? ""]?.[lang];
    return { ok: true, text: es ? `✓ Verificado${c ? ` (confianza ${c})` : ""}` : `✓ Verified${c ? ` (${c} confidence)` : ""}` };
  }
  if (v.ssn_matches === false) {
    return { ok: false, text: es
      ? "✗ El número de su tarjeta no coincide con el número de Seguro Social que escribió. Revise el número o suba la tarjeta correcta."
      : "✗ The number on your card does not match the Social Security number you entered. Check the number or upload the right card." };
  }
  return { ok: false, text: es
    ? "✗ No pudimos verificar este documento. Elimínelo y suba una foto clara del original."
    : "✗ We couldn't verify this document. Remove it and upload a clear photo of the original." };
}
