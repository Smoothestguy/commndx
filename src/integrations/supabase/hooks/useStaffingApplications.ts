import { PERSONNEL_SAFE_COLUMNS } from "@/lib/personnelColumns";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { createPersonnelOverride, findContactMatches, logCreateAnyway, parseDuplicateError } from "@/lib/contactMatches";
import { askHireMatch, HireCancelledError, hireMatchesFrom } from "@/lib/hireMatch";
import { retryApplicationSubmit } from '@/lib/applicationSubmit';
import { readPersonnelHistories } from '@/lib/personnelHistoryReader';
import { personnelDeleteBlocked, personnelHistorySummary } from '@/lib/personnelHistory';

// Types
export interface TaskOrder {
  id: string;
  project_id: string;
  title: string;
  job_description: string | null;
  work_summary?: string | null;
  headcount_needed: number;
  start_at: string | null;
  location_address: string | null;
  location_lat: number | null;
  location_lng: number | null;
  status: 'draft' | 'open' | 'filled' | 'closed';
  approx_duration?: string | null;
  days_per_week?: number | null;
  hours_per_day?: number | null;
  schedule_notes?: string | null;
  per_diem_amount?: number | null;
  per_diem_notes?: string | null;
  lodging_status?: 'provided' | 'stipend' | 'not_provided' | null;
  lodging_notes?: string | null;
  meals_provided?: boolean | null;
  meals_notes?: string | null;
  mob_demob_paid?: boolean | null;
  mob_demob_notes?: string | null;
  created_at: string;
  updated_at: string;
  projects?: {
    name: string;
    customer_id?: string;
  };
}

export interface TaskOrderPosition {
  id: string;
  task_order_id: string;
  rate_bracket_id: string | null;
  position_label: string;
  headcount: number;
  advertised_pay_rate: number | null;
  show_pay_publicly: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicTaskOrderPosition {
  id: string;
  task_order_id: string;
  position_label: string;
  headcount: number;
  advertised_pay_rate: number | null;
}

export interface JobPosting {
  id: string;
  task_order_id: string;
  public_token: string;
  is_open: boolean;
  form_template_id: string | null;
  created_at: string;
  project_task_orders?: TaskOrder;
}

export interface Applicant {
  vendor_id?: string | null;
  role_tags?: string[] | null;
  staff_notes?: string | null;
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string;
  address: string | null;
  city: string | null;
  state: string | null;
  home_zip: string | null;
  home_lat: number | null;
  home_lng: number | null;
  photo_url: string | null;
  status: 'new' | 'approved' | 'rejected' | 'inactive' | 'archived';
  geocoded_at: string | null;
  geocode_source: string | null;
  is_geocodable: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface Application {
  id: string;
  job_posting_id: string;
  applicant_id: string;
  answers: Record<string, unknown>;
  status: 'submitted' | 'reviewing' | 'approved' | 'rejected' | 'needs_info' | 'updated';
  notes: string | null;
  created_at: string;
  updated_at: string;
  submitted_at?: string | null;
  edit_token?: string | null;
  edit_token_expires_at?: string | null;
  missing_fields?: string[];
  admin_message?: string | null;
  contacted_at?: string | null;
  contacted_by?: string | null;
  /** 0–100 triage score computed in the database, with its plain-English breakdown. */
  score?: number | null;
  score_breakdown?: unknown;
  scored_at?: string | null;
  /** Exact position applied for (task_order_positions.id); older applications only have the label in answers. */
  position_id?: string | null;
  /** Where the applicant came from (qr, sms_invite, recall, facebook, referral…); "unknown" when not recorded. */
  source?: string | null;
  referrer_personnel_id?: string | null;
  applicants?: Applicant;
  job_postings?: JobPosting & {
    project_task_orders?: TaskOrder & {
      projects?: { name: string };
    };
  };
}

// ============ TASK ORDERS ============

export const useTaskOrders = (projectId?: string) => {
  return useQuery({
    queryKey: ["task-orders", projectId],
    queryFn: async () => {
      let query = supabase
        .from("project_task_orders")
        .select(`
          *,
          projects:project_id (name, customer_id)
        `)
        .order("created_at", { ascending: false });

      if (projectId) {
        query = query.eq("project_id", projectId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as TaskOrder[];
    },
  });
};

export const useCreateTaskOrder = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (taskOrder: Omit<TaskOrder, 'id' | 'created_at' | 'updated_at' | 'projects'>) => {
      const { data, error } = await supabase
        .from("project_task_orders")
        .insert(taskOrder)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-orders"] });
    },
  });
};

export const useUpdateTaskOrder = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<TaskOrder> & { id: string }) => {
      const { data, error } = await supabase
        .from("project_task_orders")
        .update(updates as never)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-orders"] });
    },
  });
};

