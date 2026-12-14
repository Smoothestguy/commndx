import { PERSONNEL_SAFE_COLUMNS } from "@/lib/personnelColumns";
import { personnelSearchGroups } from "@/lib/personnelSearch";
import { createPersonnelOverride, parseDuplicateError } from "@/lib/contactMatches";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Database, Json } from "@/integrations/supabase/types";
import { useAuditLog, computeChanges } from "@/hooks/useAuditLog";
import { readPersonnelHistories } from '@/lib/personnelHistoryReader';
import { personnelDeleteBlocked, personnelHistorySummary } from '@/lib/personnelHistory';

type Personnel = Database["public"]["Tables"]["personnel"]["Row"];
type PersonnelInsert = Database["public"]["Tables"]["personnel"]["Insert"];
type PersonnelUpdate = Database["public"]["Tables"]["personnel"]["Update"];

/** List columns: every personnel column except the three base64 onboarding signature images (~10 MB across rows) and SSN/ITIN/bank numbers (plain or encrypted), which are read only through the logged server functions in sensitivePersonnelData. */
export const PERSONNEL_LIST_COLUMNS = "id,personnel_number,first_name,last_name,email,phone,address,city,state,zip,date_of_birth,photo_url,hourly_rate,rating,status,ssn_last_four,work_authorization_status,work_authorization_type,work_auth_expiry,id_document_url,i9_completed_at,everify_status,everify_case_number,everify_verified_at,everify_expiry,notes,created_at,updated_at,citizenship_status,immigration_status,user_id,vendor_id,applicant_id,pay_rate,bill_rate,linked_vendor_id,onboarding_status,onboarding_completed_at,home_lat,home_lng,geocoded_at,geocode_source,is_geocodable,merged_into_id,merged_at,merged_by,merge_reason,bank_name,bank_account_type,direct_deposit_signed_at,tax_classification,tax_ein,tax_business_name,w9_signed_at,w9_certification,ica_signed_at,portal_required,deleted_at,deleted_by,bank_account_last4,banking_info_updated_at,banking_info_updated_by,non_billable,employer_customer_id,on_bench,bench_rank,bench_note,gender,sms_consent_at,sms_consent_version,photo_consent_at,photo_consent_version,background_consent_at,background_consent_version,email_verified_at,email_verified_source,phone_verified_at,phone_verified_source,email_bounced_at,phone_confirmed_at,referral_code,sms_consent_requested_at,sms_opted_out";

export const usePersonnel = (filters?: {
  status?: string;
  search?: string;
  everifyStatus?: string;
  vendorId?: string;
}) => {
  return useQuery({
    queryKey: ["personnel", filters],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase
        .from("personnel")
        .select(PERSONNEL_LIST_COLUMNS)
        .order("created_at", { ascending: false });

      if (filters?.status && filters.status !== "all") {
        query = query.eq("status", filters.status as any);
      }

      for (const group of personnelSearchGroups(filters?.search)) query = query.or(group);

      if (filters?.everifyStatus && filters.everifyStatus !== "all") {
        query = query.eq("everify_status", filters.everifyStatus as any);
      }

      if (filters?.vendorId && filters.vendorId !== "all") {
        query = query.eq("vendor_id", filters.vendorId);
      }

      const { data, error } = await query;

      if (error) throw error;
      return data as Personnel[];
    },
  });
};

export const usePersonnelByVendor = (vendorId: string | undefined) => {
  return useQuery({
    queryKey: ["personnel-by-vendor", vendorId],
    queryFn: async () => {
      if (!vendorId) return [];

      const { data, error } = await supabase
        .from("personnel")
        .select(PERSONNEL_LIST_COLUMNS)
        .eq("vendor_id", vendorId)
        .order("first_name", { ascending: true });

      if (error) throw error;
      return data as Personnel[];
    },
    enabled: !!vendorId,
  });
};

