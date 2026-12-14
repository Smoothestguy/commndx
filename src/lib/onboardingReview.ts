/**
 * Onboarding Review queue: workers who finished onboarding and still need their Form I-9 recorded.
 * One rule for the list, the menu badge and the tests; nothing here writes by itself.
 */
import { UNCLEAR_PHOTO, isUnclearPhoto } from "./idPhotoCheck";
import { applyCategory } from "./notificationCategories";

export const REVIEW_PATH = "/personnel/onboarding-review";
export const REVIEW_LIST_KEY = ["onboarding-review", "list"] as const;
export const REVIEW_COUNT_KEY = ["onboarding-review", "count"] as const;

/** Columns the queue and its side panel show. No SSN, ITIN or bank numbers (last four only). */
export const REVIEW_COLUMNS =
  "id,personnel_number,first_name,last_name,status,photo_url,email,phone,address,city,state,zip,date_of_birth,onboarding_status,onboarding_completed_at,i9_completed_at,deleted_at,merged_into_id,work_authorization_type,work_authorization_status,work_auth_expiry,citizenship_status,immigration_status,everify_status,everify_case_number,everify_verified_at,everify_expiry,id_document_url,ssn_last_four,bank_name,bank_account_type,bank_account_last4,direct_deposit_signed_at,w9_signed_at,ica_signed_at";
export const REVIEW_DOC_COLUMNS = "id,personnel_id,document_type,file_name,file_path,file_type,uploaded_at,ai_verified,ai_verification_confidence,ai_verification_result,ai_verified_at";
export const REVIEW_W9_COLUMNS = "id,personnel_id,status,tin_type,federal_tax_classification,signature_date,verified_at,rejection_reason";

export type ReviewWorker = {
  id: string; personnel_number: string | null; first_name: string; last_name: string; status: string | null; photo_url: string | null;
  email: string | null; phone: string | null; address: string | null; city: string | null; state: string | null; zip: string | null; date_of_birth: string | null;
  onboarding_status: string | null; onboarding_completed_at: string | null; i9_completed_at: string | null; deleted_at: string | null; merged_into_id: string | null;
  work_authorization_type: string | null; work_authorization_status: string | null; work_auth_expiry: string | null; citizenship_status: string | null; immigration_status: string | null;
  everify_status: string | null; everify_case_number: string | null; everify_verified_at: string | null; everify_expiry: string | null;
  id_document_url: string | null; ssn_last_four: string | null; bank_name: string | null; bank_account_type: string | null; bank_account_last4: string | null;
  direct_deposit_signed_at: string | null; w9_signed_at: string | null; ica_signed_at: string | null;
};
export type ReviewDoc = {
  id: string; personnel_id: string; document_type: string; file_name: string; file_path: string; file_type: string | null; uploaded_at: string | null;
  ai_verified: boolean | null; ai_verification_confidence: string | null; ai_verification_result: unknown; ai_verified_at: string | null;
};
export type ReviewW9 = { id: string; personnel_id: string; status: string; tin_type: string | null; federal_tax_classification: string | null; signature_date: string | null; verified_at: string | null; rejection_reason: string | null };

/** The queue rule: onboarding finished, I-9 not recorded, not deleted, not merged away. */
export const inReviewQueue = (p: Pick<ReviewWorker, "onboarding_status" | "i9_completed_at" | "deleted_at" | "merged_into_id">) =>
  p.onboarding_status === "completed" && !p.i9_completed_at && !p.deleted_at && !p.merged_into_id;

/** The list as shown: active only unless the toggle is on, minus rows hidden while their save runs, oldest completion first. */
export function reviewQueue<T extends Pick<ReviewWorker, "id" | "status" | "onboarding_status" | "onboarding_completed_at" | "i9_completed_at" | "deleted_at" | "merged_into_id">>(
  rows: T[], opts: { includeInactive?: boolean; hidden?: ReadonlySet<string> } = {},
): T[] {
  const at = (r: T) => (r.onboarding_completed_at ? Date.parse(r.onboarding_completed_at) : Number.POSITIVE_INFINITY);
  return rows
    .filter((r) => inReviewQueue(r) && (opts.includeInactive || r.status === "active") && !opts.hidden?.has(r.id))
    .sort((a, b) => at(a) - at(b) || a.id.localeCompare(b.id));
}

export type ReviewFlag = "missing_id" | "missing_ssn_card" | "missing_w9" | "missing_direct_deposit" | "unclear_photo" | "unverified_document";
export const FLAG_LABEL: Record<ReviewFlag, string> = {
  missing_id: "Missing ID", missing_ssn_card: "Missing SSN card", missing_w9: "Missing W-9",
  missing_direct_deposit: "Missing direct deposit", unclear_photo: UNCLEAR_PHOTO, unverified_document: "Unverified document",
};
const ID_TYPES = ["government_id", "passport", "drivers_license", "green_card_front", "work_permit"];

