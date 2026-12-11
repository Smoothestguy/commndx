// Everything the PUBLIC apply page needs from the backend, and nothing else.
// Keep staff-only imports (hire matching, personnel helpers) out of this file: it ships to every applicant's phone.
import type { ProfilePatch } from "@/lib/profileGaps";
import { useMutation, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { retryApplicationSubmit } from "@/lib/applicationSubmit";
import type { JobPosting, PublicTaskOrderPosition, TaskOrder } from "./useStaffingApplications";

/** Shared by the hook and the apply page's early prefetch (same key, same result). */
export const jobPostingByTokenQuery = (token: string) => ({
    queryKey: ["job-posting-token", token] as const,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_postings")
        .select(`
          *,
          project_task_orders (
            *,
            projects:project_id (name)
          )
        `)
        .eq("public_token", token)
        .eq("is_open", true)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      // Fetch public-safe positions from the view (pay is nulled server-side when show_pay_publicly=false)
      let positions: PublicTaskOrderPosition[] = [];
      const taskOrderId = (data as any).task_order_id as string | undefined;
      if (taskOrderId) {
        const { data: posData, error: posErr } = await supabase
          .from("public_task_order_positions" as any)
          // The number of openings is never shown publicly, so it is not downloaded either.
          .select("id, task_order_id, position_label, advertised_pay_rate")
          .eq("task_order_id", taskOrderId);
        if (posErr) {
          console.warn("[useJobPostingByToken] positions fetch error (non-fatal):", posErr);
        } else if (posData) {
          positions = posData as unknown as PublicTaskOrderPosition[];
        }
      }

      return {
        ...(data as any),
        positions,
      } as (JobPosting & {
        project_task_orders: TaskOrder & { projects: { name: string } };
        positions: PublicTaskOrderPosition[];
      });
    },
});

export const useJobPostingByToken = (token: string) => useQuery({ ...jobPostingByTokenQuery(token), enabled: !!token });

export interface GeoSubmissionData {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  source: "device" | "ip_fallback" | null;
  capturedAt: string | null;
  error: string | null;
}

/** Thrown when an existing contact matched and the worker must confirm with a code. Carries no identity details. */
export class VerificationRequiredError extends Error {
  constructor(public channel: "email" | "sms") { super("VERIFICATION_REQUIRED"); }
}

/** Thrown when a personal invite link was already used for an application. */
export class InviteUsedError extends Error {
  constructor() { super("INVITE_USED"); }
}

export const useSubmitApplication = () => {
  return useMutation({
    mutationFn: async ({
      posting_id,
      agencyToken,
      postingToken,
      applicant: applicantData,
      answers,
      geo,
      clientSubmittedAt,
      userAgent,
      smsConsent,
      smsConsentPhone,
      smsConsentTextVersion,
      verification,
      attribution,
      profileUpdate,
      inviteCode,
      sharedInviteCode,
    }: {
      /** Someone else's personal invite that was shared with this applicant: recorded as a referral. */
      sharedInviteCode?: string;
      /** Personal invite link code (?ic=): single use, checked against the posting and phone on the server. */
      inviteCode?: string;
      /** "Finish your profile" answers and Terms acceptance; saved server-side for the applicant this submission resolves to. */
      profileUpdate?: ProfilePatch;
      verification?: { proof_id?: string; skip?: boolean };
      /** Where the applicant came from (?src=) and who referred them (?ref=). */
      attribution?: { src?: string; ref?: string };
      posting_id: string;
      agencyToken?: string;
      postingToken?: string;
      applicant: {
        first_name: string;
        last_name: string;
        phone: string;
        email: string;
        address?: string;
        city?: string;
        state?: string;
        home_zip?: string;
        photo_url?: string;
      };
      answers: Record<string, unknown>;
      geo?: GeoSubmissionData;
      clientSubmittedAt?: string;
      userAgent?: string;
      smsConsent?: boolean;
      smsConsentPhone?: string;
      smsConsentTextVersion?: string;
    }) => {
      const data = await retryApplicationSubmit(async () => {
      const { data, error } = await supabase.functions.invoke("public-application", { body: {
        action: "submit", agency_token: agencyToken, posting_token: postingToken,
        posting_id, applicant: { ...applicantData, email: applicantData.email.trim().toLowerCase() }, answers, geo, clientSubmittedAt,
        userAgent, smsConsent, smsConsentPhone, smsConsentTextVersion, verification, attribution,
        ...(profileUpdate && Object.keys(profileUpdate).length ? { profile_update: profileUpdate } : {}),
        ...(inviteCode ? { invite_code: inviteCode } : {}),
        ...(sharedInviteCode ? { shared_invite_code: sharedInviteCode } : {}),
      } });
      if (error) throw error;
      if (data?.status === "invite_used") throw new InviteUsedError();
      if (data?.status === "verification_required") throw new VerificationRequiredError(data.channel === "sms" ? "sms" : "email");
      if (!data?.id) throw new Error(data?.error || "Application could not be submitted");
      return data;
      });
      const application = data as { id: string; intake_token: string; device_token?: string; device_label?: string };

      // Send SMS confirmation if consent was given
      if (data.created && smsConsent && smsConsentPhone) {
        try {
          console.log("[Application] Sending SMS confirmation to:", smsConsentPhone);
          await supabase.functions.invoke("send-application-sms-confirmation", {
            body: {
              applicationId: application.id,
              phone: smsConsentPhone,
              firstName: applicantData.first_name,
            },
          });
          console.log("[Application] SMS confirmation sent successfully");
        } catch (smsError) {
          // Non-critical error - log but don't fail the submission
          console.error("[Application] Error sending SMS confirmation (non-critical):", smsError);
        }
      }


      return application;
    },
  });
};

// ============ APPROVE/REJECT ============