export const useAssignPersonnelToVendor = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      personnelId,
      vendorId,
    }: {
      personnelId: string;
      vendorId: string | null;
    }) => {
      const { data, error } = await supabase
        .from("personnel")
        .update({ vendor_id: vendorId })
        .eq("id", personnelId)
        .select(PERSONNEL_SAFE_COLUMNS)
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-vendor"] });
      queryClient.invalidateQueries({ queryKey: ["project-agencies"] });
      queryClient.invalidateQueries({ queryKey: ["personnel", variables.personnelId] });
      toast.success(
        variables.vendorId
          ? "Personnel assigned to vendor"
          : "Personnel removed from vendor"
      );
    },
    onError: (error: Error) => {
      toast.error(`Failed to update personnel: ${error.message}`);
    },
  });
};

export const usePersonnelWithRelations = (filters?: {
  status?: string;
  search?: string;
}, enabled = true) => {
  return useQuery({
    queryKey: ["personnel-with-relations", filters],
    enabled,
    queryFn: async () => {
      let query = supabase
        .from("personnel")
        .select(`
          ${PERSONNEL_LIST_COLUMNS},
          certifications:personnel_certifications(*),
          languages:personnel_languages(*),
          capabilities:personnel_capabilities(*)
        `)
        .order("created_at", { ascending: false });

      if (filters?.status && filters.status !== "all") {
        query = query.eq("status", filters.status as any);
      }

      for (const group of personnelSearchGroups(filters?.search)) query = query.or(group);

      const { data, error } = await query;

      if (error) throw error;
      return data;
    },
  });
};

export const usePersonnelById = (id: string | undefined) => {
  return useQuery({
    queryKey: ["personnel", id],
    queryFn: async () => {
      if (!id) return null;

      const { data, error } = await supabase
        .from("personnel")
        .select(`${PERSONNEL_SAFE_COLUMNS},
          certifications:personnel_certifications(*),
          languages:personnel_languages(*),
          capabilities:personnel_capabilities(*),
          emergency_contacts(*)
        `
        )
        .eq("id", id)
        .single();

      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });
};

export const useAddPersonnel = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async (input: PersonnelInsert & { overrideReason?: string }) => {
      const { overrideReason, ...personnel } = input;
      let data: any; let error: any;
      if (overrideReason) {
        const id = await createPersonnelOverride(personnel as Record<string, unknown>, overrideReason);
        ({ data, error } = await supabase.from("personnel").select(PERSONNEL_SAFE_COLUMNS).eq("id", id).single());
      } else {
        ({ data, error } = await supabase.from("personnel").insert(personnel).select(PERSONNEL_SAFE_COLUMNS).single());
      }

      if (error) throw error;

      // Log audit action
      await logAction({
        actionType: "create",
        resourceType: "personnel",
        resourceId: data.id,
        resourceNumber: data.personnel_number || `${data.first_name} ${data.last_name}`,
        changesAfter: data as unknown as Json,
        metadata: { 
          first_name: personnel.first_name,
          last_name: personnel.last_name,
          email: personnel.email 
        } as Json,
      });

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      toast.success("Personnel added successfully");
    },
    onError: (error: Error) => {
      // Duplicate guard errors are shown by the caller's match dialog.
      if (parseDuplicateError(error)) return;
      toast.error(`Failed to add personnel: ${error.message}`);
    },
  });
};

export const useBulkAddPersonnel = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (personnelList: PersonnelInsert[]) => {
      const { data, error } = await supabase
        .from("personnel")
        .insert(personnelList)
        .select(PERSONNEL_SAFE_COLUMNS);

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-stats"] });
      toast.success(`Successfully imported ${data.length} personnel record(s)`);
    },
    onError: (error: Error) => {
      toast.error(`Failed to import personnel: ${error.message}`);
    },
  });
};

