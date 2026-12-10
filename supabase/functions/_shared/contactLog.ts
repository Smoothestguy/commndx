// Records that staff reached out to applicants: fills applications.contacted_at (only when empty)
// on each applicant's open applications. Never throws — a logging failure must not fail a send.
// deno-lint-ignore no-explicit-any
export async function markApplicantsContacted(service: any, applicantIds: (string | null | undefined)[], by: string | null) {
  const ids = [...new Set(applicantIds.filter((x): x is string => typeof x === "string" && x.length > 0))];
  if (!ids.length) return;
  try {
    const { error } = await service.rpc("mark_applicants_contacted", { p_applicant_ids: ids, p_by: by });
    if (error) console.error("[contact-log] mark failed:", error.message);
  } catch (e) {
    console.error("[contact-log] mark failed:", String(e));
  }
}

// deno-lint-ignore no-explicit-any
export async function markPersonnelApplicantContacted(service: any, personnelId: string, by: string | null) {
  try {
    const { error } = await service.rpc("mark_personnel_applicant_contacted", { p_personnel_id: personnelId, p_by: by });
    if (error) console.error("[contact-log] personnel mark failed:", error.message);
  } catch (e) {
    console.error("[contact-log] personnel mark failed:", String(e));
  }
}