// ============ TASK ORDER POSITIONS ============

export const useTaskOrderPositions = (taskOrderId?: string) => {
  return useQuery({
    queryKey: ["task-order-positions", taskOrderId],
    queryFn: async () => {
      if (!taskOrderId) return [] as TaskOrderPosition[];
      const { data, error } = await supabase
        .from("task_order_positions")
        .select("*")
        .eq("task_order_id", taskOrderId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as TaskOrderPosition[];
    },
    enabled: !!taskOrderId,
  });
};

export interface TaskOrderPositionInput {
  id?: string;
  rate_bracket_id: string | null;
  position_label: string;
  headcount: number;
  advertised_pay_rate: number | null;
  show_pay_publicly: boolean;
  notes: string | null;
}

// Replace all positions for a task order (add/update/remove via diff)
export const useReplaceTaskOrderPositions = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      taskOrderId,
      positions,
    }: {
      taskOrderId: string;
      positions: TaskOrderPositionInput[];
    }) => {
      // Fetch existing
      const { data: existing, error: fetchErr } = await supabase
        .from("task_order_positions")
        .select("id")
        .eq("task_order_id", taskOrderId);
      if (fetchErr) throw fetchErr;

      const keepIds = new Set(positions.filter((p) => p.id).map((p) => p.id as string));
      const toDelete = (existing || []).filter((r) => !keepIds.has(r.id)).map((r) => r.id);

      if (toDelete.length > 0) {
        const { error: delErr } = await supabase
          .from("task_order_positions")
          .delete()
          .in("id", toDelete);
        if (delErr) throw delErr;
      }

      for (const p of positions) {
        if (p.id) {
          const { error: updErr } = await supabase
            .from("task_order_positions")
            .update({
              rate_bracket_id: p.rate_bracket_id,
              position_label: p.position_label,
              headcount: p.headcount,
              advertised_pay_rate: p.advertised_pay_rate,
              show_pay_publicly: p.show_pay_publicly,
              notes: p.notes,
            })
            .eq("id", p.id);
          if (updErr) throw updErr;
        } else {
          const { error: insErr } = await supabase
            .from("task_order_positions")
            .insert({
              task_order_id: taskOrderId,
              rate_bracket_id: p.rate_bracket_id,
              position_label: p.position_label,
              headcount: p.headcount,
              advertised_pay_rate: p.advertised_pay_rate,
              show_pay_publicly: p.show_pay_publicly,
              notes: p.notes,
            });
          if (insErr) throw insErr;
        }
      }
      return true;
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["task-order-positions", variables.taskOrderId] });
      queryClient.invalidateQueries({ queryKey: ["task-orders"] });
    },
  });
};

// ============ JOB POSTINGS ============

export const useJobPostings = (taskOrderId?: string) => {
  return useQuery({
    queryKey: ["job-postings", taskOrderId],
    queryFn: async () => {
      let query = supabase
        .from("job_postings")
        .select(`
          *,
          project_task_orders (
            *,
            task_order_positions (*),
            projects:project_id (name, city, state, zip, site_lat, site_lng, address)
          )
        `)
        .order("created_at", { ascending: false });

      if (taskOrderId) {
        query = query.eq("task_order_id", taskOrderId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as JobPosting[];
    },
  });
};

export const useJobPostingByToken = (token: string) => {
  return useQuery({
    queryKey: ["job-posting-token", token],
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
          .select("*")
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
    enabled: !!token,
  });
};

export const useCreateJobPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ taskOrderId, formTemplateId }: { taskOrderId: string; formTemplateId?: string }) => {
      const { data, error } = await supabase
        .from("job_postings")
        .insert({ 
          task_order_id: taskOrderId,
          form_template_id: formTemplateId || null
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job-postings"] });
    },
  });
};