export const useUpdatePersonnel = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async ({
      id,
      updates,
    }: {
      id: string;
      updates: PersonnelUpdate;
    }) => {
      // Fetch original for audit
      const { data: originalData } = await supabase
        .from("personnel")
        .select(PERSONNEL_SAFE_COLUMNS)
        .eq("id", id)
        .single();

      const { data, error } = await supabase
        .from("personnel")
        .update(updates)
        .eq("id", id)
        .select(PERSONNEL_SAFE_COLUMNS)
        .single();

      if (error) throw error;

      // Log audit action
      const { changesBefore, changesAfter } = computeChanges(
        originalData as Record<string, unknown>,
        data as Record<string, unknown>
      );
      await logAction({
        actionType: "update",
        resourceType: "personnel",
        resourceId: id,
        resourceNumber: data.personnel_number || `${data.first_name} ${data.last_name}`,
        changesBefore,
        changesAfter,
      });

      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel", variables.id] });
      queryClient.invalidateQueries({ queryKey: ["personnel-project-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-project"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-vendor"] });
      queryClient.invalidateQueries({ queryKey: ["project-agencies"] });
      for (const key of ['project-time-entry-costs', 'project-roster', 'staffing-phones', 'locations-grid-phones', 'personnel-lite-active']) queryClient.invalidateQueries({ queryKey: [key] });
      // Force refetch time entries so rate changes reflect immediately
      queryClient.invalidateQueries({ 
        queryKey: ["all-time-entries"],
        refetchType: 'all'
      });
      queryClient.invalidateQueries({ 
        queryKey: ["time-entries"],
        refetchType: 'all'
      });
      queryClient.invalidateQueries({ 
        queryKey: ["admin-time-entries"],
        refetchType: 'all'
      });
      toast.success("Personnel updated successfully");
    },
    onError: (error: Error) => {
      toast.error(`Failed to update personnel: ${error.message}`);
    },
  });
};

export const useUpdatePersonnelRating = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async ({
      id,
      rating,
    }: {
      id: string;
      rating: number;
    }) => {
      // Fetch original for audit
      const { data: originalData } = await supabase
        .from("personnel")
        .select(PERSONNEL_SAFE_COLUMNS)
        .eq("id", id)
        .single();

      const { data, error } = await supabase
        .from("personnel")
        .update({ rating })
        .eq("id", id)
        .select(PERSONNEL_SAFE_COLUMNS)
        .single();

      if (error) throw error;

      // Log audit action
      await logAction({
        actionType: "update",
        resourceType: "personnel",
        resourceId: id,
        resourceNumber: data.personnel_number || `${data.first_name} ${data.last_name}`,
        changesBefore: { rating: originalData?.rating } as Json,
        changesAfter: { rating } as Json,
        metadata: { field_updated: "rating" } as Json,
      });

      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel", variables.id] });
      toast.success("Rating updated");
    },
    onError: (error: Error) => {
      toast.error(`Failed to update rating: ${error.message}`);
    },
  });
};

export const useDeletePersonnel = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async (id: string) => {
      // Fetch original for audit
      const { data: originalData } = await supabase
        .from("personnel")
        .select(PERSONNEL_SAFE_COLUMNS)
        .eq("id", id)
        .single();

      const { error } = await supabase
        .from("personnel")
        .update({ status: "inactive" })
        .eq("id", id);

      if (error) throw error;

      // Log audit action
      await logAction({
        actionType: "delete",
        resourceType: "personnel",
        resourceId: id,
        resourceNumber: originalData?.personnel_number || `${originalData?.first_name} ${originalData?.last_name}`,
        changesBefore: originalData as unknown as Json,
        metadata: { action: "deactivated" } as Json,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-project-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-project"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-vendor"] });
      queryClient.invalidateQueries({ queryKey: ["project-agencies"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-stats"] });
      toast.success("Personnel deactivated successfully");
    },
    onError: (error: Error) => {
      toast.error(`Failed to deactivate personnel: ${error.message}`);
    },
  });
};

