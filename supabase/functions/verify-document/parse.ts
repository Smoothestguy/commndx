// Reads the automatic check's answer. Pure (no imports) so the app's tests load it too.
// The answer is model text: it can come wrapped in a code fence, with words around it, or cut off before the end.
export type ExpectedType = 'ssn_card' | 'government_id';
export interface VerificationResult {
  verified: boolean;
  documentType: 'ssn_card' | 'government_id' | 'other' | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  issues: string[];
  message: string;
  extracted_ssn_last4?: string;
  extracted_name?: string;
  ssn_matches?: boolean;
  /** Readability only: true/false per field, never the value. */
  readable?: Record<string, boolean>;
  /** What is wrong with the photo itself. */
  photo?: Record<string, boolean>;
}

// Readability answers the worker's upload step acts on. Only yes/no per field; the values are never asked for here.
export const READABLE_FIELDS: Record<ExpectedType, string[]> = {
  government_id: ['name', 'date_of_birth', 'id_number', 'expiration_date'],
  ssn_card: ['name', 'number'],
};
export const PHOTO_FLAGS = ['glare', 'blurry', 'cut_off', 'too_far', 'too_dark'];

const yesNo = (source: unknown, keys: string[], fallback: boolean | undefined): Record<string, boolean> | undefined => {
  if (!source || typeof source !== 'object') return undefined;
  const out: Record<string, boolean> = {};
  for (const k of keys) {
    const v = (source as Record<string, unknown>)[k];
    if (typeof v === 'boolean') out[k] = v; else if (fallback !== undefined) out[k] = fallback;
  }
  return out;
};

const asObject = (text: string): Record<string, unknown> | null => {
  for (const candidate of [text, text.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      const v = JSON.parse(candidate);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch { /* try the next reading */ }
  }
  return null;
};

/**
 * The JSON object inside the model's text, or null when none can be read.
 * A cut-off or damaged answer keeps every field that was complete before the damage.
 */
export function parseAnswer(content: unknown): Record<string, unknown> | null {
  if (typeof content !== 'string') return null;
  const text = content.replace(/```[a-zA-Z]*/g, '');
  const start = text.indexOf('{');
  if (start < 0) return null;
  const stack: string[] = [];
  const cuts: { at: number; closers: string }[] = [];
  let inString = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false; else if (ch === '\\') escaped = true; else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === ',') cuts.push({ at: i, closers: [...stack].reverse().join('') });
    else if (ch === '}' || ch === ']') {
      stack.pop();
      if (!stack.length) {
        const whole = asObject(text.slice(start, i + 1));
        if (whole) return whole;
        break;
      }
    }
  }
  // Cut off or damaged: go back comma by comma to the longest part that still reads.
  for (let k = cuts.length - 1; k >= 0; k--) {
    const part = asObject(text.slice(start, cuts[k].at) + cuts[k].closers);
    if (part) return part;
  }
  return null;
}

/** The checked answer the app receives, or null when the text held nothing the check can act on. */
export function normalizeAnswer(raw: Record<string, unknown> | null, expected: ExpectedType, expectedSSNLast4?: string): VerificationResult | null {
  if (!raw) return null;
  const documentType = (['ssn_card', 'government_id', 'other'] as const).find((t) => t === raw.documentType) ?? 'unknown';
  const readable = yesNo(raw.readable, READABLE_FIELDS[expected], undefined);
  const hasReadable = !!readable && Object.keys(readable).length > 0;
  if (typeof raw.verified !== 'boolean' && documentType === 'unknown' && !hasReadable) return null;
  const result: VerificationResult = {
    // A missing verdict follows what the answer does say: the right document with nothing unreadable.
    verified: typeof raw.verified === 'boolean' ? raw.verified : documentType === expected && !Object.values(readable ?? {}).includes(false),
    documentType,
    confidence: (['high', 'medium', 'low'] as const).find((c) => c === raw.confidence) ?? 'low',
    issues: Array.isArray(raw.issues) ? raw.issues.filter((i): i is string => typeof i === 'string').slice(0, 5) : [],
    message: '',
  };
  if (hasReadable) result.readable = readable;
  const photo = yesNo(raw.photo, PHOTO_FLAGS, false);
  if (photo) result.photo = photo;
  if (typeof raw.extracted_name === 'string') result.extracted_name = raw.extracted_name.slice(0, 120);
  if (typeof raw.extracted_ssn_last4 === 'string' && /^\d{4}$/.test(raw.extracted_ssn_last4)) result.extracted_ssn_last4 = raw.extracted_ssn_last4;
  if (typeof raw.ssn_matches === 'boolean') result.ssn_matches = raw.ssn_matches;
  result.message = typeof raw.message === 'string' ? raw.message.slice(0, 300) : result.verified ? 'Document verified successfully' : 'Document verification failed';

  // SSN mismatch override - if SSN was provided but doesn't match, fail verification
  if (expected === 'ssn_card' && expectedSSNLast4) {
    if (result.ssn_matches === false) {
      result.verified = false;
      result.confidence = 'high';
      if (!result.issues.includes('SSN on card does not match entered SSN')) result.issues.push('SSN on card does not match entered SSN');
      result.message = 'The SSN on your card does not match the number you entered. Please verify and try again.';
    } else if (result.ssn_matches === true && result.verified) {
      result.message = 'SSN card verified and matches your entered SSN.';
    }
  }
  return result;
}