export const useUpdateJobPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, formTemplateId }: { id: string; formTemplateId: string | null }) => {
      const { data, error } = await supabase
        .from("job_postings")
        .update({ form_template_id: formTemplateId })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job-postings"] });
    },
  });
};

export const useToggleJobPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, is_open }: { id: string; is_open: boolean }) => {
      const { data, error } = await supabase
        .from("job_postings")
        .update({ is_open })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["job-postings"] });
    },
  });
};

// ============ APPLICANTS ============

export const useApplicants = () => {
  return useQuery({
    queryKey: ["applicants"],
    queryFn: async () => {
      const all: Applicant[] = [];
      for (let offset = 0; ; offset += 500) {
      const { data, error } = await supabase
        .from("applicants")
        .select("*")
        .order("created_at", { ascending: false }).order('id').range(offset, offset + 499);

      if (error) throw error;
      all.push(...(data as Applicant[]));
      if (data.length < 500) break;
      }
      return all;
    },
  });
};

// ============ APPLICATIONS ============

export const useApplications = (filters?: { postingId?: string; status?: string; projectId?: string }) => {
  return useQuery({
    queryKey: ["applications", filters],
    queryFn: async () => {
      const all: Application[] = [];
      for (let offset=0; ;offset+=500) {
      let query = supabase
        .from("applications")
        .select(`
          *,
          applicants (*),
          job_postings (
            *,
            project_task_orders (
              *,
              projects:project_id (name)
            )
          )
        `)
        .order("submitted_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }).order('id').range(offset,offset+499);

      if (filters?.postingId) {
        query = query.eq("job_posting_id", filters.postingId);
      }

      if (filters?.status) {
        query = query.eq("status", filters.status as 'submitted' | 'reviewing' | 'approved' | 'rejected');
      }

      const { data, error } = await query;
      if (error) throw error;
      all.push(...(data as Application[]));
      if(data.length<500)break;
      }

      // Filter by project if needed (must be done client-side due to nested join)
      let result = all;
      if (filters?.projectId) {
        result = result.filter(
          (app) => app.job_postings?.project_task_orders?.project_id === filters.projectId
        );
      }

      return result;
    },
  });
};

// ============ PUBLIC SUBMISSION (no auth required) ============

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
    }: {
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
      } });
      if (error) throw error;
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

export type ApprovalRecordType = "personnel" | "vendor" | "customer" | "personnel_vendor";