export const useToggleDoNotHire = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async ({
      id,
      currentStatus,
    }: {
      id: string;
      currentStatus: string;
    }) => {
      const newStatus =
        currentStatus === "do_not_hire" ? "inactive" : "do_not_hire";

      const { error } = await supabase
        .from("personnel")
        .update({ status: newStatus })
        .eq("id", id);

      if (error) throw error;
      return newStatus;
    },
    onSuccess: (newStatus, variables) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel", variables.id] });
      queryClient.invalidateQueries({ queryKey: ["personnel-project-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-project"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-vendor"] });
      queryClient.invalidateQueries({ queryKey: ["project-agencies"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-stats"] });
      toast.success(
        newStatus === "do_not_hire"
          ? "Marked as Do Not Hire"
          : "Removed Do Not Hire flag"
      );
    },
    onError: (error: Error) => {
      toast.error(`Failed to update status: ${error.message}`);
    },
  });
};

export const usePersonnelStats = () => {
  return useQuery({
    queryKey: ["personnel-stats"],
    retry: 1,
    queryFn: async () => {
      const signal = AbortSignal.timeout(15000);
      const results = await Promise.all([
        supabase.from('personnel').select('id', { count: 'exact', head: true }).abortSignal(signal),
        supabase.from('personnel').select('id', { count: 'exact', head: true }).eq('status','active').abortSignal(signal),
        supabase.from('personnel').select('id', { count: 'exact', head: true }).eq('status','inactive').abortSignal(signal),
        supabase.from('personnel').select('id', { count: 'exact', head: true }).eq('status','do_not_hire').abortSignal(signal),
        supabase.from('personnel_certifications').select('id', { count: 'exact', head: true }).gte('expiry_date',new Date().toISOString().slice(0,10)).lte('expiry_date',new Date(Date.now()+30*86400000).toISOString().slice(0,10)).abortSignal(signal),
      ]);
      for (const result of results) if (result.error) throw result.error;

      return {
        total: results[0].count ?? 0,
        active: results[1].count ?? 0,
        inactive: results[2].count ?? 0,
        doNotHire: results[3].count ?? 0,
        expiringCerts: results[4].count ?? 0,
      };
    },
  });
};

export const useResendOnboardingEmail = () => {
  return useMutation({
    mutationFn: async ({
      personnelId,
      email,
      firstName,
      lastName,
    }: {
      personnelId: string;
      email: string;
      firstName: string;
      lastName: string;
    }) => {
      const { data, error } = await supabase.functions.invoke(
        "send-personnel-onboarding-email",
        {
          body: { personnelId, email, firstName, lastName },
        }
      );

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("Onboarding email sent successfully!");
    },
    onError: (error: Error) => {
      toast.error(`Failed to send email: ${error.message}`);
    },
  });
};

export const useReactivatePersonnel = () => {
  const queryClient = useQueryClient();
  const { logAction } = useAuditLog();

  return useMutation({
    mutationFn: async (id: string) => {
      const { data: originalData } = await supabase
        .from("personnel")
        .select(PERSONNEL_SAFE_COLUMNS)
        .eq("id", id)
        .single();

      const { data, error } = await supabase
        .from("personnel")
        .update({ status: "active" })
        .eq("id", id)
        .select(PERSONNEL_SAFE_COLUMNS)
        .single();

      if (error) throw error;

      await logAction({
        actionType: "update",
        resourceType: "personnel",
        resourceId: id,
        resourceNumber: data.personnel_number || `${data.first_name} ${data.last_name}`,
        changesBefore: { status: originalData?.status } as Json,
        changesAfter: { status: "active" } as Json,
        metadata: { action: "reactivated" } as Json,
      });

      return data;
    },
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel", id] });
      queryClient.invalidateQueries({ queryKey: ["personnel-stats"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-project-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-project"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-by-vendor"] });
      queryClient.invalidateQueries({ queryKey: ["project-agencies"] });
      toast.success("Personnel reactivated successfully");
    },
    onError: (error: Error) => {
      toast.error(`Failed to reactivate personnel: ${error.message}`);
    },
  });
};

export const useHardDeletePersonnel = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      console.log("[Personnel] Starting comprehensive hard delete for:", id);
      const histories = await readPersonnelHistories([id]);
      const history = histories[id];
      if (!history || personnelDeleteBlocked(history)) {
        throw new Error(`Delete blocked: ${history ? personnelHistorySummary(history) : 'history could not be checked'}. Deactivate instead.`);
      }
      
      // ============================================
      // 1. DELETE records that should be fully removed
      // ============================================
      
      // Delete emergency contacts
      await supabase.from("emergency_contacts").delete().eq("personnel_id", id);

      // Delete certifications
      await supabase.from("personnel_certifications").delete().eq("personnel_id", id);

      // Delete languages
      await supabase.from("personnel_languages").delete().eq("personnel_id", id);

      // Delete capabilities
      await supabase.from("personnel_capabilities").delete().eq("personnel_id", id);

      // Delete onboarding tokens
      await supabase.from("personnel_onboarding_tokens").delete().eq("personnel_id", id);

      // Delete project assignments
      await supabase.from("personnel_project_assignments").delete().eq("personnel_id", id);

      // Delete schedules
      await supabase.from("personnel_schedules").delete().eq("personnel_id", id);

      // Delete personnel invitations
      await supabase.from("personnel_invitations").delete().eq("personnel_id", id);

      // Delete general invitations linked to this personnel
      await supabase.from("invitations").delete().eq("personnel_id", id);

      // Delete notifications
      await supabase.from("personnel_notifications").delete().eq("personnel_id", id);

      // Delete notification preferences
      await supabase.from("personnel_notification_preferences").delete().eq("personnel_id", id);

      // Delete documents (note: storage files should be cleaned separately if needed)
      await supabase.from("personnel_documents").delete().eq("personnel_id", id);

      // Delete W9 forms
      await supabase.from("personnel_w9_forms").delete().eq("personnel_id", id);

      // Delete clock alerts
      await supabase.from("clock_alerts").delete().eq("personnel_id", id);

      // ============================================
      // 2. UNLINK records that should preserve history
      // ============================================

      // Unlink from registrations (don't delete registration, just unlink)
      await supabase
        .from("personnel_registrations")
        .update({ personnel_id: null })
        .eq("personnel_id", id);

      // Unlink time entries (preserve historical time tracking data)
      await supabase
        .from("time_entries")
        .update({ personnel_id: null })
        .eq("personnel_id", id);

      // Unlink personnel payments (preserve financial records)
      await supabase
        .from("personnel_payments")
        .update({ personnel_id: null })
        .eq("personnel_id", id);

      // Unlink project labor expenses (preserve financial records)
      await supabase
        .from("project_labor_expenses")
        .update({ personnel_id: null })
        .eq("personnel_id", id);

      // Unlink reimbursements (preserve financial records)
      await supabase
        .from("reimbursements")
        .update({ personnel_id: null })
        .eq("personnel_id", id);

      // Unlink roof inspections (preserve inspection history)
      await supabase
        .from("roof_inspections")
        .update({ inspector_id: null })
        .eq("inspector_id", id);

      // ============================================
      // 3. Finally delete the personnel record
      // ============================================
      const { error } = await supabase.from("personnel").delete().eq("id", id);

      if (error) throw error;
      
      console.log("[Personnel] Hard delete completed successfully");
    },
    onSuccess: () => {
      // Invalidate all affected queries
      queryClient.invalidateQueries({ queryKey: ["personnel"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-stats"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-registrations"] });
      queryClient.invalidateQueries({ queryKey: ["project-assignments"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-schedules"] });
      queryClient.invalidateQueries({ queryKey: ["time-entries"] });
      queryClient.invalidateQueries({ queryKey: ["personnel-payments"] });
      queryClient.invalidateQueries({ queryKey: ["project-labor-expenses"] });
      queryClient.invalidateQueries({ queryKey: ["reimbursements"] });
      toast.success("Personnel permanently deleted");
    },
    onError: (error: Error) => {
      console.error("[Personnel] Hard delete failed:", error);
      toast.error(`Failed to permanently delete: ${error.message}`);
    },
  });
};