/** What the reviewer should look at first. A rejected W-9 counts as missing. */
export function reviewFlags(
  p: Pick<ReviewWorker, "id_document_url" | "w9_signed_at" | "bank_account_last4" | "direct_deposit_signed_at">,
  docs: (Pick<ReviewDoc, "document_type" | "ai_verified"> & { ai_verification_result?: unknown })[], w9s: Pick<ReviewW9, "status">[],
): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  if (!p.id_document_url && !docs.some((d) => ID_TYPES.includes(d.document_type))) flags.push("missing_id");
  if (!docs.some((d) => d.document_type === "ssn_card")) flags.push("missing_ssn_card");
  const usableW9 = w9s.length ? w9s.some((w) => w.status !== "rejected") : !!p.w9_signed_at;
  if (!usableW9) flags.push("missing_w9");
  if (!p.bank_account_last4 && !p.direct_deposit_signed_at) flags.push("missing_direct_deposit");
  if (docs.some(isUnclearPhoto)) flags.push("unclear_photo");
  if (docs.some((d) => d.ai_verified !== true && !isUnclearPhoto(d))) flags.push("unverified_document");
  return flags;
}

/** Wording for one document's automatic check. */
export function verificationLabel(d: Pick<ReviewDoc, "ai_verified" | "ai_verification_confidence"> & { ai_verification_result?: unknown }): string {
  if (isUnclearPhoto(d)) return UNCLEAR_PHOTO;
  if (d.ai_verified === true) return d.ai_verification_confidence ? `Verified (${d.ai_verification_confidence})` : "Verified";
  if (d.ai_verified === false) return d.ai_verification_confidence ? `Not verified (${d.ai_verification_confidence})` : "Not verified";
  return "Not checked";
}

/** The row to open after `id` leaves or is skipped: the one after it, else the one before, else none. `step` -1 moves up. */
export function neighbourId(ids: string[], id: string | null, step: 1 | -1 = 1): string | null {
  if (!ids.length) return null;
  const i = id ? ids.indexOf(id) : -1;
  if (i < 0) return step === 1 ? ids[0] : ids[ids.length - 1];
  return ids[Math.min(ids.length - 1, Math.max(0, i + step))];
}
export function afterRemoval(ids: string[], id: string): string | null {
  const i = ids.indexOf(id);
  if (i < 0) return ids[0] ?? null;
  return ids[i + 1] ?? ids[i - 1] ?? null;
}
/** Skip: the next row, wrapping to the top after the last one; nothing changes. */
export function skipTo(ids: string[], id: string): string | null {
  if (ids.length <= 1) return ids[0] ?? null;
  const i = ids.indexOf(id);
  return ids[(i + 1) % ids.length];
}

export type I9Form = { i9_date: string; work_authorization_type: string; work_auth_expiry: string; everify_status: string; everify_case_number: string };
export const todayLocal = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
export const formFor = (p: ReviewWorker, now = new Date()): I9Form => ({
  i9_date: todayLocal(now), work_authorization_type: p.work_authorization_type ?? "", work_auth_expiry: p.work_auth_expiry ?? "",
  everify_status: p.everify_status ?? "pending", everify_case_number: p.everify_case_number ?? "",
});

/**
 * What "Complete I-9" saves: always the I-9 date (stored at midday UTC so it reads as the same day in every US
 * time zone), plus only the I-9 / E-Verify fields the reviewer actually changed. Null when the date is not a real day.
 */
export function completionUpdates(form: I9Form, p: ReviewWorker): Record<string, string | null> | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.i9_date) || Number.isNaN(Date.parse(`${form.i9_date}T12:00:00Z`))) return null;
  const out: Record<string, string | null> = { i9_completed_at: `${form.i9_date}T12:00:00.000Z` };
  const norm = (v: string | null | undefined) => (v == null || v.trim() === "" ? null : v.trim());
  for (const key of ["work_authorization_type", "work_auth_expiry", "everify_status", "everify_case_number"] as const) {
    const next = norm(form[key]);
    const prev = norm(p[key]);
    if (key === "everify_status" && next === "pending" && prev === null) continue;
    if (next !== prev) out[key] = next;
  }
  return out;
}

type NotifQuery<Q> = { eq(c: string, v: unknown): Q; not(c: string, o: string, v: string): Q; or(f: string): Q; select(c: string): PromiseLike<{ data: unknown; error: unknown }> };
type NotifClient = { from(t: string): { update(v: Record<string, unknown>): any } };

/**
 * Marks this reviewer's own unread onboarding notifications about one worker as read. Other people's bells, other
 * workers and other kinds of notification (attendance, recruiting, …) are left alone. Returns how many were marked.
 */
export async function markOnboardingNotificationsRead(client: NotifClient, userId: string, workerId: string): Promise<number> {
  if (!userId || !workerId) return 0;
  const base = client.from("admin_notifications").update({ is_read: true })
    .eq("user_id", userId).eq("related_id", workerId).eq("is_read", false) as NotifQuery<any>;
  const { data, error } = await applyCategory(base as any, "onboarding").select("id");
  if (error) throw error;
  return Array.isArray(data) ? data.length : 0;
}