export const useApproveApplicationWithType = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ 
      applicationId, 
      recordType,
      notes 
    }: { 
      applicationId: string; 
      recordType: ApprovalRecordType;
      notes?: string;
    }) => {
      // Get the application with applicant data
      const { data: application, error: fetchError } = await supabase
        .from("applications")
        .select(`
          *,
          applicants (*)
        `)
        .eq("id", applicationId)
        .single();

      if (fetchError) throw fetchError;

      // Prevent double-approval
      if (application.status === 'approved') {
        throw new Error('Application is already approved');
      }

      const applicant = application.applicants as Applicant;
      // Ask about matching personnel before any write, so Cancel leaves the application untouched.
      const hireDecision = recordType === "personnel" || recordType === "personnel_vendor" ? await resolveHireDecision(applicant) : null;

      // Update application status
      const { error: appUpdateError } = await supabase
        .from("applications")
        .update({ status: 'approved', notes })
        .eq("id", applicationId);

      if (appUpdateError) throw appUpdateError;

      // Update applicant status
      const { error: applicantUpdateError } = await supabase
        .from("applicants")
        .update({ status: 'approved' })
        .eq("id", application.applicant_id);

      if (applicantUpdateError) throw applicantUpdateError;

      let createdPersonnel = null;
      let createdVendor = null;
      let createdCustomer = null;

      // Create records based on record type
      if (recordType === "personnel" || recordType === "personnel_vendor") {
        const hired = await hirePersonnel(applicant, hireDecision!);
        createdPersonnel = hired.personnel;
        if (!hired.linked) {
          // Send onboarding email
          try {
            await supabase.functions.invoke("send-personnel-onboarding-email", {
              body: {
                personnelId: hired.personnel.id,
                email: applicant.email,
                firstName: applicant.first_name,
                lastName: applicant.last_name,
              },
            });
          } catch (emailErr) {
            console.error("[Approve] Error sending onboarding email:", emailErr);
          }
        }
      }

      if (recordType === "vendor" || recordType === "personnel_vendor") {
        // Check if vendor already exists
        const { data: existingVendor } = await supabase
          .from("vendors")
          .select("id")
          .eq("email", applicant.email)
          .maybeSingle();

        if (existingVendor) {
          createdVendor = { ...existingVendor, _linkedExisting: true };
        } else if (!existingVendor) {
          const { data: vendor, error: vendorError } = await supabase
            .from("vendors")
            .insert({
              name: `${applicant.first_name} ${applicant.last_name}`,
              email: applicant.email,
              phone: applicant.phone || null,
              company: null,
              specialty: null,
              status: 'active' as const,
              rating: 0,
            })
            .select()
            .single();

          if (vendorError) throw vendorError;
          createdVendor = vendor;

          // Link personnel to vendor if both were created
          if (createdPersonnel && createdVendor && !applicant.vendor_id && !createdPersonnel._linkedExisting) {
            await supabase
              .from("personnel")
              .update({ vendor_id: createdVendor.id } as any)
              .eq("id", createdPersonnel.id);
          }
        }
      }

      if (recordType === "customer") {
        // Check if customer already exists
        const { data: existingCustomer } = await supabase
          .from("customers")
          .select("id")
          .eq("email", applicant.email)
          .maybeSingle();

        if (!existingCustomer) {
          const { data: customer, error: customerError } = await supabase
            .from("customers")
            .insert({
              name: `${applicant.first_name} ${applicant.last_name}`,
              email: applicant.email,
              phone: applicant.phone || null,
              company: null,
              address: applicant.address || null,
            })
            .select()
            .single();

          if (customerError) throw customerError;
          createdCustomer = customer;
        } else {
          createdCustomer = existingCustomer;
        }
      }

      // For personnel-only type, always create a linked vendor for QuickBooks sync
      if (recordType === 'personnel' && createdPersonnel && !createdPersonnel._linkedExisting && !createdVendor && !applicant.vendor_id) {
        console.log('[Approve] Personnel-only type, creating linked vendor for QB sync');
        const { data: existingVendorByEmail } = await supabase
          .from("vendors")
          .select()
          .eq("email", applicant.email)
          .maybeSingle();

        if (!existingVendorByEmail) {
          const { data: personnelVendor, error: pvError } = await supabase
            .from("vendors")
            .insert({
              name: `${applicant.first_name} ${applicant.last_name}`,
              email: applicant.email,
              phone: applicant.phone || null,
              vendor_type: 'personnel',
              status: 'active',
            })
            .select()
            .single();

          if (!pvError && personnelVendor) {
            // Link personnel to this vendor
            await supabase
              .from("personnel")
              .update({ vendor_id: personnelVendor.id } as any)
              .eq("id", createdPersonnel.id);
            
            createdVendor = personnelVendor;
            console.log('[Approve] Created linked vendor for personnel:', personnelVendor.id);
          }
        } else {
          // Link to existing vendor
          await supabase
            .from("personnel")
            .update({ vendor_id: existingVendorByEmail.id } as any)
            .eq("id", createdPersonnel.id);
          
          createdVendor = existingVendorByEmail;
          console.log('[Approve] Linked personnel to existing vendor:', existingVendorByEmail.id);
        }
      }

      // QuickBooks sync - sync as vendor for personnel/vendor types, customer for customer type
      try {
        const { data: qbConfig } = await supabase
          .from('quickbooks_config')
          .select('is_connected')
          .eq('is_connected', true)
          .maybeSingle();

        if (qbConfig?.is_connected) {
          if (recordType === 'customer' && createdCustomer) {
            // Sync as QuickBooks Customer
            console.log('[Approve] Syncing customer to QuickBooks:', createdCustomer.id);
            await supabase.functions.invoke('quickbooks-sync-customers', {
              body: { action: 'sync-single', customerId: createdCustomer.id }
            });
          } else if (createdVendor) {
            // Personnel, Vendor, or Personnel+Vendor → all have createdVendor set now
            console.log('[Approve] Syncing vendor to QuickBooks:', createdVendor.id);
            await supabase.functions.invoke('quickbooks-sync-vendors', {
              body: { action: 'sync-single', vendorId: createdVendor.id }
            });
          }
        }
      } catch (qbError) {
        console.error('[Approve] QuickBooks sync error (non-fatal):', qbError);
        // Don't throw - approval succeeded, QB sync is secondary
      }

      return { personnel: createdPersonnel, vendor: createdVendor, customer: createdCustomer, recordType };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
};

// Keep the original hook for backwards compatibility
export const useApproveApplication = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId, notes }: { applicationId: string; notes?: string }) => {
      // Get the application with applicant data
      const { data: application, error: fetchError } = await supabase
        .from("applications")
        .select(`
          *,
          applicants (*)
        `)
        .eq("id", applicationId)
        .single();

      if (fetchError) throw fetchError;

      // Prevent double-approval
      if (application.status === 'approved') {
        throw new Error('Application is already approved');
      }

      const applicant = application.applicants as Applicant;

      const hireDecision = await resolveHireDecision(applicant);

      // Update application status
      const { error: appUpdateError } = await supabase
        .from("applications")
        .update({ status: 'approved', notes })
        .eq("id", applicationId);

      if (appUpdateError) throw appUpdateError;

      // Update applicant status
      const { error: applicantUpdateError } = await supabase
        .from("applicants")
        .update({ status: 'approved' })
        .eq("id", application.applicant_id);

      if (applicantUpdateError) throw applicantUpdateError;

      const hired = await hirePersonnel(applicant, hireDecision);
      if (hired.linked) return hired.personnel;
      const personnel = hired.personnel;

      // Send onboarding email
      try {
        const { error: emailError } = await supabase.functions.invoke(
          "send-personnel-onboarding-email",
          {
            body: {
              personnelId: personnel.id,
              email: applicant.email,
              firstName: applicant.first_name,
              lastName: applicant.last_name,
            },
          }
        );

        if (emailError) {
          console.error("[Approve] Failed to send onboarding email:", emailError);
          // Don't throw - approval succeeded, email is secondary
        }
      } catch (emailErr) {
        console.error("[Approve] Error sending onboarding email:", emailErr);
        // Don't throw - approval succeeded, email is secondary
      }

      return personnel;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
    },
  });
};

export const useRejectApplication = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId, notes }: { applicationId: string; notes?: string }) => {
      // Update application status
      const { data: application, error: appError } = await supabase
        .from("applications")
        .update({ status: 'rejected', notes })
        .eq("id", applicationId)
        .select("applicant_id")
        .single();

      if (appError) throw appError;

      // Check if applicant has any other non-rejected applications
      const { data: otherApps, error: checkError } = await supabase
        .from("applications")
        .select("id")
        .eq("applicant_id", application.applicant_id)
        .neq("status", "rejected");

      if (checkError) throw checkError;

      // Only mark applicant as rejected if no other active applications
      if (!otherApps || otherApps.length === 0) {
        const { error: applicantError } = await supabase
          .from("applicants")
          .update({ status: 'rejected' })
          .eq("id", application.applicant_id);

        if (applicantError) throw applicantError;
      }

      return application;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
    },
  });
};

export const useUpdateApplicationNotes = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId, notes }: { applicationId: string; notes: string }) => {
      const { data, error } = await supabase
        .from("applications")
        .update({ notes })
        .eq("id", applicationId)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
};

// ============ UPDATE APPLICANT ============

export const useUpdateApplicant = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      first_name,
      last_name,
      email,
      phone,
      home_zip,
      photo_url,
    }: {
      id: string;
      first_name?: string;
      last_name?: string;
      email?: string;
      phone?: string;
      home_zip?: string;
      photo_url?: string;
    }) => {
      const updates: Record<string, unknown> = {};
      if (first_name !== undefined) updates.first_name = first_name;
      if (last_name !== undefined) updates.last_name = last_name;
      if (email !== undefined) updates.email = email;
      if (phone !== undefined) updates.phone = phone || null;
      if (home_zip !== undefined) updates.home_zip = home_zip || null;
      if (photo_url !== undefined) updates.photo_url = photo_url;

      const { data, error } = await supabase
        .from("applicants")
        .update(updates as never)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
    },
  });
};

// ============ UPDATE APPLICATION ============

export const useUpdateApplication = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      notes,
      answers,
      status,
      missing_fields,
    }: {
      id: string;
      notes?: string;
      answers?: Record<string, unknown>;
      status?: string;
      missing_fields?: string[] | null;
    }) => {
      const updates: Record<string, unknown> = {};
      if (notes !== undefined) updates.notes = notes;
      if (answers !== undefined) updates.answers = answers;
      if (status !== undefined) updates.status = status;
      if (missing_fields !== undefined) updates.missing_fields = missing_fields;

      const { data, error } = await supabase
        .from("applications")
        .update(updates as never)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
};

// ============ REMOVE FROM POSTING (only rejects this specific application) ============

export const useRemoveFromPosting = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId }: { applicationId: string }) => {
      // Only update the specific application to rejected - keeps applicant and other applications intact
      const { data, error } = await supabase
        .from("applications")
        .update({ status: 'rejected' as const })
        .eq("id", applicationId)
        .select("*, applicants (*)")
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
    },
  });
};

// ============ REVOKE APPROVAL (deletes entire applicant record) ============

export const useRevokeApproval = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId }: { applicationId: string }) => {
      // 1. Get the application with applicant data
      const { data: application, error: fetchError } = await supabase
        .from("applications")
        .select("*, applicants (*)")
        .eq("id", applicationId)
        .single();

      if (fetchError) throw fetchError;
      if (!application) throw new Error("Application not found");

      const applicantId = application.applicant_id;

      // 2. Delete the personnel record linked to this applicant (if exists)
      const linked = await supabase.from('personnel').select('id').eq('applicant_id', applicantId);
      if (linked.error) throw linked.error;
      const histories = await readPersonnelHistories((linked.data ?? []).map(p => p.id));
      for (const person of linked.data ?? []) {
        const history = histories[person.id];
        if (!history || personnelDeleteBlocked(history)) throw new Error(`Delete blocked: ${history ? personnelHistorySummary(history) : 'history unavailable'}. Deactivate instead.`);
      }
      const { error: personnelError } = await supabase
        .from("personnel")
        .delete()
        .eq("applicant_id", applicantId);
      if (personnelError) throw personnelError;

      // 3. Delete the application record
      const { error: appError } = await supabase
        .from("applications")
        .delete()
        .eq("id", applicationId);

      if (appError) throw appError;

      // 4. Delete the applicant record so they can reapply fresh
      const { error: applicantError } = await supabase
        .from("applicants")
        .delete()
        .eq("id", applicantId);

      if (applicantError) throw applicantError;

      return application;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
    },
  });
};

// ============ REVERSE APPROVAL (sets back to submitted, marks records inactive) ============

export const useReverseApprovalWithReason = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ applicationId, reason }: { applicationId: string; reason: string }) => {
      // 1. Get the application with applicant data
      const { data: application, error: fetchError } = await supabase
        .from("applications")
        .select("*, applicants (*)")
        .eq("id", applicationId)
        .single();

      if (fetchError) throw fetchError;
      if (!application) throw new Error("Application not found");

      const applicant = application.applicants;
      if (!applicant) throw new Error("Applicant not found");

      // 2. Update application status back to submitted with reversal note
      const existingNotes = application.notes || "";
      const reversalNote = `[REVERSED ${new Date().toISOString()}] Reason: ${reason}`;
      const newNotes = existingNotes ? `${existingNotes}\n\n${reversalNote}` : reversalNote;

      const { error: appUpdateError } = await supabase
        .from("applications")
        .update({ 
          status: 'submitted',
          notes: newNotes
        })
        .eq("id", applicationId);

      if (appUpdateError) throw appUpdateError;

      // 3. Update applicant status back to new (so they can be re-reviewed)
      await supabase
        .from("applicants")
        .update({ status: 'new' })
        .eq("id", applicant.id);

      // 4. Mark linked personnel as inactive (if exists)
      const { data: personnel } = await supabase
        .from("personnel")
        .select("id")
        .eq("applicant_id", applicant.id)
        .maybeSingle();

      if (personnel) {
        await supabase
          .from("personnel")
          .update({ status: 'inactive' })
          .eq("id", personnel.id);
      }

      // 5. Mark linked vendor as inactive (by email match)
      const { data: vendor } = await supabase
        .from("vendors")
        .select("id")
        .eq("email", applicant.email)
        .maybeSingle();

      if (vendor) {
        await supabase
          .from("vendors")
          .update({ status: 'inactive' })
          .eq("id", vendor.id);
      }

      // 6. Add note to customer record (if exists) - customers don't have status field
      const { data: customer } = await supabase
        .from("customers")
        .select("id, notes")
        .eq("email", applicant.email)
        .maybeSingle();

      if (customer) {
        const customerNotes = customer.notes || "";
        const customerReversalNote = `[APPROVAL REVERSED ${new Date().toISOString()}] ${reason}`;
        await supabase
          .from("customers")
          .update({ notes: customerNotes ? `${customerNotes}\n\n${customerReversalNote}` : customerReversalNote })
          .eq("id", customer.id);
      }

      return { application, reason };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: ["applicants"] });
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["vendors"] });
      queryClient.invalidateQueries({ queryKey: ["customers"] });
    },
  });
};

// Get application linked to a personnel record
export const useApplicationByPersonnelId = (personnelId: string | undefined) => {
  return useQuery({
    queryKey: ["application-by-personnel", personnelId],
    queryFn: async () => {
      if (!personnelId) return null;
      
      // Get personnel's applicant_id
      const { data: personnel } = await supabase
        .from("personnel")
        .select("applicant_id")
        .eq("id", personnelId)
        .single();
      
      if (!personnel?.applicant_id) return null;
      
      // Get the application for this applicant
      const { data: application } = await supabase
        .from("applications")
        .select("id, status, applicants(*)")
        .eq("applicant_id", personnel.applicant_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      return application;
    },
    enabled: !!personnelId,
  });
};


// ============ HIRE MATCHING ============
type HireDecisionResolved = { action: "link"; personnelId: string } | { action: "create"; reason?: string };

/** Same normalized phone/email on existing personnel → manager chooses Link (default) or Create new anyway. */
async function resolveHireDecision(applicant: Applicant): Promise<HireDecisionResolved> {
  const matches = hireMatchesFrom(await findContactMatches({ first_name: applicant.first_name, last_name: applicant.last_name, email: applicant.email, phone: applicant.phone }));
  if (!matches.length) return { action: "create" };
  const decision = await askHireMatch(`${applicant.first_name} ${applicant.last_name}`.trim(), matches);
  if (!decision) throw new HireCancelledError();
  return decision;
}

/** Link sets only an empty applicant_id; nothing else on the existing worker changes. */
async function hirePersonnel(applicant: Applicant, decision: HireDecisionResolved): Promise<{ personnel: any; linked: boolean }> {
  if (decision.action === "link") {
    const { error } = await supabase.from("personnel").update({ applicant_id: applicant.id } as any).eq("id", decision.personnelId).is("applicant_id", null);
    if (error) throw error;
    return { personnel: { id: decision.personnelId, _linkedExisting: true }, linked: true };
  }
  const payload = {
    first_name: applicant.first_name,
    last_name: applicant.last_name,
    email: applicant.email,
    phone: applicant.phone,
    applicant_id: applicant.id,
    vendor_id: applicant.vendor_id || null,
    status: 'active' as const,
  };
  const { data: personnel, error } = await supabase.from("personnel").insert(payload as any).select(PERSONNEL_SAFE_COLUMNS).single();
  const dup = parseDuplicateError(error);
  if (dup && decision.reason) {
    // Explicit "Create new anyway": admin-only override with an audited reason.
    try {
      const id = await createPersonnelOverride(payload, decision.reason);
      const { data, error: readErr } = await supabase.from("personnel").select(PERSONNEL_SAFE_COLUMNS).eq("id", id).single();
      if (readErr) throw readErr;
      await logCreateAnyway("hire", payload, [dup], decision.reason, id);
      return { personnel: data, linked: false };
    } catch (e: any) {
      if (e?.code === "42501" || /not authorized|admin/i.test(String(e?.message ?? ""))) throw new Error("Only an admin can create a duplicate worker. Choose Link to this worker instead.");
      throw e;
    }
  }
  if (dup) {
    // Race with a match created after the check: attach instead of failing with a raw error.
    await supabase.from("personnel").update({ applicant_id: applicant.id } as any).eq("id", dup.entity_id).is("applicant_id", null);
    toast.info(`Linked to existing ${dup.ref_number ?? ""} ${dup.full_name}`.trim());
    return { personnel: { id: dup.entity_id, _linkedExisting: true }, linked: true };
  }
  if (error) throw error;
  if (decision.reason) await logCreateAnyway("hire", payload, [], decision.reason, personnel.id);
  return { personnel, linked: false };
}
