export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      _backup_conversation_messages_20260715: {
        Row: {
          content: string | null
          conversation_id: string | null
          created_at: string | null
          delivered_at: string | null
          error_code: string | null
          error_message: string | null
          failed_at: string | null
          id: string | null
          message_type: string | null
          metadata: Json | null
          read_at: string | null
          retry_count: number | null
          sender_id: string | null
          sender_type: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          conversation_id?: string | null
          created_at?: string | null
          delivered_at?: string | null
          error_code?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string | null
          message_type?: string | null
          metadata?: Json | null
          read_at?: string | null
          retry_count?: number | null
          sender_id?: string | null
          sender_type?: string | null
          status?: string | null
        }
        Update: {
          content?: string | null
          conversation_id?: string | null
          created_at?: string | null
          delivered_at?: string | null
          error_code?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string | null
          message_type?: string | null
          metadata?: Json | null
          read_at?: string | null
          retry_count?: number | null
          sender_id?: string | null
          sender_type?: string | null
          status?: string | null
        }
        Relationships: []
      }
      _backup_conversation_participants_20260715: {
        Row: {
          conversation_id: string | null
          created_at: string | null
          id: string | null
          last_read_at: string | null
          participant_id: string | null
          participant_type: string | null
          unread_count: number | null
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string | null
          id?: string | null
          last_read_at?: string | null
          participant_id?: string | null
          participant_type?: string | null
          unread_count?: number | null
        }
        Update: {
          conversation_id?: string | null
          created_at?: string | null
          id?: string | null
          last_read_at?: string | null
          participant_id?: string | null
          participant_type?: string | null
          unread_count?: number | null
        }
        Relationships: []
      }
      _backup_conversations_20260715: {
        Row: {
          created_at: string | null
          id: string | null
          last_message_at: string | null
          last_message_preview: string | null
          participant_1_id: string | null
          participant_1_type: string | null
          participant_2_id: string | null
          participant_2_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string | null
          last_message_at?: string | null
          last_message_preview?: string | null
          participant_1_id?: string | null
          participant_1_type?: string | null
          participant_2_id?: string | null
          participant_2_type?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          last_message_at?: string | null
          last_message_preview?: string | null
          participant_1_id?: string | null
          participant_1_type?: string | null
          participant_2_id?: string | null
          participant_2_type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      activities: {
        Row: {
          activity_date: string
          activity_type: Database["public"]["Enums"]["activity_type"]
          created_at: string
          created_by: string
          customer_id: string
          description: string | null
          follow_up_date: string | null
          id: string
          priority: Database["public"]["Enums"]["activity_priority"] | null
          project_id: string | null
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activity_date?: string
          activity_type?: Database["public"]["Enums"]["activity_type"]
          created_at?: string
          created_by: string
          customer_id: string
          description?: string | null
          follow_up_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["activity_priority"] | null
          project_id?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          activity_date?: string
          activity_type?: Database["public"]["Enums"]["activity_type"]
          created_at?: string
          created_by?: string
          customer_id?: string
          description?: string | null
          follow_up_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["activity_priority"] | null
          project_id?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_notifications: {
        Row: {
          count: number | null
          created_at: string | null
          escalated_at: string | null
          escalation_count: number | null
          group_key: string | null
          id: string
          is_read: boolean
          link_url: string | null
          message: string
          metadata: Json | null
          notification_type: string
          priority: string | null
          related_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number | null
          created_at?: string | null
          escalated_at?: string | null
          escalation_count?: number | null
          group_key?: string | null
          id?: string
          is_read?: boolean
          link_url?: string | null
          message: string
          metadata?: Json | null
          notification_type?: string
          priority?: string | null
          related_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          count?: number | null
          created_at?: string | null
          escalated_at?: string | null
          escalation_count?: number | null
          group_key?: string | null
          id?: string
          is_read?: boolean
          link_url?: string | null
          message?: string
          metadata?: Json | null
          notification_type?: string
          priority?: string | null
          related_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      agency_account_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          email: string
          full_name: string
          id: string
          portal_user_id: string | null
          requested_at: string
          requested_by: string | null
          role: string
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          email: string
          full_name: string
          id?: string
          portal_user_id?: string | null
          requested_at?: string
          requested_by?: string | null
          role: string
          status?: string
          vendor_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          email?: string
          full_name?: string
          id?: string
          portal_user_id?: string | null
          requested_at?: string
          requested_by?: string | null
          role?: string
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_account_requests_portal_user_id_fkey"
            columns: ["portal_user_id"]
            isOneToOne: false
            referencedRelation: "agency_portal_users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_account_requests_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_invoices: {
        Row: {
          agency_number: string | null
          approval_email_at: string | null
          decided_at: string | null
          decided_by: string | null
          due_date: string | null
          id: string
          invoice_date: string | null
          net_days: number | null
          number: string | null
          shared_note: string | null
          statement: NonNullable<Json>
          status: string
          submitted_at: string
          submitted_by: string | null
          task_order_id: string
          total: number
          vendor_bill_id: string | null
          vendor_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          agency_number?: string | null
          approval_email_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string | null
          net_days?: number | null
          number?: string | null
          shared_note?: string | null
          statement: NonNullable<Json>
          status?: string
          submitted_at?: string
          submitted_by?: string | null
          task_order_id: string
          total: number
          vendor_bill_id?: string | null
          vendor_id: string
          week_start: string
        }
        Update: {
          agency_number?: string | null
          approval_email_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          due_date?: string | null
          id?: string
          invoice_date?: string | null
          net_days?: number | null
          number?: string | null
          shared_note?: string | null
          statement?: NonNullable<Json>
          status?: string
          submitted_at?: string
          submitted_by?: string | null
          task_order_id?: string
          total?: number
          vendor_bill_id?: string | null
          vendor_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_invoices_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_invoices_vendor_bill_id_fkey"
            columns: ["vendor_bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_invoices_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_portal_allowed_calls: {
        Row: {
          fn: string
          min_role: string
        }
        ComputedFields: never
        Insert: {
          fn: string
          min_role: string
        }
        Update: {
          fn?: string
          min_role?: string
        }
        Relationships: []
      }
      agency_portal_tokens: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          label: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          label?: string | null
          vendor_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          label?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_portal_tokens_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_portal_users: {
        Row: {
          activated_at: string | null
          email: string
          email_verified_until: string | null
          full_name: string
          id: string
          invite_email_ok: boolean | null
          invite_expires_at: string | null
          invite_language: string | null
          invite_sent_at: string | null
          invite_text_ok: boolean | null
          invited_at: string
          invited_by: string | null
          last_sign_in_at: string | null
          phone: string | null
          revoked_at: string | null
          revoked_by: string | null
          role: string
          status: string
          suspended_at: string | null
          suspended_by: string | null
          user_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          email: string
          email_verified_until?: string | null
          full_name: string
          id?: string
          invite_email_ok?: boolean | null
          invite_expires_at?: string | null
          invite_language?: string | null
          invite_sent_at?: string | null
          invite_text_ok?: boolean | null
          invited_at?: string
          invited_by?: string | null
          last_sign_in_at?: string | null
          phone?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role: string
          status?: string
          suspended_at?: string | null
          suspended_by?: string | null
          user_id?: string | null
          vendor_id: string
        }
        Update: {
          activated_at?: string | null
          email?: string
          email_verified_until?: string | null
          full_name?: string
          id?: string
          invite_email_ok?: boolean | null
          invite_expires_at?: string | null
          invite_language?: string | null
          invite_sent_at?: string | null
          invite_text_ok?: boolean | null
          invited_at?: string
          invited_by?: string | null
          last_sign_in_at?: string | null
          phone?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          role?: string
          status?: string
          suspended_at?: string | null
          suspended_by?: string | null
          user_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_portal_users_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_proposals: {
        Row: {
          attested: NonNullable<Json>
          decided_at: string | null
          decided_by: string | null
          decision_reason: string | null
          ff_checks: NonNullable<Json>
          id: string
          personnel_id: string
          position_label: string
          proposed_at: string
          proposed_by: string | null
          shared_note: string | null
          status: string
          task_order_id: string
          unassign_note: string | null
          unassign_requested_at: string | null
          unassign_requested_by: string | null
          unassigned_at: string | null
          unassigned_by: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          attested?: NonNullable<Json>
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          ff_checks?: NonNullable<Json>
          id?: string
          personnel_id: string
          position_label: string
          proposed_at?: string
          proposed_by?: string | null
          shared_note?: string | null
          status?: string
          task_order_id: string
          unassign_note?: string | null
          unassign_requested_at?: string | null
          unassign_requested_by?: string | null
          unassigned_at?: string | null
          unassigned_by?: string | null
          vendor_id: string
        }
        Update: {
          attested?: NonNullable<Json>
          decided_at?: string | null
          decided_by?: string | null
          decision_reason?: string | null
          ff_checks?: NonNullable<Json>
          id?: string
          personnel_id?: string
          position_label?: string
          proposed_at?: string
          proposed_by?: string | null
          shared_note?: string | null
          status?: string
          task_order_id?: string
          unassign_note?: string | null
          unassign_requested_at?: string | null
          unassign_requested_by?: string | null
          unassigned_at?: string | null
          unassigned_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_proposals_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_proposals_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_proposals_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_proposals_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_requirements: {
        Row: {
          id: string
          key: string
          label: string
          scope: string
          sort: number
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          label: string
          scope: string
          sort?: number
          task_order_id: string
        }
        Update: {
          id?: string
          key?: string
          label?: string
          scope?: string
          sort?: number
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_requirements_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_settings: {
        Row: {
          contact_name: string | null
          contact_phone: string | null
          display_name: string | null
          logo_path: string | null
          updated_at: string
          updated_by: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          contact_name?: string | null
          contact_phone?: string | null
          display_name?: string | null
          logo_path?: string | null
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
        }
        Update: {
          contact_name?: string | null
          contact_phone?: string | null
          display_name?: string | null
          logo_path?: string | null
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_settings_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_task_order_positions: {
        Row: {
          agency_rate: number
          headcount: number
          id: string
          label: string
          ot_multiplier: number
          rate_bracket_id: string | null
          sort: number
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          agency_rate: number
          headcount: number
          id?: string
          label: string
          ot_multiplier?: number
          rate_bracket_id?: string | null
          sort?: number
          task_order_id: string
        }
        Update: {
          agency_rate?: number
          headcount?: number
          id?: string
          label?: string
          ot_multiplier?: number
          rate_bracket_id?: string | null
          sort?: number
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_task_order_positions_rate_bracket_id_fkey"
            columns: ["rate_bracket_id"]
            isOneToOne: false
            referencedRelation: "project_rate_brackets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_task_order_positions_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_task_order_versions: {
        Row: {
          id: string
          issued_at: string
          issued_by: string | null
          sha256: string
          snapshot: NonNullable<Json>
          task_order_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          sha256: string
          snapshot: NonNullable<Json>
          task_order_id: string
          version: number
        }
        Update: {
          id?: string
          issued_at?: string
          issued_by?: string | null
          sha256?: string
          snapshot?: NonNullable<Json>
          task_order_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "agency_task_order_versions_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_task_orders: {
        Row: {
          accepted_at: string | null
          accepted_version: number | null
          created_at: string
          created_by: string | null
          current_version: number
          end_date: string | null
          frg_issues_gear: boolean
          id: string
          issued_at: string | null
          location_id: string
          lodging: string
          lodging_note: string | null
          lodging_rate: number | null
          mob_demob: string
          mob_demob_amount: number | null
          mob_demob_note: string | null
          net_days: number
          number: string
          ot_after_hours: number
          ot_basis: string
          payment_terms: string | null
          per_diem_rate: number | null
          shifts: NonNullable<Json>
          start_date: string | null
          status: string
          terms_text: string | null
          timesheet_cadence: string
          title: string
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_version?: number | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          end_date?: string | null
          frg_issues_gear?: boolean
          id?: string
          issued_at?: string | null
          location_id: string
          lodging?: string
          lodging_note?: string | null
          lodging_rate?: number | null
          mob_demob?: string
          mob_demob_amount?: number | null
          mob_demob_note?: string | null
          net_days?: number
          number?: string
          ot_after_hours?: number
          ot_basis?: string
          payment_terms?: string | null
          per_diem_rate?: number | null
          shifts?: NonNullable<Json>
          start_date?: string | null
          status?: string
          terms_text?: string | null
          timesheet_cadence?: string
          title: string
          updated_at?: string
          vendor_id: string
        }
        Update: {
          accepted_at?: string | null
          accepted_version?: number | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          end_date?: string | null
          frg_issues_gear?: boolean
          id?: string
          issued_at?: string | null
          location_id?: string
          lodging?: string
          lodging_note?: string | null
          lodging_rate?: number | null
          mob_demob?: string
          mob_demob_amount?: number | null
          mob_demob_note?: string | null
          net_days?: number
          number?: string
          ot_after_hours?: number
          ot_basis?: string
          payment_terms?: string | null
          per_diem_rate?: number | null
          shifts?: NonNullable<Json>
          start_date?: string | null
          status?: string
          terms_text?: string | null
          timesheet_cadence?: string
          title?: string
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_task_orders_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_task_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_team_requests: {
        Row: {
          created_at: string
          first_name: string
          handled_at: string | null
          handled_by: string | null
          handled_note: string | null
          id: string
          last_name: string
          matched_applicant_id: string | null
          matched_personnel_id: string | null
          phone: string
          reason: string | null
          requested_by: string | null
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_name: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          last_name: string
          matched_applicant_id?: string | null
          matched_personnel_id?: string | null
          phone: string
          reason?: string | null
          requested_by?: string | null
          status?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          first_name?: string
          handled_at?: string | null
          handled_by?: string | null
          handled_note?: string | null
          id?: string
          last_name?: string
          matched_applicant_id?: string | null
          matched_personnel_id?: string | null
          phone?: string
          reason?: string | null
          requested_by?: string | null
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_team_requests_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_terms_acceptances: {
        Row: {
          accepted_at: string
          id: string
          ip: string | null
          signature_png: string
          signer_name: string
          signer_title: string
          snapshot_sha256: string
          task_order_id: string
          user_agent: string | null
          user_id: string
          vendor_id: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          id?: string
          ip?: string | null
          signature_png: string
          signer_name: string
          signer_title: string
          snapshot_sha256: string
          task_order_id: string
          user_agent?: string | null
          user_id: string
          vendor_id: string
          version_id: string
        }
        Update: {
          accepted_at?: string
          id?: string
          ip?: string | null
          signature_png?: string
          signer_name?: string
          signer_title?: string
          snapshot_sha256?: string
          task_order_id?: string
          user_agent?: string | null
          user_id?: string
          vendor_id?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_terms_acceptances_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_terms_acceptances_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_terms_acceptances_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: true
            referencedRelation: "agency_task_order_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_week_publications: {
        Row: {
          id: string
          published_at: string
          published_by: string | null
          task_order_id: string
          vendor_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          published_at?: string
          published_by?: string | null
          task_order_id: string
          vendor_id: string
          week_start: string
        }
        Update: {
          id?: string
          published_at?: string
          published_by?: string | null
          task_order_id?: string
          vendor_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_week_publications_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_week_publications_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_week_reviews: {
        Row: {
          decided_at: string
          decided_by: string | null
          hours: number
          id: string
          note: string | null
          personnel_id: string
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          task_order_id: string
          vendor_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by?: string | null
          hours?: number
          id?: string
          note?: string | null
          personnel_id: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status: string
          task_order_id: string
          vendor_id: string
          week_start: string
        }
        Update: {
          decided_at?: string
          decided_by?: string | null
          hours?: number
          id?: string
          note?: string | null
          personnel_id?: string
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          task_order_id?: string
          vendor_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_week_reviews_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_week_reviews_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_week_reviews_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "agency_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_week_reviews_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_worker_contacts: {
        Row: {
          created_at: string
          email: string | null
          entered_by: string | null
          personnel_id: string
          phone: string | null
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          entered_by?: string | null
          personnel_id: string
          phone?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          entered_by?: string | null
          personnel_id?: string
          phone?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_worker_contacts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_worker_contacts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_worker_contacts_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_worker_onboarding: {
        Row: {
          completed_at: string | null
          created_at: string
          email_consent_at: string | null
          email_consent_version: string | null
          employer_ack_at: string | null
          employer_ack_version: string | null
          language: string | null
          location_consent: boolean | null
          location_consent_at: string | null
          location_consent_version: string | null
          personnel_id: string
          site_terms_accepted_at: string | null
          site_terms_version: string | null
          text_consent_at: string | null
          text_consent_version: string | null
          text_scope: string | null
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          email_consent_at?: string | null
          email_consent_version?: string | null
          employer_ack_at?: string | null
          employer_ack_version?: string | null
          language?: string | null
          location_consent?: boolean | null
          location_consent_at?: string | null
          location_consent_version?: string | null
          personnel_id: string
          site_terms_accepted_at?: string | null
          site_terms_version?: string | null
          text_consent_at?: string | null
          text_consent_version?: string | null
          text_scope?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          email_consent_at?: string | null
          email_consent_version?: string | null
          employer_ack_at?: string | null
          employer_ack_version?: string | null
          language?: string | null
          location_consent?: boolean | null
          location_consent_at?: string | null
          location_consent_version?: string | null
          personnel_id?: string
          site_terms_accepted_at?: string | null
          site_terms_version?: string | null
          text_consent_at?: string | null
          text_consent_version?: string | null
          text_scope?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_worker_onboarding_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_worker_onboarding_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_worker_onboarding_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_assistant_settings: {
        Row: {
          applicant_daily_limit: number
          applicant_enabled: boolean
          id: number
          inbox_summary_enabled: boolean
          monthly_cap_credits: number
          staff_daily_limit: number
          staff_enabled: boolean
          updated_at: string
          updated_by: string | null
          watch_enabled: boolean
          worker_daily_limit: number
          worker_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          applicant_daily_limit?: number
          applicant_enabled?: boolean
          id?: number
          inbox_summary_enabled?: boolean
          monthly_cap_credits?: number
          staff_daily_limit?: number
          staff_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          watch_enabled?: boolean
          worker_daily_limit?: number
          worker_enabled?: boolean
        }
        Update: {
          applicant_daily_limit?: number
          applicant_enabled?: boolean
          id?: number
          inbox_summary_enabled?: boolean
          monthly_cap_credits?: number
          staff_daily_limit?: number
          staff_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
          watch_enabled?: boolean
          worker_daily_limit?: number
          worker_enabled?: boolean
        }
        Relationships: []
      }
      ai_chat_messages: {
        Row: {
          chat_id: string
          content: string
          created_at: string
          id: string
          links: NonNullable<Json>
          role: string
        }
        ComputedFields: never
        Insert: {
          chat_id: string
          content: string
          created_at?: string
          id?: string
          links?: NonNullable<Json>
          role: string
        }
        Update: {
          chat_id?: string
          content?: string
          created_at?: string
          id?: string
          links?: NonNullable<Json>
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "ai_chats"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_chats: {
        Row: {
          audience: string
          created_at: string
          id: string
          last_message_at: string
          personnel_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audience: string
          created_at?: string
          id?: string
          last_message_at?: string
          personnel_id?: string | null
          user_id: string
        }
        Update: {
          audience?: string
          created_at?: string
          id?: string
          last_message_at?: string
          personnel_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_chats_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_chats_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_dev_conversations: {
        Row: {
          created_at: string | null
          id: string
          title: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_dev_messages: {
        Row: {
          content: string
          context: Json | null
          conversation_id: string
          created_at: string | null
          id: string
          response_data: Json | null
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          context?: Json | null
          conversation_id: string
          created_at?: string | null
          id?: string
          response_data?: Json | null
          role: string
        }
        Update: {
          content?: string
          context?: Json | null
          conversation_id?: string
          created_at?: string | null
          id?: string
          response_data?: Json | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_dev_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_dev_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tool_calls: {
        Row: {
          args: NonNullable<Json>
          audience: string
          chat_id: string | null
          created_at: string
          error: string | null
          id: string
          ms: number | null
          ok: boolean
          row_count: number | null
          tool: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          args?: NonNullable<Json>
          audience: string
          chat_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          ms?: number | null
          ok?: boolean
          row_count?: number | null
          tool: string
          user_id?: string | null
        }
        Update: {
          args?: NonNullable<Json>
          audience?: string
          chat_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          ms?: number | null
          ok?: boolean
          row_count?: number | null
          tool?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_tool_calls_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "ai_chats"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_events: {
        Row: {
          actor_key: string
          actor_key2: string | null
          audience: string
          cost_credits: number
          created_at: string
          id: string
          input_tokens: number
          model: string
          output_tokens: number
          rounds: number
        }
        ComputedFields: never
        Insert: {
          actor_key: string
          actor_key2?: string | null
          audience: string
          cost_credits?: number
          created_at?: string
          id?: string
          input_tokens?: number
          model: string
          output_tokens?: number
          rounds?: number
        }
        Update: {
          actor_key?: string
          actor_key2?: string | null
          audience?: string
          cost_credits?: number
          created_at?: string
          id?: string
          input_tokens?: number
          model?: string
          output_tokens?: number
          rounds?: number
        }
        Relationships: []
      }
      ai_watch_issues: {
        Row: {
          created_at: string
          day: string
          id: string
          issue_key: string
          kind: string
          link: string | null
          personnel_id: string | null
          summary: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          id?: string
          issue_key: string
          kind: string
          link?: string | null
          personnel_id?: string | null
          summary: string
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          issue_key?: string
          kind?: string
          link?: string | null
          personnel_id?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_watch_issues_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_watch_issues_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_log: {
        Row: {
          alert_date: string
          detail: string | null
          id: string
          kind: string
          location_id: string | null
          personnel_id: string | null
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          alert_date: string
          detail?: string | null
          id?: string
          kind: string
          location_id?: string | null
          personnel_id?: string | null
          sent_at?: string
        }
        Update: {
          alert_date?: string
          detail?: string | null
          id?: string
          kind?: string
          location_id?: string | null
          personnel_id?: string | null
          sent_at?: string
        }
        Relationships: []
      }
      applicant_capabilities: {
        Row: {
          applicant_id: string
          category_id: string
          confidence: number | null
          created_at: string
          evidence: string | null
          id: string
          source: string
          updated_at: string
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          category_id: string
          confidence?: number | null
          created_at?: string
          evidence?: string | null
          id?: string
          source: string
          updated_at?: string
          years_experience?: number | null
        }
        Update: {
          applicant_id?: string
          category_id?: string
          confidence?: number | null
          created_at?: string
          evidence?: string | null
          id?: string
          source?: string
          updated_at?: string
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "applicant_capabilities_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applicant_capabilities_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "capability_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      applicant_certifications: {
        Row: {
          applicant_id: string | null
          application_id: string
          cert_type: string
          created_at: string
          expires_on: string | null
          file_path: string | null
          id: string
          other_label: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_id?: string | null
          application_id: string
          cert_type: string
          created_at?: string
          expires_on?: string | null
          file_path?: string | null
          id?: string
          other_label?: string | null
        }
        Update: {
          applicant_id?: string | null
          application_id?: string
          cert_type?: string
          created_at?: string
          expires_on?: string | null
          file_path?: string | null
          id?: string
          other_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applicant_certifications_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applicant_certifications_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      applicant_device_tokens: {
        Row: {
          applicant_id: string
          created_at: string
          expires_at: string
          id: string
          last_used_at: string | null
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          applicant_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "applicant_device_tokens_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
        ]
      }
      applicant_history_requests: {
        Row: {
          created_at: string
          id: number
          proof_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          proof_id: string
        }
        Update: {
          created_at?: string
          id?: never
          proof_id?: string
        }
        Relationships: []
      }
      applicant_messages: {
        Row: {
          applicant_id: string
          body: string | null
          channel: string
          created_at: string
          created_by: string | null
          error: string | null
          id: string
          job_posting_id: string | null
          media_path: string | null
          status: string
          subject: string | null
          twilio_sid: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          body?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          job_posting_id?: string | null
          media_path?: string | null
          status?: string
          subject?: string | null
          twilio_sid?: string | null
        }
        Update: {
          applicant_id?: string
          body?: string | null
          channel?: string
          created_at?: string
          created_by?: string | null
          error?: string | null
          id?: string
          job_posting_id?: string | null
          media_path?: string | null
          status?: string
          subject?: string | null
          twilio_sid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applicant_messages_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applicant_messages_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      applicants: {
        Row: {
          address: string | null
          availability_asked_at: string | null
          availability_status: string
          availability_updated_at: string | null
          available_from: string | null
          background_consent_at: string | null
          background_consent_version: string | null
          biometric_consent_at: string | null
          biometric_consent_version: string | null
          boot_size: string | null
          capabilities_attempts: number
          capabilities_classified_at: string | null
          capabilities_model: string | null
          city: string | null
          consent_language: string | null
          created_at: string
          do_not_rehire: boolean
          do_not_rehire_reason: string | null
          email: string
          email_opted_out_at: string | null
          first_name: string
          gender: string | null
          geocode_source: string | null
          geocoded_at: string | null
          home_lat: number | null
          home_lng: number | null
          home_zip: string | null
          id: string
          is_geocodable: boolean | null
          last_name: string
          merged_at: string | null
          merged_into_id: string | null
          phone: string | null
          photo_consent_at: string | null
          photo_consent_version: string | null
          photo_url: string | null
          role_tags: string[]
          shirt_size: string | null
          sms_consent_at: string | null
          sms_consent_version: string | null
          sms_opted_out: boolean
          staff_notes: string | null
          starred_at: string | null
          starred_by: string | null
          state: string | null
          status: Database["public"]["Enums"]["applicant_status"]
          terms_accepted_at: string | null
          terms_version: string | null
          updated_at: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          availability_asked_at?: string | null
          availability_status?: string
          availability_updated_at?: string | null
          available_from?: string | null
          background_consent_at?: string | null
          background_consent_version?: string | null
          biometric_consent_at?: string | null
          biometric_consent_version?: string | null
          boot_size?: string | null
          capabilities_attempts?: number
          capabilities_classified_at?: string | null
          capabilities_model?: string | null
          city?: string | null
          consent_language?: string | null
          created_at?: string
          do_not_rehire?: boolean
          do_not_rehire_reason?: string | null
          email: string
          email_opted_out_at?: string | null
          first_name: string
          gender?: string | null
          geocode_source?: string | null
          geocoded_at?: string | null
          home_lat?: number | null
          home_lng?: number | null
          home_zip?: string | null
          id?: string
          is_geocodable?: boolean | null
          last_name: string
          merged_at?: string | null
          merged_into_id?: string | null
          phone?: string | null
          photo_consent_at?: string | null
          photo_consent_version?: string | null
          photo_url?: string | null
          role_tags?: string[]
          shirt_size?: string | null
          sms_consent_at?: string | null
          sms_consent_version?: string | null
          sms_opted_out?: boolean
          staff_notes?: string | null
          starred_at?: string | null
          starred_by?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["applicant_status"]
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          vendor_id?: string | null
        }
        Update: {
          address?: string | null
          availability_asked_at?: string | null
          availability_status?: string
          availability_updated_at?: string | null
          available_from?: string | null
          background_consent_at?: string | null
          background_consent_version?: string | null
          biometric_consent_at?: string | null
          biometric_consent_version?: string | null
          boot_size?: string | null
          capabilities_attempts?: number
          capabilities_classified_at?: string | null
          capabilities_model?: string | null
          city?: string | null
          consent_language?: string | null
          created_at?: string
          do_not_rehire?: boolean
          do_not_rehire_reason?: string | null
          email?: string
          email_opted_out_at?: string | null
          first_name?: string
          gender?: string | null
          geocode_source?: string | null
          geocoded_at?: string | null
          home_lat?: number | null
          home_lng?: number | null
          home_zip?: string | null
          id?: string
          is_geocodable?: boolean | null
          last_name?: string
          merged_at?: string | null
          merged_into_id?: string | null
          phone?: string | null
          photo_consent_at?: string | null
          photo_consent_version?: string | null
          photo_url?: string | null
          role_tags?: string[]
          shirt_size?: string | null
          sms_consent_at?: string | null
          sms_consent_version?: string | null
          sms_opted_out?: boolean
          staff_notes?: string | null
          starred_at?: string | null
          starred_by?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["applicant_status"]
          terms_accepted_at?: string | null
          terms_version?: string | null
          updated_at?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applicants_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applicants_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      application_attempts: {
        Row: {
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          job_posting_id: string | null
          last_error: string | null
          last_name: string | null
          phone: string | null
          recovery_sms_sent_at: string | null
          recovery_sms_sid: string | null
          session_id: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          job_posting_id?: string | null
          last_error?: string | null
          last_name?: string | null
          phone?: string | null
          recovery_sms_sent_at?: string | null
          recovery_sms_sid?: string | null
          session_id: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          job_posting_id?: string | null
          last_error?: string | null
          last_name?: string | null
          phone?: string | null
          recovery_sms_sent_at?: string | null
          recovery_sms_sid?: string | null
          session_id?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "application_attempts_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      application_events: {
        Row: {
          created_at: string
          error_code: string | null
          event_type: string
          field_id: string | null
          field_label: string | null
          form_template_id: string | null
          id: string
          job_posting_id: string | null
          message: string | null
          session_id: string
          stage: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          event_type: string
          field_id?: string | null
          field_label?: string | null
          form_template_id?: string | null
          id?: string
          job_posting_id?: string | null
          message?: string | null
          session_id: string
          stage?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string | null
          event_type?: string
          field_id?: string | null
          field_label?: string | null
          form_template_id?: string | null
          id?: string
          job_posting_id?: string | null
          message?: string | null
          session_id?: string
          stage?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      application_form_templates: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          fields: NonNullable<Json>
          id: string
          is_active: boolean
          is_draft: boolean | null
          layout: Json | null
          name: string
          published_at: string | null
          published_version: number | null
          settings: Json | null
          success_message: string | null
          theme: Json | null
          updated_at: string
          version: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          fields?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_draft?: boolean | null
          layout?: Json | null
          name: string
          published_at?: string | null
          published_version?: number | null
          settings?: Json | null
          success_message?: string | null
          theme?: Json | null
          updated_at?: string
          version?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          fields?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_draft?: boolean | null
          layout?: Json | null
          name?: string
          published_at?: string | null
          published_version?: number | null
          settings?: Json | null
          success_message?: string | null
          theme?: Json | null
          updated_at?: string
          version?: number | null
        }
        Relationships: []
      }
      application_notes: {
        Row: {
          application_id: string
          content: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          content: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          application_id?: string
          content?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_notes_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      application_revisions: {
        Row: {
          application_id: string
          changed_by: string | null
          changed_fields: Json | null
          created_at: string | null
          id: string
          previous_answers: Json | null
          previous_applicant_data: Json | null
          revision_number: number
        }
        ComputedFields: never
        Insert: {
          application_id: string
          changed_by?: string | null
          changed_fields?: Json | null
          created_at?: string | null
          id?: string
          previous_answers?: Json | null
          previous_applicant_data?: Json | null
          revision_number?: number
        }
        Update: {
          application_id?: string
          changed_by?: string | null
          changed_fields?: Json | null
          created_at?: string | null
          id?: string
          previous_answers?: Json | null
          previous_applicant_data?: Json | null
          revision_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "application_revisions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          admin_message: string | null
          answers: Json | null
          applicant_id: string
          client_submitted_at: string | null
          contacted_at: string | null
          contacted_by: string | null
          created_at: string
          edit_token: string | null
          edit_token_expires_at: string | null
          form_version: number | null
          geo_accuracy: number | null
          geo_captured_at: string | null
          geo_error: string | null
          geo_lat: number | null
          geo_lng: number | null
          geo_source: string | null
          id: string
          intake_receipt_at: string | null
          intake_token: string
          job_posting_id: string
          missing_fields: Json | null
          notes: string | null
          position_id: string | null
          referrer_applicant_id: string | null
          referrer_personnel_id: string | null
          score: number | null
          score_breakdown: Json | null
          scored_at: string | null
          shared_invite_link_id: string | null
          sms_confirmation_sent_at: string | null
          sms_consent: boolean | null
          sms_consent_at: string | null
          sms_consent_ip: string | null
          sms_consent_method: string | null
          sms_consent_phone: string | null
          sms_consent_text_version: string | null
          source: string
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          submitted_by_user_id: string | null
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_message?: string | null
          answers?: Json | null
          applicant_id: string
          client_submitted_at?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          edit_token?: string | null
          edit_token_expires_at?: string | null
          form_version?: number | null
          geo_accuracy?: number | null
          geo_captured_at?: string | null
          geo_error?: string | null
          geo_lat?: number | null
          geo_lng?: number | null
          geo_source?: string | null
          id?: string
          intake_receipt_at?: string | null
          intake_token?: string
          job_posting_id: string
          missing_fields?: Json | null
          notes?: string | null
          position_id?: string | null
          referrer_applicant_id?: string | null
          referrer_personnel_id?: string | null
          score?: number | null
          score_breakdown?: Json | null
          scored_at?: string | null
          shared_invite_link_id?: string | null
          sms_confirmation_sent_at?: string | null
          sms_consent?: boolean | null
          sms_consent_at?: string | null
          sms_consent_ip?: string | null
          sms_consent_method?: string | null
          sms_consent_phone?: string | null
          sms_consent_text_version?: string | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          submitted_by_user_id?: string | null
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          admin_message?: string | null
          answers?: Json | null
          applicant_id?: string
          client_submitted_at?: string | null
          contacted_at?: string | null
          contacted_by?: string | null
          created_at?: string
          edit_token?: string | null
          edit_token_expires_at?: string | null
          form_version?: number | null
          geo_accuracy?: number | null
          geo_captured_at?: string | null
          geo_error?: string | null
          geo_lat?: number | null
          geo_lng?: number | null
          geo_source?: string | null
          id?: string
          intake_receipt_at?: string | null
          intake_token?: string
          job_posting_id?: string
          missing_fields?: Json | null
          notes?: string | null
          position_id?: string | null
          referrer_applicant_id?: string | null
          referrer_personnel_id?: string | null
          score?: number | null
          score_breakdown?: Json | null
          scored_at?: string | null
          shared_invite_link_id?: string | null
          sms_confirmation_sent_at?: string | null
          sms_consent?: boolean | null
          sms_consent_at?: string | null
          sms_consent_ip?: string | null
          sms_consent_method?: string | null
          sms_consent_phone?: string | null
          sms_consent_text_version?: string | null
          source?: string
          status?: Database["public"]["Enums"]["application_status"]
          submitted_at?: string | null
          submitted_by_user_id?: string | null
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "applications_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "public_task_order_positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_position_id_fkey"
            columns: ["position_id"]
            isOneToOne: false
            referencedRelation: "task_order_positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_referrer_personnel_id_fkey"
            columns: ["referrer_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_referrer_personnel_id_fkey"
            columns: ["referrer_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      apply_link_tokens: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          job_posting_id: string
          phone: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          job_posting_id: string
          phone: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          job_posting_id?: string
          phone?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "apply_link_tokens_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      appointments: {
        Row: {
          appointment_type: Database["public"]["Enums"]["appointment_type"]
          assigned_to: string | null
          created_at: string
          customer_id: string
          description: string | null
          end_time: string
          id: string
          location: string | null
          notes: string | null
          project_id: string | null
          start_time: string
          status: Database["public"]["Enums"]["appointment_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          appointment_type?: Database["public"]["Enums"]["appointment_type"]
          assigned_to?: string | null
          created_at?: string
          customer_id: string
          description?: string | null
          end_time: string
          id?: string
          location?: string | null
          notes?: string | null
          project_id?: string | null
          start_time: string
          status?: Database["public"]["Enums"]["appointment_status"]
          title: string
          updated_at?: string
        }
        Update: {
          appointment_type?: Database["public"]["Enums"]["appointment_type"]
          assigned_to?: string | null
          created_at?: string
          customer_id?: string
          description?: string | null
          end_time?: string
          id?: string
          location?: string | null
          notes?: string | null
          project_id?: string | null
          start_time?: string
          status?: Database["public"]["Enums"]["appointment_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      archived_purge_exports: {
        Row: {
          applicant_ids: string[]
          created_at: string
          id: string
          purged_at: string | null
          snapshot: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applicant_ids: string[]
          created_at?: string
          id?: string
          purged_at?: string | null
          snapshot: NonNullable<Json>
          user_id: string
        }
        Update: {
          applicant_ids?: string[]
          created_at?: string
          id?: string
          purged_at?: string | null
          snapshot?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      asset_assignments: {
        Row: {
          asset_id: string
          assigned_by: string | null
          assigned_to_personnel_id: string | null
          billable: boolean
          created_at: string | null
          day_rate: number | null
          end_at: string | null
          id: string
          location_id: string | null
          notes: string | null
          project_id: string
          start_at: string
          status: string
          unassigned_at: string | null
          unassigned_by: string | null
          unassigned_notes: string | null
          unassigned_reason: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          assigned_by?: string | null
          assigned_to_personnel_id?: string | null
          billable?: boolean
          created_at?: string | null
          day_rate?: number | null
          end_at?: string | null
          id?: string
          location_id?: string | null
          notes?: string | null
          project_id: string
          start_at?: string
          status?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          unassigned_notes?: string | null
          unassigned_reason?: string | null
          updated_at?: string | null
        }
        Update: {
          asset_id?: string
          assigned_by?: string | null
          assigned_to_personnel_id?: string | null
          billable?: boolean
          created_at?: string | null
          day_rate?: number | null
          end_at?: string | null
          id?: string
          location_id?: string | null
          notes?: string | null
          project_id?: string
          start_at?: string
          status?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          unassigned_notes?: string | null
          unassigned_reason?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_assigned_to_personnel_id_fkey"
            columns: ["assigned_to_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_assigned_to_personnel_id_fkey"
            columns: ["assigned_to_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_custody_history: {
        Row: {
          assignment_id: string
          changed_by: string | null
          ended_at: string | null
          id: string
          personnel_id: string | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          changed_by?: string | null
          ended_at?: string | null
          id?: string
          personnel_id?: string | null
          started_at?: string
        }
        Update: {
          assignment_id?: string
          changed_by?: string | null
          ended_at?: string | null
          id?: string
          personnel_id?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_custody_history_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "asset_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          access_instructions: string | null
          address: string | null
          asset_number: string | null
          created_at: string | null
          created_by: string | null
          daily_cost_overridden: boolean
          daily_cost_override: number | null
          default_day_rate: number | null
          deleted_at: string | null
          description: string | null
          financing_annual_cost: number | null
          gate_code: string | null
          id: string
          instructions: string | null
          insurance_annual_cost: number | null
          insurance_carrier: string | null
          insurance_expires_on: string | null
          insurance_policy_number: string | null
          label: string
          maintenance_annual_cost: number | null
          metadata: Json | null
          notes: string | null
          operating_hours: string | null
          other_annual_cost: number | null
          other_annual_cost_note: string | null
          ownership: string
          registration_annual_cost: number | null
          rental_period: string | null
          rental_rate: number | null
          room_count: number
          salvage_value: number
          serial_number: string | null
          status: string
          type: string
          unit_cost: number | null
          updated_at: string | null
          useful_life_years: number
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_instructions?: string | null
          address?: string | null
          asset_number?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_cost_overridden?: boolean
          daily_cost_override?: number | null
          default_day_rate?: number | null
          deleted_at?: string | null
          description?: string | null
          financing_annual_cost?: number | null
          gate_code?: string | null
          id?: string
          instructions?: string | null
          insurance_annual_cost?: number | null
          insurance_carrier?: string | null
          insurance_expires_on?: string | null
          insurance_policy_number?: string | null
          label: string
          maintenance_annual_cost?: number | null
          metadata?: Json | null
          notes?: string | null
          operating_hours?: string | null
          other_annual_cost?: number | null
          other_annual_cost_note?: string | null
          ownership?: string
          registration_annual_cost?: number | null
          rental_period?: string | null
          rental_rate?: number | null
          room_count?: number
          salvage_value?: number
          serial_number?: string | null
          status?: string
          type: string
          unit_cost?: number | null
          updated_at?: string | null
          useful_life_years?: number
          vendor_id?: string | null
        }
        Update: {
          access_instructions?: string | null
          address?: string | null
          asset_number?: string | null
          created_at?: string | null
          created_by?: string | null
          daily_cost_overridden?: boolean
          daily_cost_override?: number | null
          default_day_rate?: number | null
          deleted_at?: string | null
          description?: string | null
          financing_annual_cost?: number | null
          gate_code?: string | null
          id?: string
          instructions?: string | null
          insurance_annual_cost?: number | null
          insurance_carrier?: string | null
          insurance_expires_on?: string | null
          insurance_policy_number?: string | null
          label?: string
          maintenance_annual_cost?: number | null
          metadata?: Json | null
          notes?: string | null
          operating_hours?: string | null
          other_annual_cost?: number | null
          other_annual_cost_note?: string | null
          ownership?: string
          registration_annual_cost?: number | null
          rental_period?: string | null
          rental_rate?: number | null
          room_count?: number
          salvage_value?: number
          serial_number?: string | null
          status?: string
          type?: string
          unit_cost?: number | null
          updated_at?: string | null
          useful_life_years?: number
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_arrivals: {
        Row: {
          arrived_accuracy_m: number | null
          arrived_at: string | null
          arrived_lat: number | null
          arrived_lng: number | null
          created_at: string
          departed_accuracy_m: number | null
          departed_at: string | null
          departed_lat: number | null
          departed_lng: number | null
          distance_m: number | null
          eta_at: string | null
          eta_computed_at: string | null
          eta_confirmed_at: string | null
          eta_source: string | null
          id: string
          in_geofence: boolean | null
          last_accuracy_m: number | null
          last_lat: number | null
          last_lng: number | null
          last_position_at: string | null
          late_notified_at: string | null
          leave_by_at: string | null
          leave_reminder_sent_at: string | null
          location_assignment_id: string
          location_id: string
          needs_review: boolean
          off_site_reason: string | null
          personnel_id: string
          report_at: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          share_consent_at: string | null
          share_consent_version: string | null
          share_declined_at: string | null
          signature_path: string | null
          updated_at: string
          work_date: string | null
        }
        ComputedFields: never
        Insert: {
          arrived_accuracy_m?: number | null
          arrived_at?: string | null
          arrived_lat?: number | null
          arrived_lng?: number | null
          created_at?: string
          departed_accuracy_m?: number | null
          departed_at?: string | null
          departed_lat?: number | null
          departed_lng?: number | null
          distance_m?: number | null
          eta_at?: string | null
          eta_computed_at?: string | null
          eta_confirmed_at?: string | null
          eta_source?: string | null
          id?: string
          in_geofence?: boolean | null
          last_accuracy_m?: number | null
          last_lat?: number | null
          last_lng?: number | null
          last_position_at?: string | null
          late_notified_at?: string | null
          leave_by_at?: string | null
          leave_reminder_sent_at?: string | null
          location_assignment_id: string
          location_id: string
          needs_review?: boolean
          off_site_reason?: string | null
          personnel_id: string
          report_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          share_consent_at?: string | null
          share_consent_version?: string | null
          share_declined_at?: string | null
          signature_path?: string | null
          updated_at?: string
          work_date?: string | null
        }
        Update: {
          arrived_accuracy_m?: number | null
          arrived_at?: string | null
          arrived_lat?: number | null
          arrived_lng?: number | null
          created_at?: string
          departed_accuracy_m?: number | null
          departed_at?: string | null
          departed_lat?: number | null
          departed_lng?: number | null
          distance_m?: number | null
          eta_at?: string | null
          eta_computed_at?: string | null
          eta_confirmed_at?: string | null
          eta_source?: string | null
          id?: string
          in_geofence?: boolean | null
          last_accuracy_m?: number | null
          last_lat?: number | null
          last_lng?: number | null
          last_position_at?: string | null
          late_notified_at?: string | null
          leave_by_at?: string | null
          leave_reminder_sent_at?: string | null
          location_assignment_id?: string
          location_id?: string
          needs_review?: boolean
          off_site_reason?: string | null
          personnel_id?: string
          report_at?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          share_consent_at?: string | null
          share_consent_version?: string | null
          share_declined_at?: string | null
          signature_path?: string | null
          updated_at?: string
          work_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assignment_arrivals_location_assignment_id_fkey"
            columns: ["location_assignment_id"]
            isOneToOne: false
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_arrivals_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_arrivals_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_arrivals_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_checkins: {
        Row: {
          approval_text_due_at: string | null
          approval_text_sent_at: string | null
          call_list_at: string | null
          cant_reason: string | null
          checked_in_at: string | null
          checked_in_by: string | null
          checked_in_via: string | null
          created_at: string
          deadline_at: string
          delivered_at: string | null
          eta_minutes: number | null
          final_at: string | null
          final_sent_at: string | null
          id: string
          kept_at: string | null
          kept_by: string | null
          late_add: boolean
          location_assignment_id: string
          location_id: string
          needs_lodging: boolean | null
          needs_ride: boolean | null
          on_my_way_at: string | null
          open_sent_at: string | null
          opens_at: string
          personnel_id: string
          prior_assigned_status: string | null
          reinstate_requested_at: string | null
          remind_at: string | null
          reminder_sent_at: string | null
          start_at: string
          start_date: string
          status: string
          unassigned_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_text_due_at?: string | null
          approval_text_sent_at?: string | null
          call_list_at?: string | null
          cant_reason?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_in_via?: string | null
          created_at?: string
          deadline_at: string
          delivered_at?: string | null
          eta_minutes?: number | null
          final_at?: string | null
          final_sent_at?: string | null
          id?: string
          kept_at?: string | null
          kept_by?: string | null
          late_add?: boolean
          location_assignment_id: string
          location_id: string
          needs_lodging?: boolean | null
          needs_ride?: boolean | null
          on_my_way_at?: string | null
          open_sent_at?: string | null
          opens_at: string
          personnel_id: string
          prior_assigned_status?: string | null
          reinstate_requested_at?: string | null
          remind_at?: string | null
          reminder_sent_at?: string | null
          start_at: string
          start_date: string
          status?: string
          unassigned_at?: string | null
          updated_at?: string
        }
        Update: {
          approval_text_due_at?: string | null
          approval_text_sent_at?: string | null
          call_list_at?: string | null
          cant_reason?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_in_via?: string | null
          created_at?: string
          deadline_at?: string
          delivered_at?: string | null
          eta_minutes?: number | null
          final_at?: string | null
          final_sent_at?: string | null
          id?: string
          kept_at?: string | null
          kept_by?: string | null
          late_add?: boolean
          location_assignment_id?: string
          location_id?: string
          needs_lodging?: boolean | null
          needs_ride?: boolean | null
          on_my_way_at?: string | null
          open_sent_at?: string | null
          opens_at?: string
          personnel_id?: string
          prior_assigned_status?: string | null
          reinstate_requested_at?: string | null
          remind_at?: string | null
          reminder_sent_at?: string | null
          start_at?: string
          start_date?: string
          status?: string
          unassigned_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_checkins_location_assignment_id_fkey"
            columns: ["location_assignment_id"]
            isOneToOne: false
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_checkins_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_checkins_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_checkins_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_confirmations: {
        Row: {
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          expires_at: string
          id: string
          info_saved_at: string | null
          location_assignment_id: string
          location_id: string
          needs_ride: boolean | null
          opened_at: string | null
          personnel_id: string
          received_at: string | null
          report_at: string | null
          send_count: number
          sent_at: string
          sent_by: string | null
          shift_choice: string | null
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          expires_at: string
          id?: string
          info_saved_at?: string | null
          location_assignment_id: string
          location_id: string
          needs_ride?: boolean | null
          opened_at?: string | null
          personnel_id: string
          received_at?: string | null
          report_at?: string | null
          send_count?: number
          sent_at?: string
          sent_by?: string | null
          shift_choice?: string | null
          token_hash: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          expires_at?: string
          id?: string
          info_saved_at?: string | null
          location_assignment_id?: string
          location_id?: string
          needs_ride?: boolean | null
          opened_at?: string | null
          personnel_id?: string
          received_at?: string | null
          report_at?: string | null
          send_count?: number
          sent_at?: string
          sent_by?: string | null
          shift_choice?: string | null
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assignment_confirmations_location_assignment_id_fkey"
            columns: ["location_assignment_id"]
            isOneToOne: true
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_confirmations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_confirmations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assignment_confirmations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      assignment_removal_log: {
        Row: {
          assignment_id: string
          assignment_type: string
          created_at: string | null
          days_inactive: number | null
          id: string
          last_activity_at: string | null
          personnel_id: string | null
          project_id: string
          removed_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          assignment_type: string
          created_at?: string | null
          days_inactive?: number | null
          id?: string
          last_activity_at?: string | null
          personnel_id?: string | null
          project_id: string
          removed_at?: string | null
          user_id?: string | null
        }
        Update: {
          assignment_id?: string
          assignment_type?: string
          created_at?: string | null
          days_inactive?: number | null
          id?: string
          last_activity_at?: string | null
          personnel_id?: string | null
          project_id?: string
          removed_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      attempt_events: {
        Row: {
          action: string
          created_at: string
          id: number
          ip: string | null
          subject: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: never
          ip?: string | null
          subject: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: never
          ip?: string | null
          subject?: string
        }
        Relationships: []
      }
      attempt_locks: {
        Row: {
          cleared_at: string | null
          contact: string | null
          created_at: string
          id: string
          ip: string | null
          link_kind: string | null
          locked_until: string
          notified_at: string | null
          person_id: string | null
          person_name: string | null
          reason: string
          scope: string
          subjects: string[]
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string | null
          contact?: string | null
          created_at?: string
          id?: string
          ip?: string | null
          link_kind?: string | null
          locked_until: string
          notified_at?: string | null
          person_id?: string | null
          person_name?: string | null
          reason: string
          scope: string
          subjects: string[]
        }
        Update: {
          cleared_at?: string | null
          contact?: string | null
          created_at?: string
          id?: string
          ip?: string | null
          link_kind?: string | null
          locked_until?: string
          notified_at?: string | null
          person_id?: string | null
          person_name?: string | null
          reason?: string
          scope?: string
          subjects?: string[]
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action_type: string
          changes_after: Json | null
          changes_before: Json | null
          created_at: string
          error_message: string | null
          id: string
          ip_address: string | null
          metadata: Json | null
          resource_id: string | null
          resource_number: string | null
          resource_type: string
          success: boolean
          user_agent: string | null
          user_email: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          changes_after?: Json | null
          changes_before?: Json | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          resource_id?: string | null
          resource_number?: string | null
          resource_type: string
          success?: boolean
          user_agent?: string | null
          user_email: string
          user_id?: string | null
        }
        Update: {
          action_type?: string
          changes_after?: Json | null
          changes_before?: Json | null
          created_at?: string
          error_message?: string | null
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          resource_id?: string | null
          resource_number?: string | null
          resource_type?: string
          success?: boolean
          user_agent?: string | null
          user_email?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      badge_template_fields: {
        Row: {
          created_at: string | null
          field_name: string
          font_size: number | null
          id: string
          is_enabled: boolean | null
          position_x: number | null
          position_y: number | null
          template_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          field_name: string
          font_size?: number | null
          id?: string
          is_enabled?: boolean | null
          position_x?: number | null
          position_y?: number | null
          template_id: string
        }
        Update: {
          created_at?: string | null
          field_name?: string
          font_size?: number | null
          id?: string
          is_enabled?: boolean | null
          position_x?: number | null
          position_y?: number | null
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "badge_template_fields_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "badge_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      badge_templates: {
        Row: {
          background_color: string | null
          company_logo_url: string | null
          company_name: string | null
          created_at: string | null
          custom_fields: Json | null
          description: string | null
          footer_color: string | null
          header_color: string | null
          id: string
          is_default: boolean | null
          label_color: string | null
          name: string
          name_color: string | null
          orientation: string | null
          personnel_number_color: string | null
          project_id: string | null
          show_capabilities: boolean | null
          show_certifications: boolean | null
          show_email: boolean | null
          show_everify_status: boolean | null
          show_languages: boolean | null
          show_personnel_number: boolean | null
          show_phone: boolean | null
          show_photo: boolean | null
          show_work_authorization: boolean | null
          template_name: string | null
          updated_at: string | null
          value_color: string | null
        }
        ComputedFields: never
        Insert: {
          background_color?: string | null
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string | null
          custom_fields?: Json | null
          description?: string | null
          footer_color?: string | null
          header_color?: string | null
          id?: string
          is_default?: boolean | null
          label_color?: string | null
          name: string
          name_color?: string | null
          orientation?: string | null
          personnel_number_color?: string | null
          project_id?: string | null
          show_capabilities?: boolean | null
          show_certifications?: boolean | null
          show_email?: boolean | null
          show_everify_status?: boolean | null
          show_languages?: boolean | null
          show_personnel_number?: boolean | null
          show_phone?: boolean | null
          show_photo?: boolean | null
          show_work_authorization?: boolean | null
          template_name?: string | null
          updated_at?: string | null
          value_color?: string | null
        }
        Update: {
          background_color?: string | null
          company_logo_url?: string | null
          company_name?: string | null
          created_at?: string | null
          custom_fields?: Json | null
          description?: string | null
          footer_color?: string | null
          header_color?: string | null
          id?: string
          is_default?: boolean | null
          label_color?: string | null
          name?: string
          name_color?: string | null
          orientation?: string | null
          personnel_number_color?: string | null
          project_id?: string | null
          show_capabilities?: boolean | null
          show_certifications?: boolean | null
          show_email?: boolean | null
          show_everify_status?: boolean | null
          show_languages?: boolean | null
          show_personnel_number?: boolean | null
          show_phone?: boolean | null
          show_photo?: boolean | null
          show_work_authorization?: boolean | null
          template_name?: string | null
          updated_at?: string | null
          value_color?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "badge_templates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      biometric_review_items: {
        Row: {
          entity_id: string
          entity_type: string
          flagged_at: string
          id: string
          last_activity: string | null
          reason: string | null
          resolution: string | null
          resolved_at: string | null
          resolved_by: string | null
        }
        ComputedFields: never
        Insert: {
          entity_id: string
          entity_type: string
          flagged_at?: string
          id?: string
          last_activity?: string | null
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          entity_id?: string
          entity_type?: string
          flagged_at?: string
          id?: string
          last_activity?: string | null
          reason?: string | null
          resolution?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: []
      }
      candidate_invite_links: {
        Row: {
          applicant_id: string | null
          application_id: string | null
          batch_id: string
          code_hash: string
          created_at: string
          created_by: string | null
          dry_run: boolean
          error: string | null
          expires_at: string
          id: string
          job_posting_id: string
          kind: string
          language: string
          msg_position_id: string | null
          open_count: number
          opened_at: string | null
          personnel_id: string | null
          phone: string
          position_id: string | null
          recipient_key: string
          sent_at: string | null
          source: string
          status: string
          used_at: string | null
          window_count: number
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_id?: string | null
          application_id?: string | null
          batch_id: string
          code_hash: string
          created_at?: string
          created_by?: string | null
          dry_run?: boolean
          error?: string | null
          expires_at?: string
          id?: string
          job_posting_id: string
          kind: string
          language?: string
          msg_position_id?: string | null
          open_count?: number
          opened_at?: string | null
          personnel_id?: string | null
          phone: string
          position_id?: string | null
          recipient_key: string
          sent_at?: string | null
          source: string
          status?: string
          used_at?: string | null
          window_count?: number
          window_start?: string | null
        }
        Update: {
          applicant_id?: string | null
          application_id?: string | null
          batch_id?: string
          code_hash?: string
          created_at?: string
          created_by?: string | null
          dry_run?: boolean
          error?: string | null
          expires_at?: string
          id?: string
          job_posting_id?: string
          kind?: string
          language?: string
          msg_position_id?: string | null
          open_count?: number
          opened_at?: string | null
          personnel_id?: string | null
          phone?: string
          position_id?: string | null
          recipient_key?: string
          sent_at?: string | null
          source?: string
          status?: string
          used_at?: string | null
          window_count?: number
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "candidate_invite_links_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      candidate_invite_log: {
        Row: {
          applicant_id: string | null
          batch_id: string | null
          created_at: string
          error: string | null
          id: string
          job_posting_id: string
          kind: string
          language: string
          link_id: string | null
          personnel_id: string | null
          position_id: string | null
          quick_invite_id: string | null
          sent_by: string | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          applicant_id?: string | null
          batch_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          job_posting_id: string
          kind: string
          language?: string
          link_id?: string | null
          personnel_id?: string | null
          position_id?: string | null
          quick_invite_id?: string | null
          sent_by?: string | null
          source: string
          status: string
        }
        Update: {
          applicant_id?: string | null
          batch_id?: string | null
          created_at?: string
          error?: string | null
          id?: string
          job_posting_id?: string
          kind?: string
          language?: string
          link_id?: string | null
          personnel_id?: string | null
          position_id?: string | null
          quick_invite_id?: string | null
          sent_by?: string | null
          source?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "candidate_invite_log_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      capability_categories: {
        Row: {
          aliases: string[]
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          slug: string
          sort_order?: number
        }
        Update: {
          aliases?: string[]
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      catchup_links: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          location_id: string
          revoked_at: string | null
          revoked_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          location_id: string
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          location_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "catchup_links_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      change_order_approval_log: {
        Row: {
          action: string
          actor_email: string | null
          actor_name: string | null
          change_order_id: string
          created_at: string
          id: string
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string | null
          actor_name?: string | null
          change_order_id: string
          created_at?: string
          id?: string
          notes?: string | null
        }
        Update: {
          action?: string
          actor_email?: string | null
          actor_name?: string | null
          change_order_id?: string
          created_at?: string
          id?: string
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "change_order_approval_log_change_order_id_fkey"
            columns: ["change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      change_order_line_items: {
        Row: {
          change_order_id: string
          created_at: string
          description: string
          id: string
          is_taxable: boolean | null
          markup: number
          original_scope_description: string | null
          product_id: string | null
          quantity: number
          sort_order: number | null
          total: number
          unit_price: number
          vendor_cost: number
        }
        ComputedFields: never
        Insert: {
          change_order_id: string
          created_at?: string
          description: string
          id?: string
          is_taxable?: boolean | null
          markup?: number
          original_scope_description?: string | null
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          total?: number
          unit_price?: number
          vendor_cost?: number
        }
        Update: {
          change_order_id?: string
          created_at?: string
          description?: string
          id?: string
          is_taxable?: boolean | null
          markup?: number
          original_scope_description?: string | null
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          total?: number
          unit_price?: number
          vendor_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "change_order_line_items_change_order_id_fkey"
            columns: ["change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_order_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      change_order_vendor_bills: {
        Row: {
          change_order_id: string
          created_at: string
          id: string
          vendor_bill_id: string
        }
        ComputedFields: never
        Insert: {
          change_order_id: string
          created_at?: string
          id?: string
          vendor_bill_id: string
        }
        Update: {
          change_order_id?: string
          created_at?: string
          id?: string
          vendor_bill_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "change_order_vendor_bills_change_order_id_fkey"
            columns: ["change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_order_vendor_bills_vendor_bill_id_fkey"
            columns: ["vendor_bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      change_orders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          change_type: Database["public"]["Enums"]["change_type"]
          created_at: string
          created_by: string | null
          customer_id: string
          customer_name: string
          customer_pm_approval_token: string | null
          customer_pm_signature: string | null
          customer_pm_signed_at: string | null
          customer_wo_file_path: string | null
          customer_wo_number: string | null
          customer_wo_uploaded_at: string | null
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          field_supervisor_approval_token: string | null
          field_supervisor_signature: string | null
          field_supervisor_signed_at: string | null
          file_name: string | null
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string
          invoiced_amount: number
          job_order_id: string | null
          number: string
          photos: string[] | null
          project_id: string
          purchase_order_id: string | null
          reason: string
          remaining_amount: number
          scope_reference: string | null
          sent_for_approval_at: string | null
          source_estimate_id: string | null
          source_job_order_id: string | null
          status: Database["public"]["Enums"]["change_order_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
          vendor_id: string | null
          vendor_name: string | null
          work_authorized: boolean
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          change_type?: Database["public"]["Enums"]["change_type"]
          created_at?: string
          created_by?: string | null
          customer_id: string
          customer_name: string
          customer_pm_approval_token?: string | null
          customer_pm_signature?: string | null
          customer_pm_signed_at?: string | null
          customer_wo_file_path?: string | null
          customer_wo_number?: string | null
          customer_wo_uploaded_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          field_supervisor_approval_token?: string | null
          field_supervisor_signature?: string | null
          field_supervisor_signed_at?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          invoiced_amount?: number
          job_order_id?: string | null
          number: string
          photos?: string[] | null
          project_id: string
          purchase_order_id?: string | null
          reason: string
          remaining_amount?: number
          scope_reference?: string | null
          sent_for_approval_at?: string | null
          source_estimate_id?: string | null
          source_job_order_id?: string | null
          status?: Database["public"]["Enums"]["change_order_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          vendor_id?: string | null
          vendor_name?: string | null
          work_authorized?: boolean
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          change_type?: Database["public"]["Enums"]["change_type"]
          created_at?: string
          created_by?: string | null
          customer_id?: string
          customer_name?: string
          customer_pm_approval_token?: string | null
          customer_pm_signature?: string | null
          customer_pm_signed_at?: string | null
          customer_wo_file_path?: string | null
          customer_wo_number?: string | null
          customer_wo_uploaded_at?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          field_supervisor_approval_token?: string | null
          field_supervisor_signature?: string | null
          field_supervisor_signed_at?: string | null
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          invoiced_amount?: number
          job_order_id?: string | null
          number?: string
          photos?: string[] | null
          project_id?: string
          purchase_order_id?: string | null
          reason?: string
          remaining_amount?: number
          scope_reference?: string | null
          sent_for_approval_at?: string | null
          source_estimate_id?: string | null
          source_job_order_id?: string | null
          status?: Database["public"]["Enums"]["change_order_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          vendor_id?: string | null
          vendor_name?: string | null
          work_authorized?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "change_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_job_order_id_fkey"
            columns: ["job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_source_estimate_id_fkey"
            columns: ["source_estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_source_job_order_id_fkey"
            columns: ["source_job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "change_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      clock_alerts: {
        Row: {
          alert_date: string
          alert_type: string
          created_at: string | null
          id: string
          metadata: Json | null
          notes: string | null
          personnel_id: string | null
          project_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          sent_at: string | null
          time_entry_id: string | null
        }
        ComputedFields: never
        Insert: {
          alert_date: string
          alert_type: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          notes?: string | null
          personnel_id?: string | null
          project_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sent_at?: string | null
          time_entry_id?: string | null
        }
        Update: {
          alert_date?: string
          alert_type?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          notes?: string | null
          personnel_id?: string | null
          project_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          sent_at?: string | null
          time_entry_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clock_alerts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clock_alerts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clock_alerts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clock_alerts_time_entry_id_fkey"
            columns: ["time_entry_id"]
            isOneToOne: false
            referencedRelation: "time_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      company_settings: {
        Row: {
          address: string | null
          city: string | null
          company_name: string
          created_at: string | null
          default_form_template_id: string | null
          default_tax_rate: number | null
          email: string | null
          estimate_footer: string | null
          holiday_multiplier: number | null
          id: string
          invoice_footer: string | null
          legal_name: string | null
          locked_period_date: string | null
          locked_period_enabled: boolean | null
          logo_url: string | null
          overtime_multiplier: number | null
          overtime_threshold: number | null
          phone: string | null
          state: string | null
          tax_id: string | null
          updated_at: string | null
          website: string | null
          weekly_overtime_threshold: number | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          city?: string | null
          company_name?: string
          created_at?: string | null
          default_form_template_id?: string | null
          default_tax_rate?: number | null
          email?: string | null
          estimate_footer?: string | null
          holiday_multiplier?: number | null
          id?: string
          invoice_footer?: string | null
          legal_name?: string | null
          locked_period_date?: string | null
          locked_period_enabled?: boolean | null
          logo_url?: string | null
          overtime_multiplier?: number | null
          overtime_threshold?: number | null
          phone?: string | null
          state?: string | null
          tax_id?: string | null
          updated_at?: string | null
          website?: string | null
          weekly_overtime_threshold?: number | null
          zip?: string | null
        }
        Update: {
          address?: string | null
          city?: string | null
          company_name?: string
          created_at?: string | null
          default_form_template_id?: string | null
          default_tax_rate?: number | null
          email?: string | null
          estimate_footer?: string | null
          holiday_multiplier?: number | null
          id?: string
          invoice_footer?: string | null
          legal_name?: string | null
          locked_period_date?: string | null
          locked_period_enabled?: boolean | null
          logo_url?: string | null
          overtime_multiplier?: number | null
          overtime_threshold?: number | null
          phone?: string | null
          state?: string | null
          tax_id?: string | null
          updated_at?: string | null
          website?: string | null
          weekly_overtime_threshold?: number | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_settings_default_form_template_id_fkey"
            columns: ["default_form_template_id"]
            isOneToOne: false
            referencedRelation: "application_form_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_review_items: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          id: string
          job_posting_id: string | null
          matched_entity_id: string
          matched_entity_type: string
          notes: string | null
          reason: string
          source: string
          status: string
          submission_entity_id: string | null
          submission_entity_type: string | null
          submitted_email: string | null
          submitted_first_name: string | null
          submitted_last_name: string | null
          submitted_phone: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: string
          job_posting_id?: string | null
          matched_entity_id: string
          matched_entity_type: string
          notes?: string | null
          reason: string
          source: string
          status?: string
          submission_entity_id?: string | null
          submission_entity_type?: string | null
          submitted_email?: string | null
          submitted_first_name?: string | null
          submitted_last_name?: string | null
          submitted_phone?: string | null
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          id?: string
          job_posting_id?: string | null
          matched_entity_id?: string
          matched_entity_type?: string
          notes?: string | null
          reason?: string
          source?: string
          status?: string
          submission_entity_id?: string | null
          submission_entity_type?: string | null
          submitted_email?: string | null
          submitted_first_name?: string | null
          submitted_last_name?: string | null
          submitted_phone?: string | null
        }
        Relationships: []
      }
      contact_verification_codes: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          contact: string
          contact_type: string
          created_at: string
          expires_at: string
          id: string
          purpose: string
          send_status: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          contact: string
          contact_type: string
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          send_status?: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          contact?: string
          contact_type?: string
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          send_status?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      contractor_completion_bill_items: {
        Row: {
          bill_id: string
          created_at: string
          description: string
          id: string
          job_order_line_item_id: string
          quantity: number
          room_scope_item_id: string
          total: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string
          description?: string
          id?: string
          job_order_line_item_id: string
          quantity?: number
          room_scope_item_id: string
          total?: number
          unit_cost?: number
        }
        Update: {
          bill_id?: string
          created_at?: string
          description?: string
          id?: string
          job_order_line_item_id?: string
          quantity?: number
          room_scope_item_id?: string
          total?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "contractor_completion_bill_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "contractor_completion_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bill_items_job_order_line_item_id_fkey"
            columns: ["job_order_line_item_id"]
            isOneToOne: false
            referencedRelation: "job_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bill_items_room_scope_item_id_fkey"
            columns: ["room_scope_item_id"]
            isOneToOne: false
            referencedRelation: "room_scope_items"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_completion_bills: {
        Row: {
          accounting_approved_at: string | null
          accounting_approved_by: string | null
          approved_at: string | null
          approved_by: string | null
          contractor_id: string
          created_at: string
          id: string
          paid_at: string | null
          project_id: string
          rejection_notes: string | null
          room_id: string
          status: Database["public"]["Enums"]["contractor_bill_status"]
          submitted_at: string
          total_amount: number
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          accounting_approved_at?: string | null
          accounting_approved_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          contractor_id: string
          created_at?: string
          id?: string
          paid_at?: string | null
          project_id: string
          rejection_notes?: string | null
          room_id: string
          status?: Database["public"]["Enums"]["contractor_bill_status"]
          submitted_at?: string
          total_amount?: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          accounting_approved_at?: string | null
          accounting_approved_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          contractor_id?: string
          created_at?: string
          id?: string
          paid_at?: string | null
          project_id?: string
          rejection_notes?: string | null
          room_id?: string
          status?: Database["public"]["Enums"]["contractor_bill_status"]
          submitted_at?: string
          total_amount?: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contractor_completion_bills_accounting_approved_by_fkey"
            columns: ["accounting_approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bills_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bills_contractor_id_fkey"
            columns: ["contractor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bills_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bills_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "project_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contractor_completion_bills_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      contractor_form_configurations: {
        Row: {
          created_at: string | null
          fields: NonNullable<Json>
          form_type: string
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          fields?: NonNullable<Json>
          form_type: string
          id?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          fields?: NonNullable<Json>
          form_type?: string
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      contractor_submissions: {
        Row: {
          amount: number | null
          contractor_name: string
          created_at: string | null
          custom_fields: Json | null
          customer_name: string | null
          expense_description: string | null
          files: Json | null
          id: string
          job_name: string | null
          project_name: string | null
          submission_date: string
          submission_type: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          contractor_name: string
          created_at?: string | null
          custom_fields?: Json | null
          customer_name?: string | null
          expense_description?: string | null
          files?: Json | null
          id?: string
          job_name?: string | null
          project_name?: string | null
          submission_date?: string
          submission_type: string
          updated_at?: string | null
        }
        Update: {
          amount?: number | null
          contractor_name?: string
          created_at?: string | null
          custom_fields?: Json | null
          customer_name?: string | null
          expense_description?: string | null
          files?: Json | null
          id?: string
          job_name?: string | null
          project_name?: string | null
          submission_date?: string
          submission_type?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      conversation_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string | null
          delivered_at: string | null
          error_code: string | null
          error_message: string | null
          failed_at: string | null
          id: string
          message_type: string | null
          metadata: Json | null
          read_at: string | null
          retry_count: number | null
          sender_id: string
          sender_type: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string | null
          delivered_at?: string | null
          error_code?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string
          message_type?: string | null
          metadata?: Json | null
          read_at?: string | null
          retry_count?: number | null
          sender_id: string
          sender_type: string
          status?: string | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string | null
          delivered_at?: string | null
          error_code?: string | null
          error_message?: string | null
          failed_at?: string | null
          id?: string
          message_type?: string | null
          metadata?: Json | null
          read_at?: string | null
          retry_count?: number | null
          sender_id?: string
          sender_type?: string
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          created_at: string | null
          id: string
          last_read_at: string | null
          participant_id: string
          participant_type: string
          unread_count: number | null
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string | null
          id?: string
          last_read_at?: string | null
          participant_id: string
          participant_type: string
          unread_count?: number | null
        }
        Update: {
          conversation_id?: string
          created_at?: string | null
          id?: string
          last_read_at?: string | null
          participant_id?: string
          participant_type?: string
          unread_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string | null
          id: string
          last_message_at: string | null
          last_message_preview: string | null
          participant_1_id: string
          participant_1_type: string
          participant_2_id: string
          participant_2_type: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          participant_1_id: string
          participant_1_type: string
          participant_2_id: string
          participant_2_type: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          last_message_at?: string | null
          last_message_preview?: string | null
          participant_1_id?: string
          participant_1_type?: string
          participant_2_id?: string
          participant_2_type?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      crew_members: {
        Row: {
          created_at: string
          crew_id: string
          id: string
          joined_on: string
          left_on: string | null
          personnel_id: string
          role_label: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          crew_id: string
          id?: string
          joined_on?: string
          left_on?: string | null
          personnel_id: string
          role_label?: string | null
        }
        Update: {
          created_at?: string
          crew_id?: string
          id?: string
          joined_on?: string
          left_on?: string | null
          personnel_id?: string
          role_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_members_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crew_members_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      crew_mileage_log: {
        Row: {
          created_at: string
          crew_id: string
          id: string
          log_date: string
          logged_by: string | null
          miles: number
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          crew_id: string
          id?: string
          log_date: string
          logged_by?: string | null
          miles: number
          notes?: string | null
        }
        Update: {
          created_at?: string
          crew_id?: string
          id?: string
          log_date?: string
          logged_by?: string | null
          miles?: number
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crew_mileage_log_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
        ]
      }
      crews: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          notes: string | null
          project_id: string
          status: string
          supervisor_personnel_id: string | null
          truck_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          notes?: string | null
          project_id: string
          status?: string
          supervisor_personnel_id?: string | null
          truck_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          notes?: string | null
          project_id?: string
          status?: string
          supervisor_personnel_id?: string | null
          truck_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "crews_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crews_supervisor_personnel_id_fkey"
            columns: ["supervisor_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crews_supervisor_personnel_id_fkey"
            columns: ["supervisor_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_portal_tokens: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          customer_id: string
          expires_at: string
          id: string
          label: string | null
          project_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          customer_id: string
          expires_at?: string
          id?: string
          label?: string | null
          project_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          customer_id?: string
          expires_at?: string
          id?: string
          label?: string | null
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_portal_tokens_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_portal_tokens_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_user_links: {
        Row: {
          created_at: string
          created_by: string | null
          customer_id: string
          email: string
          id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          customer_id: string
          email: string
          id?: string
          revoked_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          customer_id?: string
          email?: string
          id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_user_links_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          company: string | null
          created_at: string
          customer_type: Database["public"]["Enums"]["customer_type"] | null
          deleted_at: string | null
          deleted_by: string | null
          email: string
          id: string
          jobsite_address: string | null
          merge_reason: string | null
          merged_at: string | null
          merged_by: string | null
          merged_into_id: string | null
          name: string
          notes: string | null
          phone: string | null
          tax_exempt: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          company?: string | null
          created_at?: string
          customer_type?: Database["public"]["Enums"]["customer_type"] | null
          deleted_at?: string | null
          deleted_by?: string | null
          email: string
          id?: string
          jobsite_address?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          tax_exempt?: boolean | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          company?: string | null
          created_at?: string
          customer_type?: Database["public"]["Enums"]["customer_type"] | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string
          id?: string
          jobsite_address?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          tax_exempt?: boolean | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_configurations: {
        Row: {
          created_at: string
          id: string
          layout: NonNullable<Json>
          theme: NonNullable<Json>
          updated_at: string
          user_id: string
          widgets: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          layout?: NonNullable<Json>
          theme?: NonNullable<Json>
          updated_at?: string
          user_id: string
          widgets?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          layout?: NonNullable<Json>
          theme?: NonNullable<Json>
          updated_at?: string
          user_id?: string
          widgets?: NonNullable<Json>
        }
        Relationships: []
      }
      dev_activities: {
        Row: {
          activity_date: string
          activity_time: string | null
          activity_type: string
          created_at: string
          description: string | null
          duration_minutes: number | null
          extraction_confidence: string | null
          id: string
          project_name: string | null
          session_id: string | null
          source_screenshot_url: string | null
          tags: string[] | null
          technologies: string[] | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity_date?: string
          activity_time?: string | null
          activity_type: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          extraction_confidence?: string | null
          id?: string
          project_name?: string | null
          session_id?: string | null
          source_screenshot_url?: string | null
          tags?: string[] | null
          technologies?: string[] | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          activity_date?: string
          activity_time?: string | null
          activity_type?: string
          created_at?: string
          description?: string | null
          duration_minutes?: number | null
          extraction_confidence?: string | null
          id?: string
          project_name?: string | null
          session_id?: string | null
          source_screenshot_url?: string | null
          tags?: string[] | null
          technologies?: string[] | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dev_activities_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "user_work_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      document_locations: {
        Row: {
          document_id: string
          location_id: string
        }
        ComputedFields: never
        Insert: {
          document_id: string
          location_id: string
        }
        Update: {
          document_id?: string
          location_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_locations_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "project_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_locations_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sign_fields: {
        Row: {
          binding: string
          created_at: string
          document_id: string
          h_pct: number | null
          id: string
          kind: string
          page: number
          scope: string
          w_pct: number
          x_pct: number
          y_pct: number
        }
        ComputedFields: never
        Insert: {
          binding?: string
          created_at?: string
          document_id: string
          h_pct?: number | null
          id?: string
          kind?: string
          page: number
          scope?: string
          w_pct?: number
          x_pct: number
          y_pct: number
        }
        Update: {
          binding?: string
          created_at?: string
          document_id?: string
          h_pct?: number | null
          id?: string
          kind?: string
          page?: number
          scope?: string
          w_pct?: number
          x_pct?: number
          y_pct?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_sign_fields_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "project_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      document_signatures: {
        Row: {
          created_at: string
          created_by: string | null
          document_id: string
          evidence: Json | null
          expires_at: string
          id: string
          personnel_id: string
          sent_at: string | null
          sign_lat: number | null
          sign_lng: number | null
          sign_name: string | null
          signature_url: string | null
          signed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          document_id: string
          evidence?: Json | null
          expires_at?: string
          id?: string
          personnel_id: string
          sent_at?: string | null
          sign_lat?: number | null
          sign_lng?: number | null
          sign_name?: string | null
          signature_url?: string | null
          signed_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          document_id?: string
          evidence?: Json | null
          expires_at?: string
          id?: string
          personnel_id?: string
          sent_at?: string | null
          sign_lat?: number | null
          sign_lng?: number | null
          sign_name?: string | null
          signature_url?: string | null
          signed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_signatures_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "project_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_signatures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_signatures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      duplicate_dismissals: {
        Row: {
          created_at: string
          created_by: string | null
          entity_ids: string[]
          entity_type: string
          id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          entity_ids: string[]
          entity_type?: string
          id?: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity_ids?: string[]
          entity_type?: string
          id?: string
          reason?: string | null
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body_en: string
          body_es: string
          created_at: string
          preheader_en: string
          preheader_es: string
          subject_en: string
          subject_es: string
          template_key: string
          updated_at: string
          updated_by: string | null
          updated_by_name: string | null
        }
        ComputedFields: never
        Insert: {
          body_en: string
          body_es: string
          created_at?: string
          preheader_en?: string
          preheader_es?: string
          subject_en: string
          subject_es: string
          template_key: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Update: {
          body_en?: string
          body_es?: string
          created_at?: string
          preheader_en?: string
          preheader_es?: string
          subject_en?: string
          subject_es?: string
          template_key?: string
          updated_at?: string
          updated_by?: string | null
          updated_by_name?: string | null
        }
        Relationships: []
      }
      emergency_contacts: {
        Row: {
          contact_name: string
          created_at: string | null
          email: string | null
          id: string
          is_primary: boolean | null
          personnel_id: string
          phone: string
          relationship: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          contact_name: string
          created_at?: string | null
          email?: string | null
          id?: string
          is_primary?: boolean | null
          personnel_id: string
          phone: string
          relationship?: string | null
          updated_at?: string | null
        }
        Update: {
          contact_name?: string
          created_at?: string | null
          email?: string | null
          id?: string
          is_primary?: boolean | null
          personnel_id?: string
          phone?: string
          relationship?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contacts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emergency_contacts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      entity_merge_audit: {
        Row: {
          created_at: string | null
          entity_type: string
          field_overrides: Json | null
          id: string
          is_reversed: boolean | null
          merged_at: string | null
          merged_by: string | null
          merged_by_email: string | null
          merged_entity_snapshot: NonNullable<Json>
          notes: string | null
          quickbooks_resolution: Json | null
          related_records_updated: Json | null
          reversed_at: string | null
          reversed_by: string | null
          source_entity_id: string
          source_entity_snapshot: NonNullable<Json>
          target_entity_id: string
          target_entity_snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          entity_type: string
          field_overrides?: Json | null
          id?: string
          is_reversed?: boolean | null
          merged_at?: string | null
          merged_by?: string | null
          merged_by_email?: string | null
          merged_entity_snapshot: NonNullable<Json>
          notes?: string | null
          quickbooks_resolution?: Json | null
          related_records_updated?: Json | null
          reversed_at?: string | null
          reversed_by?: string | null
          source_entity_id: string
          source_entity_snapshot: NonNullable<Json>
          target_entity_id: string
          target_entity_snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string | null
          entity_type?: string
          field_overrides?: Json | null
          id?: string
          is_reversed?: boolean | null
          merged_at?: string | null
          merged_by?: string | null
          merged_by_email?: string | null
          merged_entity_snapshot?: NonNullable<Json>
          notes?: string | null
          quickbooks_resolution?: Json | null
          related_records_updated?: Json | null
          reversed_at?: string | null
          reversed_by?: string | null
          source_entity_id?: string
          source_entity_snapshot?: NonNullable<Json>
          target_entity_id?: string
          target_entity_snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      estimate_attachments: {
        Row: {
          created_at: string | null
          estimate_id: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          estimate_id: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string | null
          estimate_id?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "estimate_attachments_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_line_items: {
        Row: {
          created_at: string
          description: string
          estimate_id: string
          id: string
          is_taxable: boolean | null
          markup: number
          pricing_type: string | null
          product_id: string | null
          product_name: string | null
          quantity: number
          sort_order: number
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          estimate_id: string
          id?: string
          is_taxable?: boolean | null
          markup: number
          pricing_type?: string | null
          product_id?: string | null
          product_name?: string | null
          quantity: number
          sort_order?: number
          total: number
          unit_price: number
        }
        Update: {
          created_at?: string
          description?: string
          estimate_id?: string
          id?: string
          is_taxable?: boolean | null
          markup?: number
          pricing_type?: string | null
          product_id?: string | null
          product_name?: string | null
          quantity?: number
          sort_order?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "estimate_line_items_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      estimate_versions: {
        Row: {
          change_summary: string | null
          created_at: string
          created_by: string | null
          created_by_email: string | null
          estimate_id: string
          id: string
          snapshot: NonNullable<Json>
          version_number: number
        }
        ComputedFields: never
        Insert: {
          change_summary?: string | null
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          estimate_id: string
          id?: string
          snapshot: NonNullable<Json>
          version_number: number
        }
        Update: {
          change_summary?: string | null
          created_at?: string
          created_by?: string | null
          created_by_email?: string | null
          estimate_id?: string
          id?: string
          snapshot?: NonNullable<Json>
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "estimate_versions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimate_versions_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      estimates: {
        Row: {
          approval_token: string | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          customer_approved: boolean | null
          customer_id: string
          customer_name: string
          default_pricing_type: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          jobsite_address: string | null
          notes: string | null
          number: string
          project_id: string | null
          project_name: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["estimate_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          approval_token?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          customer_approved?: boolean | null
          customer_id: string
          customer_name: string
          default_pricing_type?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          jobsite_address?: string | null
          notes?: string | null
          number: string
          project_id?: string | null
          project_name?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["estimate_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at?: string
          valid_until: string
        }
        Update: {
          approval_token?: string | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          customer_approved?: boolean | null
          customer_id?: string
          customer_name?: string
          default_pricing_type?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          jobsite_address?: string | null
          notes?: string | null
          number?: string
          project_id?: string | null
          project_name?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["estimate_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "estimates_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "estimates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      event_asset_assignments: {
        Row: {
          asset_id: string
          bill_rate: number | null
          company_id: string | null
          created_at: string
          created_by: string
          end_at: string | null
          event_location_id: string
          id: string
          notes: string
          responsible_person_id: string | null
          start_at: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          bill_rate?: number | null
          company_id?: string | null
          created_at?: string
          created_by?: string
          end_at?: string | null
          event_location_id: string
          id?: string
          notes?: string
          responsible_person_id?: string | null
          start_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          asset_id?: string
          bill_rate?: number | null
          company_id?: string | null
          created_at?: string
          created_by?: string
          end_at?: string | null
          event_location_id?: string
          id?: string
          notes?: string
          responsible_person_id?: string | null
          start_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_asset_assignments_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_asset_assignments_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_asset_assignments_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_asset_assignments_responsible_person_id_event_locati_fkey"
            columns: ["responsible_person_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_company_personnel"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_asset_custody_history: {
        Row: {
          assignment_id: string
          created_at: string
          created_by: string
          ended_at: string | null
          event_location_id: string
          id: string
          person_id: string
          started_at: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          created_at?: string
          created_by?: string
          ended_at?: string | null
          event_location_id: string
          id?: string
          person_id: string
          started_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assignment_id?: string
          created_at?: string
          created_by?: string
          ended_at?: string | null
          event_location_id?: string
          id?: string
          person_id?: string
          started_at?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_asset_custody_history_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "event_asset_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_asset_custody_history_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_asset_custody_history_person_id_event_location_id_fkey"
            columns: ["person_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_company_personnel"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_bunk_assignments: {
        Row: {
          bunk_id: string
          checked_in_at: string
          checked_out_at: string | null
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          person_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bunk_id: string
          checked_in_at?: string
          checked_out_at?: string | null
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          person_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bunk_id?: string
          checked_in_at?: string
          checked_out_at?: string | null
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          person_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_bunk_assignments_bunk_id_event_location_id_fkey"
            columns: ["bunk_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_bunks"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_bunk_assignments_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_bunk_assignments_person_id_event_location_id_fkey"
            columns: ["person_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_company_personnel"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_bunks: {
        Row: {
          asset_id: string | null
          capacity: number
          code: string
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          placement_id: string | null
          retired: boolean
          room_number: number | null
          section: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          capacity?: number
          code: string
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          placement_id?: string | null
          retired?: boolean
          room_number?: number | null
          section?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          asset_id?: string | null
          capacity?: number
          code?: string
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          placement_id?: string | null
          retired?: boolean
          room_number?: number | null
          section?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_bunks_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_bunks_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_bunks_placement_id_fkey"
            columns: ["placement_id"]
            isOneToOne: false
            referencedRelation: "event_asset_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      event_companies: {
        Row: {
          created_at: string
          created_by: string
          customer_id: string | null
          event_location_id: string
          id: string
          name: string
          notes: string
          phone: string
          poc: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          event_location_id: string
          id?: string
          name: string
          notes?: string
          phone?: string
          poc?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          customer_id?: string | null
          event_location_id?: string
          id?: string
          name?: string
          notes?: string
          phone?: string
          poc?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_companies_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_companies_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_company_personnel: {
        Row: {
          badge_id: string
          company_id: string
          created_at: string
          created_by: string
          event_location_id: string
          first_name: string
          id: string
          last_name: string
          phone: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          badge_id?: string
          company_id: string
          created_at?: string
          created_by?: string
          event_location_id: string
          first_name: string
          id?: string
          last_name?: string
          phone?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          badge_id?: string
          company_id?: string
          created_at?: string
          created_by?: string
          event_location_id?: string
          first_name?: string
          id?: string
          last_name?: string
          phone?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_company_personnel_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_company_personnel_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_fuel_logs: {
        Row: {
          asset_id: string | null
          company_id: string | null
          created_at: string
          created_by: string
          event_location_id: string
          fuel_type: string
          gallons: number
          id: string
          logged_at: string
          logged_by: string
          note: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id: string
          fuel_type: string
          gallons: number
          id?: string
          logged_at?: string
          logged_by?: string
          note?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          asset_id?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id?: string
          fuel_type?: string
          gallons?: number
          id?: string
          logged_at?: string
          logged_by?: string
          note?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_fuel_logs_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_fuel_logs_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_fuel_logs_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_laundry: {
        Row: {
          checked_in_at: string
          checked_out_at: string | null
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          person_id: string
          tag: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          checked_in_at?: string
          checked_out_at?: string | null
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          person_id: string
          tag?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          checked_in_at?: string
          checked_out_at?: string | null
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          person_id?: string
          tag?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_laundry_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_laundry_person_id_event_location_id_fkey"
            columns: ["person_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_company_personnel"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_locations: {
        Row: {
          address: string
          billing_notes: string
          contract_reference: string
          created_at: string
          created_by: string
          customer_id: string | null
          customer_name: string
          id: string
          name: string
          notes: string
          poc_email: string
          poc_name: string
          poc_phone: string
          status: string
          timezone: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string
          billing_notes?: string
          contract_reference?: string
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string
          id?: string
          name: string
          notes?: string
          poc_email?: string
          poc_name?: string
          poc_phone?: string
          status?: string
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          address?: string
          billing_notes?: string
          contract_reference?: string
          created_at?: string
          created_by?: string
          customer_id?: string | null
          customer_name?: string
          id?: string
          name?: string
          notes?: string
          poc_email?: string
          poc_name?: string
          poc_phone?: string
          status?: string
          timezone?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_locations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      event_meal_scans: {
        Row: {
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          meal_type: string
          person_id: string
          scanned_at: string
          service_date: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          meal_type: string
          person_id: string
          scanned_at?: string
          service_date?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          meal_type?: string
          person_id?: string
          scanned_at?: string
          service_date?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_meal_scans_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_meal_scans_person_id_event_location_id_fkey"
            columns: ["person_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_company_personnel"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_sov_lines: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          internal_rate: number | null
          label: string
          sort_order: number
          source: string
          unit_description: string
          unit_type: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          internal_rate?: number | null
          label: string
          sort_order?: number
          source: string
          unit_description?: string
          unit_type: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          internal_rate?: number | null
          label?: string
          sort_order?: number
          source?: string
          unit_description?: string
          unit_type?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_sov_lines_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_sov_lines_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      event_sov_quantities: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string
          event_location_id: string
          id: string
          note: string
          quantity: number
          service_date: string
          sov_line_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id: string
          id?: string
          note?: string
          quantity: number
          service_date: string
          sov_line_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          event_location_id?: string
          id?: string
          note?: string
          quantity?: number
          service_date?: string
          sov_line_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_sov_quantities_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_sov_quantities_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_sov_quantities_sov_line_id_event_location_id_fkey"
            columns: ["sov_line_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_sov_lines"
            referencedColumns: ["id", "event_location_id"]
          },
        ]
      }
      event_task_orders: {
        Row: {
          company_id: string | null
          created_at: string
          created_by: string
          customer_ref: string | null
          details: Json | null
          document_url: string | null
          edit_note: string | null
          edited_at: string | null
          edited_by: string | null
          effective_date: string
          effective_time: string | null
          event_location_id: string
          id: string
          kind: string
          lines: NonNullable<Json>
          notes: string
          number: string
          travel_time: boolean | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          customer_ref?: string | null
          details?: Json | null
          document_url?: string | null
          edit_note?: string | null
          edited_at?: string | null
          edited_by?: string | null
          effective_date: string
          effective_time?: string | null
          event_location_id: string
          id?: string
          kind: string
          lines?: NonNullable<Json>
          notes?: string
          number: string
          travel_time?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          company_id?: string | null
          created_at?: string
          created_by?: string
          customer_ref?: string | null
          details?: Json | null
          document_url?: string | null
          edit_note?: string | null
          edited_at?: string | null
          edited_by?: string | null
          effective_date?: string
          effective_time?: string | null
          event_location_id?: string
          id?: string
          kind?: string
          lines?: NonNullable<Json>
          notes?: string
          number?: string
          travel_time?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_task_orders_company_id_event_location_id_fkey"
            columns: ["company_id", "event_location_id"]
            isOneToOne: false
            referencedRelation: "event_companies"
            referencedColumns: ["id", "event_location_id"]
          },
          {
            foreignKeyName: "event_task_orders_event_location_id_fkey"
            columns: ["event_location_id"]
            isOneToOne: false
            referencedRelation: "event_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      expense_categories: {
        Row: {
          category_type: Database["public"]["Enums"]["expense_category_type"]
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_type?: Database["public"]["Enums"]["expense_category_type"]
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          category_type?: Database["public"]["Enums"]["expense_category_type"]
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      geocode_logs: {
        Row: {
          address_input: string | null
          created_at: string | null
          error_message: string | null
          id: string
          lat: number | null
          lng: number | null
          record_id: string
          record_type: string
          success: boolean
        }
        ComputedFields: never
        Insert: {
          address_input?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          record_id: string
          record_type: string
          success: boolean
        }
        Update: {
          address_input?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          record_id?: string
          record_type?: string
          success?: boolean
        }
        Relationships: []
      }
      image_optimizations: {
        Row: {
          bucket_id: string
          object_path: string
          optimized_at: string
          optimized_bytes: number
          optimized_path: string | null
          original_bytes: number
          original_sha256: string
          thumbnail_bytes: number
          thumbnail_path: string | null
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          object_path: string
          optimized_at?: string
          optimized_bytes: number
          optimized_path?: string | null
          original_bytes: number
          original_sha256: string
          thumbnail_bytes?: number
          thumbnail_path?: string | null
        }
        Update: {
          bucket_id?: string
          object_path?: string
          optimized_at?: string
          optimized_bytes?: number
          optimized_path?: string | null
          original_bytes?: number
          original_sha256?: string
          thumbnail_bytes?: number
          thumbnail_path?: string | null
        }
        Relationships: []
      }
      insurance_claims: {
        Row: {
          adjuster_email: string | null
          adjuster_name: string | null
          adjuster_phone: string | null
          adjuster_visit_date: string | null
          approved_amount: number | null
          claim_number: string | null
          created_at: string
          customer_id: string
          damage_description: string | null
          date_of_loss: string
          deductible: number | null
          documents: Json | null
          filed_date: string | null
          has_adjuster: boolean | null
          id: string
          insurance_company: string
          notes: string | null
          policy_number: string | null
          project_id: string | null
          status: Database["public"]["Enums"]["claim_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adjuster_email?: string | null
          adjuster_name?: string | null
          adjuster_phone?: string | null
          adjuster_visit_date?: string | null
          approved_amount?: number | null
          claim_number?: string | null
          created_at?: string
          customer_id: string
          damage_description?: string | null
          date_of_loss: string
          deductible?: number | null
          documents?: Json | null
          filed_date?: string | null
          has_adjuster?: boolean | null
          id?: string
          insurance_company: string
          notes?: string | null
          policy_number?: string | null
          project_id?: string | null
          status?: Database["public"]["Enums"]["claim_status"]
          updated_at?: string
        }
        Update: {
          adjuster_email?: string | null
          adjuster_name?: string | null
          adjuster_phone?: string | null
          adjuster_visit_date?: string | null
          approved_amount?: number | null
          claim_number?: string | null
          created_at?: string
          customer_id?: string
          damage_description?: string | null
          date_of_loss?: string
          deductible?: number | null
          documents?: Json | null
          filed_date?: string | null
          has_adjuster?: boolean | null
          id?: string
          insurance_company?: string
          notes?: string | null
          policy_number?: string | null
          project_id?: string | null
          status?: Database["public"]["Enums"]["claim_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "insurance_claims_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insurance_claims_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_settings: {
        Row: {
          created_at: string | null
          id: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          setting_key: string
          setting_value?: NonNullable<Json>
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string | null
        }
        Relationships: []
      }
      invitation_activity_log: {
        Row: {
          action: string
          created_at: string
          id: string
          invitation_id: string
          metadata: Json | null
          performed_by: string | null
          performed_by_email: string | null
          target_email: string
          target_role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: string
          invitation_id: string
          metadata?: Json | null
          performed_by?: string | null
          performed_by_email?: string | null
          target_email: string
          target_role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          invitation_id?: string
          metadata?: Json | null
          performed_by?: string | null
          performed_by_email?: string | null
          target_email?: string
          target_role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: [
          {
            foreignKeyName: "invitation_activity_log_invitation_id_fkey"
            columns: ["invitation_id"]
            isOneToOne: false
            referencedRelation: "invitations"
            referencedColumns: ["id"]
          },
        ]
      }
      invitations: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          personnel_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          status: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          personnel_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          status?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          personnel_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          status?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invitations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_attachments: {
        Row: {
          created_at: string | null
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          invoice_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          invoice_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string | null
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          invoice_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_attachments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_line_items: {
        Row: {
          created_at: string
          description: string
          display_order: number | null
          id: string
          invoice_id: string
          jo_line_item_id: string | null
          markup: number
          product_id: string | null
          product_name: string | null
          quantity: number
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          display_order?: number | null
          id?: string
          invoice_id: string
          jo_line_item_id?: string | null
          markup?: number
          product_id?: string | null
          product_name?: string | null
          quantity: number
          total: number
          unit_price: number
        }
        Update: {
          created_at?: string
          description?: string
          display_order?: number | null
          id?: string
          invoice_id?: string
          jo_line_item_id?: string | null
          markup?: number
          product_id?: string | null
          product_name?: string | null
          quantity?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_line_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_jo_line_item_id_fkey"
            columns: ["jo_line_item_id"]
            isOneToOne: false
            referencedRelation: "job_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_payment_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          payment_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          payment_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          payment_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payment_attachments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "invoice_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_payments: {
        Row: {
          amount: number
          created_at: string | null
          created_by: string | null
          id: string
          invoice_id: string
          notes: string | null
          payment_date: string
          payment_method: string
          quickbooks_payment_id: string | null
          reference_number: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string | null
          created_by?: string | null
          id?: string
          invoice_id: string
          notes?: string | null
          payment_date?: string
          payment_method?: string
          quickbooks_payment_id?: string | null
          reference_number?: string | null
        }
        Update: {
          amount?: number
          created_at?: string | null
          created_by?: string | null
          id?: string
          invoice_id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string
          quickbooks_payment_id?: string | null
          reference_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          change_order_id: string | null
          created_at: string
          customer_id: string
          customer_name: string
          customer_po: string | null
          deleted_at: string | null
          deleted_by: string | null
          due_date: string
          estimate_id: string | null
          id: string
          job_order_id: string | null
          job_order_number: string | null
          notes: string | null
          number: string
          paid_amount: number
          paid_date: string | null
          project_id: string | null
          project_name: string | null
          remaining_amount: number
          status: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          tm_ticket_id: string | null
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          change_order_id?: string | null
          created_at?: string
          customer_id: string
          customer_name: string
          customer_po?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          due_date: string
          estimate_id?: string | null
          id?: string
          job_order_id?: string | null
          job_order_number?: string | null
          notes?: string | null
          number: string
          paid_amount?: number
          paid_date?: string | null
          project_id?: string | null
          project_name?: string | null
          remaining_amount?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          tm_ticket_id?: string | null
          total: number
          updated_at?: string
        }
        Update: {
          change_order_id?: string | null
          created_at?: string
          customer_id?: string
          customer_name?: string
          customer_po?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string
          estimate_id?: string | null
          id?: string
          job_order_id?: string | null
          job_order_number?: string | null
          notes?: string | null
          number?: string
          paid_amount?: number
          paid_date?: string | null
          project_id?: string | null
          project_name?: string | null
          remaining_amount?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          tm_ticket_id?: string | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "invoices_change_order_id_fkey"
            columns: ["change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_job_order_id_fkey"
            columns: ["job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_tm_ticket_id_fkey"
            columns: ["tm_ticket_id"]
            isOneToOne: false
            referencedRelation: "tm_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      job_order_line_items: {
        Row: {
          billed_quantity: number | null
          created_at: string
          description: string
          id: string
          invoiced_quantity: number | null
          is_taxable: boolean | null
          job_order_id: string
          markup: number
          product_id: string | null
          product_name: string | null
          quantity: number
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          billed_quantity?: number | null
          created_at?: string
          description: string
          id?: string
          invoiced_quantity?: number | null
          is_taxable?: boolean | null
          job_order_id: string
          markup: number
          product_id?: string | null
          product_name?: string | null
          quantity: number
          total: number
          unit_price: number
        }
        Update: {
          billed_quantity?: number | null
          created_at?: string
          description?: string
          id?: string
          invoiced_quantity?: number | null
          is_taxable?: boolean | null
          job_order_id?: string
          markup?: number
          product_id?: string | null
          product_name?: string | null
          quantity?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "job_order_line_items_job_order_id_fkey"
            columns: ["job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_order_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      job_orders: {
        Row: {
          completion_date: string | null
          created_at: string
          customer_id: string
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          estimate_id: string | null
          id: string
          invoiced_amount: number
          number: string
          project_id: string
          project_name: string
          remaining_amount: number
          start_date: string
          status: Database["public"]["Enums"]["job_order_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completion_date?: string | null
          created_at?: string
          customer_id: string
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          estimate_id?: string | null
          id?: string
          invoiced_amount?: number
          number: string
          project_id: string
          project_name: string
          remaining_amount: number
          start_date: string
          status?: Database["public"]["Enums"]["job_order_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at?: string
        }
        Update: {
          completion_date?: string | null
          created_at?: string
          customer_id?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          estimate_id?: string | null
          id?: string
          invoiced_amount?: number
          number?: string
          project_id?: string
          project_name?: string
          remaining_amount?: number
          start_date?: string
          status?: Database["public"]["Enums"]["job_order_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_orders_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: false
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      job_postings: {
        Row: {
          created_at: string
          form_template_id: string | null
          id: string
          is_open: boolean
          public_token: string
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          form_template_id?: string | null
          id?: string
          is_open?: boolean
          public_token?: string
          task_order_id: string
        }
        Update: {
          created_at?: string
          form_template_id?: string | null
          id?: string
          is_open?: boolean
          public_token?: string
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_postings_form_template_id_fkey"
            columns: ["form_template_id"]
            isOneToOne: false
            referencedRelation: "application_form_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_postings_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "project_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      kiosk_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          label: string | null
          location_id: string
          mode: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          label?: string | null
          location_id: string
          mode?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          label?: string | null
          location_id?: string
          mode?: string
        }
        Relationships: [
          {
            foreignKeyName: "kiosk_tokens_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      link_codes: {
        Row: {
          attempts: number
          code_hash: string
          contact: string
          contact_type: string
          created_at: string
          expires_at: string
          id: string
          link_hash: string
          link_kind: string
          send_status: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          contact: string
          contact_type: string
          created_at?: string
          expires_at?: string
          id?: string
          link_hash: string
          link_kind: string
          send_status?: string
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          contact?: string
          contact_type?: string
          created_at?: string
          expires_at?: string
          id?: string
          link_hash?: string
          link_kind?: string
          send_status?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      link_devices: {
        Row: {
          contact: string
          contact_type: string
          created_at: string
          expires_at: string
          id: string
          last_used_at: string | null
          link_kind: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          contact: string
          contact_type: string
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          link_kind: string
          token_hash: string
        }
        Update: {
          contact?: string
          contact_type?: string
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          link_kind?: string
          token_hash?: string
        }
        Relationships: []
      }
      location_assignment_roles: {
        Row: {
          assignment_id: string
          created_at: string
          effective_from: string
          id: string
          role_label: string | null
          set_by: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_id: string
          created_at?: string
          effective_from: string
          id?: string
          role_label?: string | null
          set_by?: string | null
        }
        Update: {
          assignment_id?: string
          created_at?: string
          effective_from?: string
          id?: string
          role_label?: string | null
          set_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_assignment_roles_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
        ]
      }
      location_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          commute_declined_at: string | null
          commute_minutes: number | null
          commute_updated_at: string | null
          created_at: string
          id: string
          location_id: string
          mission_day: string | null
          mission_note: string | null
          personnel_id: string
          quiet_text_override: boolean
          quiet_text_override_at: string | null
          quiet_text_override_by: string | null
          report_date: string | null
          role_label: string | null
          shift_choice: string | null
          source_application_id: string | null
          status: string
          unassigned_at: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          commute_declined_at?: string | null
          commute_minutes?: number | null
          commute_updated_at?: string | null
          created_at?: string
          id?: string
          location_id: string
          mission_day?: string | null
          mission_note?: string | null
          personnel_id: string
          quiet_text_override?: boolean
          quiet_text_override_at?: string | null
          quiet_text_override_by?: string | null
          report_date?: string | null
          role_label?: string | null
          shift_choice?: string | null
          source_application_id?: string | null
          status?: string
          unassigned_at?: string | null
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          commute_declined_at?: string | null
          commute_minutes?: number | null
          commute_updated_at?: string | null
          created_at?: string
          id?: string
          location_id?: string
          mission_day?: string | null
          mission_note?: string | null
          personnel_id?: string
          quiet_text_override?: boolean
          quiet_text_override_at?: string | null
          quiet_text_override_by?: string | null
          report_date?: string | null
          role_label?: string | null
          shift_choice?: string | null
          source_application_id?: string | null
          status?: string
          unassigned_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_assignments_source_application_id_fkey"
            columns: ["source_application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
        ]
      }
      location_attendance: {
        Row: {
          att_date: string
          created_at: string
          crew_id: string | null
          hours: number | null
          id: string
          location_id: string
          marked_by: string | null
          personnel_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          att_date: string
          created_at?: string
          crew_id?: string | null
          hours?: number | null
          id?: string
          location_id: string
          marked_by?: string | null
          personnel_id: string
          status?: string
        }
        Update: {
          att_date?: string
          created_at?: string
          crew_id?: string | null
          hours?: number | null
          id?: string
          location_id?: string
          marked_by?: string | null
          personnel_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_attendance_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_attendance_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_attendance_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_attendance_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      location_day_expected: {
        Row: {
          created_at: string
          day: string
          id: string
          location_id: string
          operators: number
          source: string | null
          supervisors: number
          technicians: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          id?: string
          location_id: string
          operators?: number
          source?: string | null
          supervisors?: number
          technicians?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          location_id?: string
          operators?: number
          source?: string | null
          supervisors?: number
          technicians?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_day_expected_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_day_resolutions: {
        Row: {
          created_at: string
          created_by: string | null
          day: string
          id: string
          location_id: string
          note: string | null
          personnel_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          day: string
          id?: string
          location_id: string
          note?: string | null
          personnel_id: string
          reason: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day?: string
          id?: string
          location_id?: string
          note?: string | null
          personnel_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_day_resolutions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_day_resolutions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_day_resolutions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      location_requests: {
        Row: {
          acted_at: string | null
          acted_by: string | null
          created_at: string
          created_by: string | null
          id: string
          kind: string
          label: string | null
          location_id: string
          note: string | null
          qty: number
          status: string
        }
        ComputedFields: never
        Insert: {
          acted_at?: string | null
          acted_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          label?: string | null
          location_id: string
          note?: string | null
          qty?: number
          status?: string
        }
        Update: {
          acted_at?: string | null
          acted_by?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          label?: string | null
          location_id?: string
          note?: string | null
          qty?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_requests_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_requirements: {
        Row: {
          bill_rate: number | null
          created_at: string
          headcount_needed: number
          id: string
          location_id: string
          notes: string | null
          role_label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bill_rate?: number | null
          created_at?: string
          headcount_needed?: number
          id?: string
          location_id: string
          notes?: string | null
          role_label: string
          updated_at?: string
        }
        Update: {
          bill_rate?: number | null
          created_at?: string
          headcount_needed?: number
          id?: string
          location_id?: string
          notes?: string | null
          role_label?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_requirements_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_service_log: {
        Row: {
          created_at: string
          id: string
          location_id: string
          marked_by: string | null
          notes: string | null
          service_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          location_id: string
          marked_by?: string | null
          notes?: string | null
          service_date: string
        }
        Update: {
          created_at?: string
          id?: string
          location_id?: string
          marked_by?: string | null
          notes?: string | null
          service_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_service_log_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_task_order_lines: {
        Row: {
          id: string
          label: string
          line_kind: string
          qty_delta: number
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          line_kind: string
          qty_delta: number
          task_order_id: string
        }
        Update: {
          id?: string
          label?: string
          line_kind?: string
          qty_delta?: number
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_task_order_lines_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "location_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      location_task_orders: {
        Row: {
          created_at: string
          created_by: string | null
          created_via: string
          customer_ref: string | null
          details: Json | null
          document_id: string | null
          edit_note: string | null
          edited_at: string | null
          edited_by: string | null
          effective_date: string
          effective_time: string | null
          id: string
          kind: string
          location_id: string
          notes: string | null
          status: string
          submitted_by_name: string | null
          to_number: string
          travel_time: boolean | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_via?: string
          customer_ref?: string | null
          details?: Json | null
          document_id?: string | null
          edit_note?: string | null
          edited_at?: string | null
          edited_by?: string | null
          effective_date?: string
          effective_time?: string | null
          id?: string
          kind: string
          location_id: string
          notes?: string | null
          status?: string
          submitted_by_name?: string | null
          to_number: string
          travel_time?: boolean | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_via?: string
          customer_ref?: string | null
          details?: Json | null
          document_id?: string | null
          edit_note?: string | null
          edited_at?: string | null
          edited_by?: string | null
          effective_date?: string
          effective_time?: string | null
          id?: string
          kind?: string
          location_id?: string
          notes?: string | null
          status?: string
          submitted_by_name?: string | null
          to_number?: string
          travel_time?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "location_task_orders_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "project_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_task_orders_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_to_allocations: {
        Row: {
          asset_assignment_id: string | null
          created_at: string
          created_by: string | null
          effective_from: string
          effective_until: string | null
          id: string
          label: string
          line_kind: string
          personnel_id: string | null
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          asset_assignment_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from: string
          effective_until?: string | null
          id?: string
          label: string
          line_kind: string
          personnel_id?: string | null
          task_order_id: string
        }
        Update: {
          asset_assignment_id?: string | null
          created_at?: string
          created_by?: string | null
          effective_from?: string
          effective_until?: string | null
          id?: string
          label?: string
          line_kind?: string
          personnel_id?: string | null
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_to_allocations_asset_assignment_id_fkey"
            columns: ["asset_assignment_id"]
            isOneToOne: false
            referencedRelation: "asset_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_to_allocations_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "location_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      location_to_sheet_entries: {
        Row: {
          created_by: string | null
          id: string
          in_at: string
          out_at: string
          personnel_id: string
          role_label: string
          sheet_id: string
          signature_url: string
          signed_at: string
          visit_personnel_id: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          id?: string
          in_at: string
          out_at: string
          personnel_id: string
          role_label: string
          sheet_id: string
          signature_url: string
          signed_at?: string
          visit_personnel_id?: string | null
          voided_at?: string | null
        }
        Update: {
          created_by?: string | null
          id?: string
          in_at?: string
          out_at?: string
          personnel_id?: string
          role_label?: string
          sheet_id?: string
          signature_url?: string
          signed_at?: string
          visit_personnel_id?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_to_sheet_entries_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "location_to_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_to_sheet_entries_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_personnel_id"]
          },
          {
            foreignKeyName: "location_to_sheet_entries_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: false
            referencedRelation: "visit_personnel"
            referencedColumns: ["id"]
          },
        ]
      }
      location_to_sheets: {
        Row: {
          created_at: string
          id: string
          kind: string
          required_counts: NonNullable<Json>
          task_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          required_counts: NonNullable<Json>
          task_order_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          required_counts?: NonNullable<Json>
          task_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_to_sheets_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "location_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      location_to_terms: {
        Row: {
          housing_enabled: boolean
          housing_rate: number
          line_rates: NonNullable<Json>
          mobe_approved: boolean
          mobe_cap: number | null
          mobe_terms: string | null
          per_diem_enabled: boolean
          per_diem_rate: number
          task_order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          housing_enabled?: boolean
          housing_rate?: number
          line_rates?: NonNullable<Json>
          mobe_approved?: boolean
          mobe_cap?: number | null
          mobe_terms?: string | null
          per_diem_enabled?: boolean
          per_diem_rate?: number
          task_order_id: string
          updated_at?: string
        }
        Update: {
          housing_enabled?: boolean
          housing_rate?: number
          line_rates?: NonNullable<Json>
          mobe_approved?: boolean
          mobe_cap?: number | null
          mobe_terms?: string | null
          per_diem_enabled?: boolean
          per_diem_rate?: number
          task_order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_to_terms_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: true
            referencedRelation: "location_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      location_visits: {
        Row: {
          auto_closed: boolean
          check_in_at: string
          check_in_lat: number | null
          check_in_lng: number | null
          check_out_at: string | null
          check_out_lat: number | null
          check_out_lng: number | null
          created_at: string
          created_by: string | null
          crew_id: string | null
          id: string
          location_id: string
          needs_review: boolean
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          auto_closed?: boolean
          check_in_at?: string
          check_in_lat?: number | null
          check_in_lng?: number | null
          check_out_at?: string | null
          check_out_lat?: number | null
          check_out_lng?: number | null
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          id?: string
          location_id: string
          needs_review?: boolean
          notes?: string | null
        }
        Update: {
          auto_closed?: boolean
          check_in_at?: string
          check_in_lat?: number | null
          check_in_lng?: number | null
          check_out_at?: string | null
          check_out_lat?: number | null
          check_out_lng?: number | null
          created_at?: string
          created_by?: string | null
          crew_id?: string | null
          id?: string
          location_id?: string
          needs_review?: boolean
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "location_visits_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_visits_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locked_period_violations: {
        Row: {
          action: string
          attempted_date: string
          blocked: boolean | null
          created_at: string | null
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          locked_period_date: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          attempted_date: string
          blocked?: boolean | null
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          locked_period_date: string
          user_id?: string | null
        }
        Update: {
          action?: string
          attempted_date?: string
          blocked?: boolean | null
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          locked_period_date?: string
          user_id?: string | null
        }
        Relationships: []
      }
      message_templates: {
        Row: {
          category: string
          content_en: string | null
          content_es: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content_en?: string | null
          content_es?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          category?: string
          content_en?: string | null
          content_es?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      messages: {
        Row: {
          content: string
          created_at: string | null
          direction: string | null
          error_message: string | null
          external_id: string | null
          has_response: boolean | null
          id: string
          message_type: string
          parent_message_id: string | null
          payload: Json | null
          recipient_id: string
          recipient_name: string
          recipient_phone: string
          recipient_type: string
          response_content: string | null
          response_received_at: string | null
          sent_at: string | null
          sent_by: string | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string | null
          direction?: string | null
          error_message?: string | null
          external_id?: string | null
          has_response?: boolean | null
          id?: string
          message_type?: string
          parent_message_id?: string | null
          payload?: Json | null
          recipient_id: string
          recipient_name: string
          recipient_phone: string
          recipient_type: string
          response_content?: string | null
          response_received_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          content?: string
          created_at?: string | null
          direction?: string | null
          error_message?: string | null
          external_id?: string | null
          has_response?: boolean | null
          id?: string
          message_type?: string
          parent_message_id?: string | null
          payload?: Json | null
          recipient_id?: string
          recipient_name?: string
          recipient_phone?: string
          recipient_type?: string
          response_content?: string | null
          response_received_at?: string | null
          sent_at?: string | null
          sent_by?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "messages_parent_message_id_fkey"
            columns: ["parent_message_id"]
            isOneToOne: false
            referencedRelation: "messages"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          completion_percentage: number
          created_at: string
          description: string | null
          due_date: string
          id: string
          project_id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completion_percentage?: number
          created_at?: string
          description?: string | null
          due_date: string
          id?: string
          project_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          completion_percentage?: number
          created_at?: string
          description?: string | null
          due_date?: string
          id?: string
          project_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "milestones_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          co_submitted_for_approval: boolean | null
          created_at: string | null
          event_accepted: boolean | null
          event_cancelled: boolean | null
          event_expired: boolean | null
          event_reminder_sent: boolean | null
          event_resent: boolean | null
          event_sent: boolean | null
          id: string
          notification_browser: boolean | null
          notification_sound: boolean | null
          notification_toast: boolean | null
          personnel_registration_pending: boolean | null
          po_approved: boolean | null
          po_rejected: boolean | null
          po_sent: boolean | null
          po_status_changed: boolean | null
          po_submitted_for_approval: boolean | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          co_submitted_for_approval?: boolean | null
          created_at?: string | null
          event_accepted?: boolean | null
          event_cancelled?: boolean | null
          event_expired?: boolean | null
          event_reminder_sent?: boolean | null
          event_resent?: boolean | null
          event_sent?: boolean | null
          id?: string
          notification_browser?: boolean | null
          notification_sound?: boolean | null
          notification_toast?: boolean | null
          personnel_registration_pending?: boolean | null
          po_approved?: boolean | null
          po_rejected?: boolean | null
          po_sent?: boolean | null
          po_status_changed?: boolean | null
          po_submitted_for_approval?: boolean | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          co_submitted_for_approval?: boolean | null
          created_at?: string | null
          event_accepted?: boolean | null
          event_cancelled?: boolean | null
          event_expired?: boolean | null
          event_reminder_sent?: boolean | null
          event_resent?: boolean | null
          event_sent?: boolean | null
          id?: string
          notification_browser?: boolean | null
          notification_sound?: boolean | null
          notification_toast?: boolean | null
          personnel_registration_pending?: boolean | null
          po_approved?: boolean | null
          po_rejected?: boolean | null
          po_sent?: boolean | null
          po_status_changed?: boolean | null
          po_submitted_for_approval?: boolean | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_code_failures: {
        Row: {
          contact_type: string | null
          created_at: string
          detail: string | null
          id: string
          notified_at: string | null
          personnel_id: string | null
          reason: string
          step: number | null
        }
        ComputedFields: never
        Insert: {
          contact_type?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          notified_at?: string | null
          personnel_id?: string | null
          reason: string
          step?: number | null
        }
        Update: {
          contact_type?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          notified_at?: string | null
          personnel_id?: string | null
          reason?: string
          step?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_code_failures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_code_failures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_delivery_alert_keys: {
        Row: {
          created_at: string
          delivery_id: string | null
          event_key: string
          token_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivery_id?: string | null
          event_key: string
          token_id?: string | null
        }
        Update: {
          created_at?: string
          delivery_id?: string | null
          event_key?: string
          token_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_delivery_alert_keys_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "onboarding_email_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_delivery_alert_keys_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "personnel_onboarding_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_drafts: {
        Row: {
          answers: NonNullable<Json>
          bank_account_encrypted: string | null
          bank_account_last4: string | null
          bank_routing_encrypted: string | null
          bank_routing_last4: string | null
          created_at: string
          dd_signature: string | null
          dd_signed_at: string | null
          dob_encrypted: string | null
          ein_encrypted: string | null
          ein_last4: string | null
          ica_signature: string | null
          ica_signed_at: string | null
          itin_encrypted: string | null
          itin_last4: string | null
          personnel_id: string
          ssn_encrypted: string | null
          ssn_last4: string | null
          step: number
          token_id: string | null
          updated_at: string
          w9_signature: string | null
          w9_signed_at: string | null
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          bank_account_encrypted?: string | null
          bank_account_last4?: string | null
          bank_routing_encrypted?: string | null
          bank_routing_last4?: string | null
          created_at?: string
          dd_signature?: string | null
          dd_signed_at?: string | null
          dob_encrypted?: string | null
          ein_encrypted?: string | null
          ein_last4?: string | null
          ica_signature?: string | null
          ica_signed_at?: string | null
          itin_encrypted?: string | null
          itin_last4?: string | null
          personnel_id: string
          ssn_encrypted?: string | null
          ssn_last4?: string | null
          step?: number
          token_id?: string | null
          updated_at?: string
          w9_signature?: string | null
          w9_signed_at?: string | null
        }
        Update: {
          answers?: NonNullable<Json>
          bank_account_encrypted?: string | null
          bank_account_last4?: string | null
          bank_routing_encrypted?: string | null
          bank_routing_last4?: string | null
          created_at?: string
          dd_signature?: string | null
          dd_signed_at?: string | null
          dob_encrypted?: string | null
          ein_encrypted?: string | null
          ein_last4?: string | null
          ica_signature?: string | null
          ica_signed_at?: string | null
          itin_encrypted?: string | null
          itin_last4?: string | null
          personnel_id?: string
          ssn_encrypted?: string | null
          ssn_last4?: string | null
          step?: number
          token_id?: string | null
          updated_at?: string
          w9_signature?: string | null
          w9_signed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_drafts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_drafts_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_drafts_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "personnel_onboarding_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_email_deliveries: {
        Row: {
          checked_at: string | null
          final_status: string | null
          id: string
          invite_id: string | null
          last_event: string | null
          personnel_id: string | null
          resend_id: string
          sent_at: string
          token_id: string | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          final_status?: string | null
          id?: string
          invite_id?: string | null
          last_event?: string | null
          personnel_id?: string | null
          resend_id: string
          sent_at?: string
          token_id?: string | null
        }
        Update: {
          checked_at?: string | null
          final_status?: string | null
          id?: string
          invite_id?: string | null
          last_event?: string | null
          personnel_id?: string | null
          resend_id?: string
          sent_at?: string
          token_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_email_deliveries_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "personnel_registration_invites"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_email_deliveries_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_email_deliveries_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboarding_email_deliveries_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "personnel_onboarding_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel: {
        Row: {
          address: string | null
          alt_email: string | null
          alt_phone: string | null
          applicant_id: string | null
          background_consent_at: string | null
          background_consent_version: string | null
          bank_account_last4: string | null
          bank_account_number: string | null
          bank_account_number_encrypted: string | null
          bank_account_type: string | null
          bank_name: string | null
          bank_routing_number: string | null
          bank_routing_number_encrypted: string | null
          banking_info_updated_at: string | null
          banking_info_updated_by: string | null
          bench_note: string | null
          bench_rank: number | null
          bill_rate: number | null
          biometric_consent_at: string | null
          biometric_consent_version: string | null
          boot_size: string | null
          citizenship_status: string | null
          city: string | null
          contact_confirm_requested_at: string | null
          contact_confirmed_at: string | null
          created_at: string | null
          date_of_birth: string | null
          deleted_at: string | null
          deleted_by: string | null
          direct_deposit_signature: string | null
          direct_deposit_signed_at: string | null
          email: string
          email_bounced_at: string | null
          email_opted_out_at: string | null
          email_verified_at: string | null
          email_verified_source: string | null
          employer_customer_id: string | null
          everify_case_number: string | null
          everify_expiry: string | null
          everify_status: Database["public"]["Enums"]["everify_status"] | null
          everify_verified_at: string | null
          first_name: string
          gear_updated_at: string | null
          gender: string | null
          geocode_source: string | null
          geocoded_at: string | null
          home_lat: number | null
          home_lng: number | null
          hourly_rate: number | null
          i9_completed_at: string | null
          ica_signature: string | null
          ica_signed_at: string | null
          id: string
          id_document_url: string | null
          immigration_status: string | null
          is_geocodable: boolean | null
          itin: string | null
          itin_encrypted: string | null
          last_name: string
          linked_vendor_id: string | null
          map_app: string | null
          merge_reason: string | null
          merged_at: string | null
          merged_by: string | null
          merged_into_id: string | null
          non_billable: boolean
          notes: string | null
          on_bench: boolean
          onboarding_completed_at: string | null
          onboarding_status: string | null
          own_ppe: string[]
          pants_length: string | null
          pants_waist: string | null
          pay_rate: number | null
          personnel_number: string
          phone: string | null
          phone_confirmed_at: string | null
          phone_verified_at: string | null
          phone_verified_source: string | null
          photo_consent_at: string | null
          photo_consent_version: string | null
          photo_url: string | null
          portal_required: boolean | null
          rating: number | null
          referral_code: string | null
          shirt_size: string | null
          sms_consent_at: string | null
          sms_consent_requested_at: string | null
          sms_consent_version: string | null
          sms_opted_out: boolean
          ssn_encrypted: string | null
          ssn_full: string | null
          ssn_last_four: string | null
          state: string | null
          status: Database["public"]["Enums"]["personnel_status"] | null
          tax_business_name: string | null
          tax_classification: string | null
          tax_ein: string | null
          terms_accepted_at: string | null
          terms_version: string | null
          travel_consent_version: string | null
          travel_tracking: boolean
          travel_tracking_at: string | null
          updated_at: string | null
          user_id: string | null
          vendor_id: string | null
          w9_certification: boolean | null
          w9_signature: string | null
          w9_signed_at: string | null
          work_auth_expiry: string | null
          work_authorization_status: string | null
          work_authorization_type:
            | Database["public"]["Enums"]["work_auth_type"]
            | null
          worker_text_exempt: boolean
          zip: string | null
          _personnel_merge_card: Json | null
        }
        ComputedFields: "_personnel_merge_card"
        Insert: {
          address?: string | null
          alt_email?: string | null
          alt_phone?: string | null
          applicant_id?: string | null
          background_consent_at?: string | null
          background_consent_version?: string | null
          bank_account_last4?: string | null
          bank_account_number?: string | null
          bank_account_number_encrypted?: string | null
          bank_account_type?: string | null
          bank_name?: string | null
          bank_routing_number?: string | null
          bank_routing_number_encrypted?: string | null
          banking_info_updated_at?: string | null
          banking_info_updated_by?: string | null
          bench_note?: string | null
          bench_rank?: number | null
          bill_rate?: number | null
          biometric_consent_at?: string | null
          biometric_consent_version?: string | null
          boot_size?: string | null
          citizenship_status?: string | null
          city?: string | null
          contact_confirm_requested_at?: string | null
          contact_confirmed_at?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direct_deposit_signature?: string | null
          direct_deposit_signed_at?: string | null
          email: string
          email_bounced_at?: string | null
          email_opted_out_at?: string | null
          email_verified_at?: string | null
          email_verified_source?: string | null
          employer_customer_id?: string | null
          everify_case_number?: string | null
          everify_expiry?: string | null
          everify_status?: Database["public"]["Enums"]["everify_status"] | null
          everify_verified_at?: string | null
          first_name: string
          gear_updated_at?: string | null
          gender?: string | null
          geocode_source?: string | null
          geocoded_at?: string | null
          home_lat?: number | null
          home_lng?: number | null
          hourly_rate?: number | null
          i9_completed_at?: string | null
          ica_signature?: string | null
          ica_signed_at?: string | null
          id?: string
          id_document_url?: string | null
          immigration_status?: string | null
          is_geocodable?: boolean | null
          itin?: string | null
          itin_encrypted?: string | null
          last_name: string
          linked_vendor_id?: string | null
          map_app?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          non_billable?: boolean
          notes?: string | null
          on_bench?: boolean
          onboarding_completed_at?: string | null
          onboarding_status?: string | null
          own_ppe?: string[]
          pants_length?: string | null
          pants_waist?: string | null
          pay_rate?: number | null
          personnel_number: string
          phone?: string | null
          phone_confirmed_at?: string | null
          phone_verified_at?: string | null
          phone_verified_source?: string | null
          photo_consent_at?: string | null
          photo_consent_version?: string | null
          photo_url?: string | null
          portal_required?: boolean | null
          rating?: number | null
          referral_code?: string | null
          shirt_size?: string | null
          sms_consent_at?: string | null
          sms_consent_requested_at?: string | null
          sms_consent_version?: string | null
          sms_opted_out?: boolean
          ssn_encrypted?: string | null
          ssn_full?: string | null
          ssn_last_four?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["personnel_status"] | null
          tax_business_name?: string | null
          tax_classification?: string | null
          tax_ein?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          travel_consent_version?: string | null
          travel_tracking?: boolean
          travel_tracking_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          vendor_id?: string | null
          w9_certification?: boolean | null
          w9_signature?: string | null
          w9_signed_at?: string | null
          work_auth_expiry?: string | null
          work_authorization_status?: string | null
          work_authorization_type?:
            | Database["public"]["Enums"]["work_auth_type"]
            | null
          worker_text_exempt?: boolean
          zip?: string | null
        }
        Update: {
          address?: string | null
          alt_email?: string | null
          alt_phone?: string | null
          applicant_id?: string | null
          background_consent_at?: string | null
          background_consent_version?: string | null
          bank_account_last4?: string | null
          bank_account_number?: string | null
          bank_account_number_encrypted?: string | null
          bank_account_type?: string | null
          bank_name?: string | null
          bank_routing_number?: string | null
          bank_routing_number_encrypted?: string | null
          banking_info_updated_at?: string | null
          banking_info_updated_by?: string | null
          bench_note?: string | null
          bench_rank?: number | null
          bill_rate?: number | null
          biometric_consent_at?: string | null
          biometric_consent_version?: string | null
          boot_size?: string | null
          citizenship_status?: string | null
          city?: string | null
          contact_confirm_requested_at?: string | null
          contact_confirmed_at?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          direct_deposit_signature?: string | null
          direct_deposit_signed_at?: string | null
          email?: string
          email_bounced_at?: string | null
          email_opted_out_at?: string | null
          email_verified_at?: string | null
          email_verified_source?: string | null
          employer_customer_id?: string | null
          everify_case_number?: string | null
          everify_expiry?: string | null
          everify_status?: Database["public"]["Enums"]["everify_status"] | null
          everify_verified_at?: string | null
          first_name?: string
          gear_updated_at?: string | null
          gender?: string | null
          geocode_source?: string | null
          geocoded_at?: string | null
          home_lat?: number | null
          home_lng?: number | null
          hourly_rate?: number | null
          i9_completed_at?: string | null
          ica_signature?: string | null
          ica_signed_at?: string | null
          id?: string
          id_document_url?: string | null
          immigration_status?: string | null
          is_geocodable?: boolean | null
          itin?: string | null
          itin_encrypted?: string | null
          last_name?: string
          linked_vendor_id?: string | null
          map_app?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          non_billable?: boolean
          notes?: string | null
          on_bench?: boolean
          onboarding_completed_at?: string | null
          onboarding_status?: string | null
          own_ppe?: string[]
          pants_length?: string | null
          pants_waist?: string | null
          pay_rate?: number | null
          personnel_number?: string
          phone?: string | null
          phone_confirmed_at?: string | null
          phone_verified_at?: string | null
          phone_verified_source?: string | null
          photo_consent_at?: string | null
          photo_consent_version?: string | null
          photo_url?: string | null
          portal_required?: boolean | null
          rating?: number | null
          referral_code?: string | null
          shirt_size?: string | null
          sms_consent_at?: string | null
          sms_consent_requested_at?: string | null
          sms_consent_version?: string | null
          sms_opted_out?: boolean
          ssn_encrypted?: string | null
          ssn_full?: string | null
          ssn_last_four?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["personnel_status"] | null
          tax_business_name?: string | null
          tax_classification?: string | null
          tax_ein?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
          travel_consent_version?: string | null
          travel_tracking?: boolean
          travel_tracking_at?: string | null
          updated_at?: string | null
          user_id?: string | null
          vendor_id?: string | null
          w9_certification?: boolean | null
          w9_signature?: string | null
          w9_signed_at?: string | null
          work_auth_expiry?: string | null
          work_authorization_status?: string | null
          work_authorization_type?:
            | Database["public"]["Enums"]["work_auth_type"]
            | null
          worker_text_exempt?: boolean
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_employer_customer_id_fkey"
            columns: ["employer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_linked_vendor_id_fkey"
            columns: ["linked_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_agency_provenance: {
        Row: {
          join_request_id: string | null
          join_token_id: string | null
          personnel_id: string
          recorded_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          join_request_id?: string | null
          join_token_id?: string | null
          personnel_id: string
          recorded_at?: string
          vendor_id: string
        }
        Update: {
          join_request_id?: string | null
          join_token_id?: string | null
          personnel_id?: string
          recorded_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_agency_provenance_join_request_id_fkey"
            columns: ["join_request_id"]
            isOneToOne: false
            referencedRelation: "project_join_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_agency_provenance_join_token_id_fkey"
            columns: ["join_token_id"]
            isOneToOne: false
            referencedRelation: "project_join_tokens"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_agency_provenance_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_assignment_ratings: {
        Row: {
          assignment_id: string | null
          attitude: number | null
          created_at: string
          id: string
          notes: string | null
          overall: number
          personnel_id: string
          project_id: string | null
          rated_by: string | null
          reliability: number | null
          skill: number | null
          would_rehire: boolean
        }
        ComputedFields: never
        Insert: {
          assignment_id?: string | null
          attitude?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          overall: number
          personnel_id: string
          project_id?: string | null
          rated_by?: string | null
          reliability?: number | null
          skill?: number | null
          would_rehire?: boolean
        }
        Update: {
          assignment_id?: string | null
          attitude?: number | null
          created_at?: string
          id?: string
          notes?: string | null
          overall?: number
          personnel_id?: string
          project_id?: string | null
          rated_by?: string | null
          reliability?: number | null
          skill?: number | null
          would_rehire?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "personnel_assignment_ratings_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "personnel_project_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_assignment_ratings_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_assignment_ratings_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_assignment_ratings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_badges: {
        Row: {
          active: boolean
          id: string
          issued_at: string
          issued_by: string | null
          personnel_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id?: string
          issued_at?: string
          issued_by?: string | null
          personnel_id: string
          revoked_at?: string | null
        }
        Update: {
          active?: boolean
          id?: string
          issued_at?: string
          issued_by?: string | null
          personnel_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_badges_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_badges_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_capabilities: {
        Row: {
          capability: string
          created_at: string | null
          id: string
          personnel_id: string
          years_experience: number | null
        }
        ComputedFields: never
        Insert: {
          capability: string
          created_at?: string | null
          id?: string
          personnel_id: string
          years_experience?: number | null
        }
        Update: {
          capability?: string
          created_at?: string | null
          id?: string
          personnel_id?: string
          years_experience?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_capabilities_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_capabilities_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_certifications: {
        Row: {
          certificate_number: string | null
          certification_name: string
          created_at: string | null
          document_url: string | null
          expiry_date: string | null
          id: string
          issue_date: string | null
          issuing_organization: string | null
          personnel_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          certificate_number?: string | null
          certification_name: string
          created_at?: string | null
          document_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuing_organization?: string | null
          personnel_id: string
          updated_at?: string | null
        }
        Update: {
          certificate_number?: string | null
          certification_name?: string
          created_at?: string | null
          document_url?: string | null
          expiry_date?: string | null
          id?: string
          issue_date?: string | null
          issuing_organization?: string | null
          personnel_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_certifications_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_certifications_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_documents: {
        Row: {
          ai_verification_confidence: string | null
          ai_verification_result: Json | null
          ai_verified: boolean | null
          ai_verified_at: string | null
          created_at: string | null
          document_type: string
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          personnel_id: string
          uploaded_at: string | null
        }
        ComputedFields: never
        Insert: {
          ai_verification_confidence?: string | null
          ai_verification_result?: Json | null
          ai_verified?: boolean | null
          ai_verified_at?: string | null
          created_at?: string | null
          document_type: string
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          personnel_id: string
          uploaded_at?: string | null
        }
        Update: {
          ai_verification_confidence?: string | null
          ai_verification_result?: Json | null
          ai_verified?: boolean | null
          ai_verified_at?: string | null
          created_at?: string | null
          document_type?: string
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          personnel_id?: string
          uploaded_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_documents_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_documents_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_engagement_notes: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          location_id: string | null
          note: string
          personnel_id: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          location_id?: string | null
          note?: string
          personnel_id: string
          project_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          location_id?: string | null
          note?: string
          personnel_id?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_engagement_notes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_engagement_notes_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_engagement_notes_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_engagement_notes_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          id: string
          incurred_on: string
          note: string | null
          personnel_id: string
          project_id: string
          receipt_url: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          incurred_on?: string
          note?: string | null
          personnel_id: string
          project_id: string
          receipt_url?: string | null
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          incurred_on?: string
          note?: string | null
          personnel_id?: string
          project_id?: string
          receipt_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_expenses_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_expenses_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_expenses_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_hotel_assignments: {
        Row: {
          access_codes: string | null
          check_in: string
          check_out: string | null
          confirmation_number: string | null
          created_at: string
          created_by: string | null
          host_instructions: string | null
          hotel_address: string | null
          hotel_city: string | null
          hotel_name: string
          hotel_phone: string | null
          hotel_state: string | null
          hotel_zip: string | null
          id: string
          location_id: string | null
          lodging_type: string
          nightly_rate: number | null
          notes: string | null
          notified_at: string | null
          notified_via: string | null
          personnel_id: string
          personnel_project_assignment_id: string | null
          project_id: string
          room_number: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_codes?: string | null
          check_in: string
          check_out?: string | null
          confirmation_number?: string | null
          created_at?: string
          created_by?: string | null
          host_instructions?: string | null
          hotel_address?: string | null
          hotel_city?: string | null
          hotel_name: string
          hotel_phone?: string | null
          hotel_state?: string | null
          hotel_zip?: string | null
          id?: string
          location_id?: string | null
          lodging_type?: string
          nightly_rate?: number | null
          notes?: string | null
          notified_at?: string | null
          notified_via?: string | null
          personnel_id: string
          personnel_project_assignment_id?: string | null
          project_id: string
          room_number?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          access_codes?: string | null
          check_in?: string
          check_out?: string | null
          confirmation_number?: string | null
          created_at?: string
          created_by?: string | null
          host_instructions?: string | null
          hotel_address?: string | null
          hotel_city?: string | null
          hotel_name?: string
          hotel_phone?: string | null
          hotel_state?: string | null
          hotel_zip?: string | null
          id?: string
          location_id?: string | null
          lodging_type?: string
          nightly_rate?: number | null
          notes?: string | null
          notified_at?: string | null
          notified_via?: string | null
          personnel_id?: string
          personnel_project_assignment_id?: string | null
          project_id?: string
          room_number?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_hotel_assignments_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_hotel_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_hotel_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_hotel_assignments_personnel_project_assignment_i_fkey"
            columns: ["personnel_project_assignment_id"]
            isOneToOne: false
            referencedRelation: "personnel_project_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_hotel_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string
          personnel_id: string
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          personnel_id: string
          status?: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          personnel_id?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_invitations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_invitations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_languages: {
        Row: {
          created_at: string | null
          id: string
          language: string
          personnel_id: string
          proficiency: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          language: string
          personnel_id: string
          proficiency?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          language?: string
          personnel_id?: string
          proficiency?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_languages_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_languages_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_merges: {
        Row: {
          id: string
          merged_at: string
          merged_by: string | null
          primary_id: string
          reason: string | null
          secondary_id: string
          snapshot: NonNullable<Json>
          undo_note: Json | null
          undone_at: string | null
          undone_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          merged_at?: string
          merged_by?: string | null
          primary_id: string
          reason?: string | null
          secondary_id: string
          snapshot?: NonNullable<Json>
          undo_note?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Update: {
          id?: string
          merged_at?: string
          merged_by?: string | null
          primary_id?: string
          reason?: string | null
          secondary_id?: string
          snapshot?: NonNullable<Json>
          undo_note?: Json | null
          undone_at?: string | null
          undone_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_merges_primary_id_fkey"
            columns: ["primary_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_merges_primary_id_fkey"
            columns: ["primary_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_merges_secondary_id_fkey"
            columns: ["secondary_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_merges_secondary_id_fkey"
            columns: ["secondary_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_notification_preferences: {
        Row: {
          assignment_notifications: boolean | null
          created_at: string | null
          email_notifications: boolean | null
          id: string
          job_alerts: boolean | null
          pay_notifications: boolean | null
          personnel_id: string
          sms_notifications: boolean | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          assignment_notifications?: boolean | null
          created_at?: string | null
          email_notifications?: boolean | null
          id?: string
          job_alerts?: boolean | null
          pay_notifications?: boolean | null
          personnel_id: string
          sms_notifications?: boolean | null
          updated_at?: string | null
        }
        Update: {
          assignment_notifications?: boolean | null
          created_at?: string | null
          email_notifications?: boolean | null
          id?: string
          job_alerts?: boolean | null
          pay_notifications?: boolean | null
          personnel_id?: string
          sms_notifications?: boolean | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_notification_preferences_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_notification_preferences_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_notifications: {
        Row: {
          created_at: string | null
          id: string
          is_read: boolean
          message: string
          metadata: Json | null
          notification_type: string
          personnel_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_read?: boolean
          message: string
          metadata?: Json | null
          notification_type?: string
          personnel_id: string
          title: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_read?: boolean
          message?: string
          metadata?: Json | null
          notification_type?: string
          personnel_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_notifications_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_notifications_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_onboarding_tokens: {
        Row: {
          created_at: string | null
          expires_at: string
          first_opened_at: string | null
          id: string
          personnel_id: string
          revoke_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          sent_via: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          expires_at?: string
          first_opened_at?: string | null
          id?: string
          personnel_id: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          sent_via?: string
          token?: string
          used_at?: string | null
        }
        Update: {
          created_at?: string | null
          expires_at?: string
          first_opened_at?: string | null
          id?: string
          personnel_id?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          sent_via?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_onboarding_tokens_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_onboarding_tokens_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_payment_allocations: {
        Row: {
          amount: number
          created_at: string
          id: string
          notes: string | null
          payment_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          notes?: string | null
          payment_id: string
          project_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          notes?: string | null
          payment_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_payment_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "personnel_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_payment_allocations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_payments: {
        Row: {
          category_id: string | null
          created_at: string
          gross_amount: number
          hourly_rate: number | null
          id: string
          notes: string | null
          number: string
          overtime_hours: number | null
          pay_period_end: string | null
          pay_period_start: string | null
          payment_date: string
          payment_type: Database["public"]["Enums"]["personnel_payment_type"]
          personnel_id: string
          personnel_name: string
          regular_hours: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          gross_amount: number
          hourly_rate?: number | null
          id?: string
          notes?: string | null
          number: string
          overtime_hours?: number | null
          pay_period_end?: string | null
          pay_period_start?: string | null
          payment_date: string
          payment_type?: Database["public"]["Enums"]["personnel_payment_type"]
          personnel_id: string
          personnel_name: string
          regular_hours?: number | null
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          gross_amount?: number
          hourly_rate?: number | null
          id?: string
          notes?: string | null
          number?: string
          overtime_hours?: number | null
          pay_period_end?: string | null
          pay_period_start?: string | null
          payment_date?: string
          payment_type?: Database["public"]["Enums"]["personnel_payment_type"]
          personnel_id?: string
          personnel_name?: string
          regular_hours?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_payments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_payments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_payments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_project_assignments: {
        Row: {
          active: boolean
          added_at: string
          added_by: string | null
          assigned_at: string
          assigned_by: string | null
          bill_rate: number | null
          created_at: string | null
          id: string
          last_time_entry_at: string | null
          pay_rate: number | null
          personnel_id: string
          project_id: string
          rate_bracket_id: string | null
          status: string
          unassigned_at: string | null
          unassigned_by: string | null
          unassigned_notes: string | null
          unassigned_reason: string | null
          updated_at: string | null
          work_classification: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          added_at?: string
          added_by?: string | null
          assigned_at?: string
          assigned_by?: string | null
          bill_rate?: number | null
          created_at?: string | null
          id?: string
          last_time_entry_at?: string | null
          pay_rate?: number | null
          personnel_id: string
          project_id: string
          rate_bracket_id?: string | null
          status?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          unassigned_notes?: string | null
          unassigned_reason?: string | null
          updated_at?: string | null
          work_classification?: string | null
        }
        Update: {
          active?: boolean
          added_at?: string
          added_by?: string | null
          assigned_at?: string
          assigned_by?: string | null
          bill_rate?: number | null
          created_at?: string | null
          id?: string
          last_time_entry_at?: string | null
          pay_rate?: number | null
          personnel_id?: string
          project_id?: string
          rate_bracket_id?: string | null
          status?: string
          unassigned_at?: string | null
          unassigned_by?: string | null
          unassigned_notes?: string | null
          unassigned_reason?: string | null
          updated_at?: string | null
          work_classification?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_project_assignments_assigned_by_fkey"
            columns: ["assigned_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_project_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_project_assignments_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_project_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_project_assignments_rate_bracket_id_fkey"
            columns: ["rate_bracket_id"]
            isOneToOne: false
            referencedRelation: "project_rate_brackets"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_registration_invites: {
        Row: {
          completed_at: string | null
          created_at: string | null
          email: string
          expires_at: string
          first_name: string | null
          id: string
          invited_by: string
          last_name: string | null
          sent_via: string
          status: string
          token: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string | null
          email: string
          expires_at?: string
          first_name?: string | null
          id?: string
          invited_by: string
          last_name?: string | null
          sent_via?: string
          status?: string
          token?: string
          updated_at?: string | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string | null
          email?: string
          expires_at?: string
          first_name?: string | null
          id?: string
          invited_by?: string
          last_name?: string | null
          sent_via?: string
          status?: string
          token?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      personnel_registrations: {
        Row: {
          address: string | null
          citizenship_status: string | null
          city: string | null
          created_at: string | null
          date_of_birth: string | null
          documents: Json | null
          email: string
          email_verification_proof: string | null
          email_verified_at: string | null
          email_verified_source: string | null
          emergency_contacts: Json | null
          first_name: string
          id: string
          immigration_status: string | null
          invite_token: string | null
          last_name: string
          personnel_id: string | null
          phone: string | null
          phone_verification_proof: string | null
          phone_verified_at: string | null
          phone_verified_source: string | null
          rejection_reason: string | null
          reverse_reason: string | null
          reversed_at: string | null
          reversed_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          ssn_encrypted: string | null
          ssn_full: string | null
          ssn_last_four: string | null
          state: string | null
          status: string
          updated_at: string | null
          work_auth_expiry: string | null
          work_authorization_type: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          citizenship_status?: string | null
          city?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          documents?: Json | null
          email: string
          email_verification_proof?: string | null
          email_verified_at?: string | null
          email_verified_source?: string | null
          emergency_contacts?: Json | null
          first_name: string
          id?: string
          immigration_status?: string | null
          invite_token?: string | null
          last_name: string
          personnel_id?: string | null
          phone?: string | null
          phone_verification_proof?: string | null
          phone_verified_at?: string | null
          phone_verified_source?: string | null
          rejection_reason?: string | null
          reverse_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          ssn_encrypted?: string | null
          ssn_full?: string | null
          ssn_last_four?: string | null
          state?: string | null
          status?: string
          updated_at?: string | null
          work_auth_expiry?: string | null
          work_authorization_type?: string | null
          zip?: string | null
        }
        Update: {
          address?: string | null
          citizenship_status?: string | null
          city?: string | null
          created_at?: string | null
          date_of_birth?: string | null
          documents?: Json | null
          email?: string
          email_verification_proof?: string | null
          email_verified_at?: string | null
          email_verified_source?: string | null
          emergency_contacts?: Json | null
          first_name?: string
          id?: string
          immigration_status?: string | null
          invite_token?: string | null
          last_name?: string
          personnel_id?: string | null
          phone?: string | null
          phone_verification_proof?: string | null
          phone_verified_at?: string | null
          phone_verified_source?: string | null
          rejection_reason?: string | null
          reverse_reason?: string | null
          reversed_at?: string | null
          reversed_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          ssn_encrypted?: string | null
          ssn_full?: string | null
          ssn_last_four?: string | null
          state?: string | null
          status?: string
          updated_at?: string | null
          work_auth_expiry?: string | null
          work_authorization_type?: string | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_registrations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_registrations_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_schedules: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          notes: string | null
          personnel_id: string
          project_id: string
          scheduled_date: string
          scheduled_end_time: string | null
          scheduled_start_time: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          notes?: string | null
          personnel_id: string
          project_id: string
          scheduled_date: string
          scheduled_end_time?: string | null
          scheduled_start_time: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          notes?: string | null
          personnel_id?: string
          project_id?: string
          scheduled_date?: string
          scheduled_end_time?: string | null
          scheduled_start_time?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personnel_schedules_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_schedules_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_schedules_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_status_log: {
        Row: {
          created_at: string
          effective_at: string
          id: string
          note: string | null
          personnel_id: string
          project_id: string | null
          set_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effective_at?: string
          id?: string
          note?: string | null
          personnel_id: string
          project_id?: string | null
          set_by?: string | null
          status: string
        }
        Update: {
          created_at?: string
          effective_at?: string
          id?: string
          note?: string | null
          personnel_id?: string
          project_id?: string | null
          set_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_status_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_status_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_status_log_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_w9_forms: {
        Row: {
          account_numbers: string | null
          address: string
          business_name: string | null
          certified_correct_tin: boolean | null
          certified_fatca_exempt: boolean | null
          certified_not_subject_backup_withholding: boolean | null
          certified_us_person: boolean | null
          city: string
          created_at: string | null
          document_url: string | null
          edit_allowed: boolean | null
          edit_allowed_until: string | null
          ein: string | null
          exempt_payee_code: string | null
          fatca_exemption_code: string | null
          federal_tax_classification: string
          has_foreign_partners: boolean | null
          id: string
          llc_tax_classification: string | null
          name_on_return: string
          other_classification: string | null
          personnel_id: string
          rejection_reason: string | null
          signature_data: string | null
          signature_date: string
          state: string
          status: string
          tin_type: string
          updated_at: string | null
          verified_at: string | null
          verified_by: string | null
          zip: string
        }
        ComputedFields: never
        Insert: {
          account_numbers?: string | null
          address: string
          business_name?: string | null
          certified_correct_tin?: boolean | null
          certified_fatca_exempt?: boolean | null
          certified_not_subject_backup_withholding?: boolean | null
          certified_us_person?: boolean | null
          city: string
          created_at?: string | null
          document_url?: string | null
          edit_allowed?: boolean | null
          edit_allowed_until?: string | null
          ein?: string | null
          exempt_payee_code?: string | null
          fatca_exemption_code?: string | null
          federal_tax_classification: string
          has_foreign_partners?: boolean | null
          id?: string
          llc_tax_classification?: string | null
          name_on_return: string
          other_classification?: string | null
          personnel_id: string
          rejection_reason?: string | null
          signature_data?: string | null
          signature_date: string
          state: string
          status?: string
          tin_type?: string
          updated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          zip: string
        }
        Update: {
          account_numbers?: string | null
          address?: string
          business_name?: string | null
          certified_correct_tin?: boolean | null
          certified_fatca_exempt?: boolean | null
          certified_not_subject_backup_withholding?: boolean | null
          certified_us_person?: boolean | null
          city?: string
          created_at?: string | null
          document_url?: string | null
          edit_allowed?: boolean | null
          edit_allowed_until?: string | null
          ein?: string | null
          exempt_payee_code?: string | null
          fatca_exemption_code?: string | null
          federal_tax_classification?: string
          has_foreign_partners?: boolean | null
          id?: string
          llc_tax_classification?: string | null
          name_on_return?: string
          other_classification?: string | null
          personnel_id?: string
          rejection_reason?: string | null
          signature_data?: string | null
          signature_date?: string
          state?: string
          status?: string
          tin_type?: string
          updated_at?: string | null
          verified_at?: string | null
          verified_by?: string | null
          zip?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_w9_forms_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_w9_forms_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      photo_request_tokens: {
        Row: {
          applicant_id: string
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Update: {
          applicant_id?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "photo_request_tokens_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
        ]
      }
      po_addendum_attachments: {
        Row: {
          addendum_id: string
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          addendum_id: string
          created_at?: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          uploaded_by?: string | null
        }
        Update: {
          addendum_id?: string
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_addendum_attachments_addendum_id_fkey"
            columns: ["addendum_id"]
            isOneToOne: false
            referencedRelation: "po_addendums"
            referencedColumns: ["id"]
          },
        ]
      }
      po_addendum_line_items: {
        Row: {
          billed_quantity: number
          created_at: string | null
          description: string
          id: string
          markup: number
          po_addendum_id: string
          product_id: string | null
          quantity: number
          sort_order: number | null
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          billed_quantity?: number
          created_at?: string | null
          description: string
          id?: string
          markup?: number
          po_addendum_id: string
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          total?: number
          unit_price?: number
        }
        Update: {
          billed_quantity?: number
          created_at?: string | null
          description?: string
          id?: string
          markup?: number
          po_addendum_id?: string
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_addendum_line_items_po_addendum_id_fkey"
            columns: ["po_addendum_id"]
            isOneToOne: false
            referencedRelation: "po_addendums"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_addendum_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      po_addendums: {
        Row: {
          amount: number
          approval_notes: string | null
          approval_signature: string | null
          approval_status: string | null
          approval_token: string | null
          approved_at: string | null
          approved_by_name: string | null
          change_order_id: string | null
          created_at: string | null
          customer_rep_email: string | null
          customer_rep_name: string | null
          customer_rep_title: string | null
          description: string
          file_name: string | null
          file_path: string | null
          file_size: number | null
          file_type: string | null
          id: string
          number: string | null
          purchase_order_id: string
          sent_for_approval_at: string | null
          subtotal: number | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          approval_notes?: string | null
          approval_signature?: string | null
          approval_status?: string | null
          approval_token?: string | null
          approved_at?: string | null
          approved_by_name?: string | null
          change_order_id?: string | null
          created_at?: string | null
          customer_rep_email?: string | null
          customer_rep_name?: string | null
          customer_rep_title?: string | null
          description: string
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          number?: string | null
          purchase_order_id: string
          sent_for_approval_at?: string | null
          subtotal?: number | null
          uploaded_by?: string | null
        }
        Update: {
          amount?: number
          approval_notes?: string | null
          approval_signature?: string | null
          approval_status?: string | null
          approval_token?: string | null
          approved_at?: string | null
          approved_by_name?: string | null
          change_order_id?: string | null
          created_at?: string | null
          customer_rep_email?: string | null
          customer_rep_name?: string | null
          customer_rep_title?: string | null
          description?: string
          file_name?: string | null
          file_path?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          number?: string | null
          purchase_order_id?: string
          sent_for_approval_at?: string | null
          subtotal?: number | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "po_addendums_change_order_id_fkey"
            columns: ["change_order_id"]
            isOneToOne: false
            referencedRelation: "change_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "po_addendums_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      po_line_items: {
        Row: {
          billed_quantity: number | null
          created_at: string
          description: string
          id: string
          markup: number
          purchase_order_id: string
          quantity: number
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          billed_quantity?: number | null
          created_at?: string
          description: string
          id?: string
          markup?: number
          purchase_order_id: string
          quantity: number
          total: number
          unit_price: number
        }
        Update: {
          billed_quantity?: number | null
          created_at?: string
          description?: string
          id?: string
          markup?: number
          purchase_order_id?: string
          quantity?: number
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "po_line_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          created_at: string | null
          id: string
          item_type: Database["public"]["Enums"]["item_type"]
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          item_type?: Database["public"]["Enums"]["item_type"]
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      product_units: {
        Row: {
          created_at: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      products: {
        Row: {
          category: string
          cost: number
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          id: string
          is_taxable: boolean | null
          item_type: Database["public"]["Enums"]["item_type"]
          markup: number
          name: string
          price: number
          qb_product_mapping_id: string | null
          sku: string | null
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          cost: number
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          is_taxable?: boolean | null
          item_type?: Database["public"]["Enums"]["item_type"]
          markup: number
          name: string
          price: number
          qb_product_mapping_id?: string | null
          sku?: string | null
          unit: string
          updated_at?: string
        }
        Update: {
          category?: string
          cost?: number
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          id?: string
          is_taxable?: boolean | null
          item_type?: Database["public"]["Enums"]["item_type"]
          markup?: number
          name?: string
          price?: number
          qb_product_mapping_id?: string | null
          sku?: string | null
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_qb_product_mapping_id_fkey"
            columns: ["qb_product_mapping_id"]
            isOneToOne: false
            referencedRelation: "qb_product_service_mappings"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_update_requests: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          entity_id: string
          entity_type: string
          expires_at: string
          id: string
          opened_at: string | null
          sent_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          entity_id: string
          entity_type: string
          expires_at: string
          id?: string
          opened_at?: string | null
          sent_at?: string | null
          token_hash: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          entity_id?: string
          entity_type?: string
          expires_at?: string
          id?: string
          opened_at?: string | null
          sent_at?: string | null
          token_hash?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          first_name: string | null
          hourly_rate: number | null
          id: string
          last_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          hourly_rate?: number | null
          id: string
          last_name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          hourly_rate?: number | null
          id?: string
          last_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      project_assignments: {
        Row: {
          assigned_at: string
          assigned_by: string | null
          created_at: string
          id: string
          last_time_entry_at: string | null
          project_id: string
          project_role: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          last_time_entry_at?: string | null
          project_id: string
          project_role?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          assigned_at?: string
          assigned_by?: string | null
          created_at?: string
          id?: string
          last_time_entry_at?: string | null
          project_id?: string
          project_role?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assignments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_assignments_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      project_customer_messages: {
        Row: {
          body: string
          created_at: string
          customer_id: string
          id: string
          project_id: string
          read_at: string | null
          sender: string
          sender_name: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          customer_id: string
          id?: string
          project_id: string
          read_at?: string | null
          sender: string
          sender_name?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
          project_id?: string
          read_at?: string | null
          sender?: string
          sender_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_customer_messages_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_customer_messages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_documents: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          is_reusable_template: boolean
          is_signin_template: boolean
          location_id: string | null
          notes: string | null
          project_id: string
          requires_signature: boolean
          row_height_pct: number | null
          rows_per_page: number | null
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          is_reusable_template?: boolean
          is_signin_template?: boolean
          location_id?: string | null
          notes?: string | null
          project_id: string
          requires_signature?: boolean
          row_height_pct?: number | null
          rows_per_page?: number | null
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          is_reusable_template?: boolean
          is_signin_template?: boolean
          location_id?: string | null
          notes?: string | null
          project_id?: string
          requires_signature?: boolean
          row_height_pct?: number | null
          rows_per_page?: number | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_documents_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_documents_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_join_requests: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          email: string | null
          first_name: string
          id: string
          last_name: string
          location_id: string | null
          matched_personnel_id: string | null
          phone: string
          project_id: string
          requested_at: string
          status: string
          token_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          first_name: string
          id?: string
          last_name: string
          location_id?: string | null
          matched_personnel_id?: string | null
          phone: string
          project_id: string
          requested_at?: string
          status?: string
          token_id: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          email?: string | null
          first_name?: string
          id?: string
          last_name?: string
          location_id?: string | null
          matched_personnel_id?: string | null
          phone?: string
          project_id?: string
          requested_at?: string
          status?: string
          token_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_join_requests_matched_personnel_id_fkey"
            columns: ["matched_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_join_requests_matched_personnel_id_fkey"
            columns: ["matched_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_join_requests_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "project_join_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      project_join_tokens: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          employer_customer_id: string | null
          expires_at: string
          id: string
          location_id: string | null
          non_billable: boolean
          project_id: string
          role_label: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          employer_customer_id?: string | null
          expires_at?: string
          id?: string
          location_id?: string | null
          non_billable?: boolean
          project_id: string
          role_label?: string | null
          vendor_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          employer_customer_id?: string | null
          expires_at?: string
          id?: string
          location_id?: string | null
          non_billable?: boolean
          project_id?: string
          role_label?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_join_tokens_employer_customer_id_fkey"
            columns: ["employer_customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_join_tokens_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_join_tokens_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_join_tokens_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      project_labor_expenses: {
        Row: {
          billable: boolean | null
          created_at: string | null
          customer_id: string
          hourly_rate: number
          id: string
          invoice_id: string | null
          invoice_line_item_id: string | null
          overtime_hours: number
          overtime_rate: number
          personnel_id: string
          personnel_name: string
          personnel_payment_id: string | null
          project_id: string
          regular_hours: number
          status: string
          total_amount: number
          updated_at: string | null
          vendor_bill_id: string | null
          week_closeout_id: string | null
          week_end_date: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          billable?: boolean | null
          created_at?: string | null
          customer_id: string
          hourly_rate?: number
          id?: string
          invoice_id?: string | null
          invoice_line_item_id?: string | null
          overtime_hours?: number
          overtime_rate?: number
          personnel_id: string
          personnel_name: string
          personnel_payment_id?: string | null
          project_id: string
          regular_hours?: number
          status?: string
          total_amount?: number
          updated_at?: string | null
          vendor_bill_id?: string | null
          week_closeout_id?: string | null
          week_end_date: string
          week_start_date: string
        }
        Update: {
          billable?: boolean | null
          created_at?: string | null
          customer_id?: string
          hourly_rate?: number
          id?: string
          invoice_id?: string | null
          invoice_line_item_id?: string | null
          overtime_hours?: number
          overtime_rate?: number
          personnel_id?: string
          personnel_name?: string
          personnel_payment_id?: string | null
          project_id?: string
          regular_hours?: number
          status?: string
          total_amount?: number
          updated_at?: string | null
          vendor_bill_id?: string | null
          week_closeout_id?: string | null
          week_end_date?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_labor_expenses_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_invoice_line_item_id_fkey"
            columns: ["invoice_line_item_id"]
            isOneToOne: false
            referencedRelation: "invoice_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_personnel_payment_id_fkey"
            columns: ["personnel_payment_id"]
            isOneToOne: false
            referencedRelation: "personnel_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_vendor_bill_id_fkey"
            columns: ["vendor_bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_labor_expenses_week_closeout_id_fkey"
            columns: ["week_closeout_id"]
            isOneToOne: false
            referencedRelation: "time_week_closeouts"
            referencedColumns: ["id"]
          },
        ]
      }
      project_locations: {
        Row: {
          address: string | null
          checkin_deadline_hours: number
          checkin_enabled: boolean
          checkin_final_hours: number
          checkin_open_hours: number
          checkin_remind_hours: number
          city: string | null
          closed_at: string | null
          closed_by: string | null
          closeout_date: string | null
          closeout_notes: string | null
          created_at: string
          customer_id: string | null
          day_shift_end: string | null
          day_shift_start: string | null
          demobe_date: string | null
          frg_issues_gear: boolean
          geofence_radius_m: number
          housing_provided_by: string
          id: string
          lat: number | null
          leave_by_quiet_text: boolean
          leave_by_quiet_text_at: string | null
          leave_by_quiet_text_by: string | null
          lng: number | null
          meals_notes: string | null
          meals_provided: boolean
          mobe_date: string | null
          name: string
          night_shift_end: string | null
          night_shift_start: string | null
          per_diem_day_rate: number | null
          per_diem_days: number | null
          per_diem_headcount: number | null
          per_diem_notes: string | null
          poc_email: string | null
          poc_name: string | null
          poc_phone: string | null
          project_id: string
          project_number: string | null
          scope: string | null
          signature_text_on_mark: boolean
          signature_text_on_mark_at: string | null
          signature_text_on_mark_by: string | null
          sort_order: number
          standby_auto_offer: boolean
          state: string | null
          status: string
          timezone: string | null
          updated_at: string
          worker_brand_name: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          checkin_deadline_hours?: number
          checkin_enabled?: boolean
          checkin_final_hours?: number
          checkin_open_hours?: number
          checkin_remind_hours?: number
          city?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closeout_date?: string | null
          closeout_notes?: string | null
          created_at?: string
          customer_id?: string | null
          day_shift_end?: string | null
          day_shift_start?: string | null
          demobe_date?: string | null
          frg_issues_gear?: boolean
          geofence_radius_m?: number
          housing_provided_by?: string
          id?: string
          lat?: number | null
          leave_by_quiet_text?: boolean
          leave_by_quiet_text_at?: string | null
          leave_by_quiet_text_by?: string | null
          lng?: number | null
          meals_notes?: string | null
          meals_provided?: boolean
          mobe_date?: string | null
          name: string
          night_shift_end?: string | null
          night_shift_start?: string | null
          per_diem_day_rate?: number | null
          per_diem_days?: number | null
          per_diem_headcount?: number | null
          per_diem_notes?: string | null
          poc_email?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          project_id: string
          project_number?: string | null
          scope?: string | null
          signature_text_on_mark?: boolean
          signature_text_on_mark_at?: string | null
          signature_text_on_mark_by?: string | null
          sort_order?: number
          standby_auto_offer?: boolean
          state?: string | null
          status?: string
          timezone?: string | null
          updated_at?: string
          worker_brand_name?: string | null
          zip?: string | null
        }
        Update: {
          address?: string | null
          checkin_deadline_hours?: number
          checkin_enabled?: boolean
          checkin_final_hours?: number
          checkin_open_hours?: number
          checkin_remind_hours?: number
          city?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closeout_date?: string | null
          closeout_notes?: string | null
          created_at?: string
          customer_id?: string | null
          day_shift_end?: string | null
          day_shift_start?: string | null
          demobe_date?: string | null
          frg_issues_gear?: boolean
          geofence_radius_m?: number
          housing_provided_by?: string
          id?: string
          lat?: number | null
          leave_by_quiet_text?: boolean
          leave_by_quiet_text_at?: string | null
          leave_by_quiet_text_by?: string | null
          lng?: number | null
          meals_notes?: string | null
          meals_provided?: boolean
          mobe_date?: string | null
          name?: string
          night_shift_end?: string | null
          night_shift_start?: string | null
          per_diem_day_rate?: number | null
          per_diem_days?: number | null
          per_diem_headcount?: number | null
          per_diem_notes?: string | null
          poc_email?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          project_id?: string
          project_number?: string | null
          scope?: string | null
          signature_text_on_mark?: boolean
          signature_text_on_mark_at?: string | null
          signature_text_on_mark_by?: string | null
          sort_order?: number
          standby_auto_offer?: boolean
          state?: string | null
          status?: string
          timezone?: string | null
          updated_at?: string
          worker_brand_name?: string | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_locations_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_locations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_personnel_rate_history: {
        Row: {
          assignment_id: string | null
          change_reason: string | null
          changed_by: string | null
          created_at: string
          effective_from: string
          effective_to: string | null
          id: string
          notes: string | null
          pay_rate: number
          personnel_id: string
          project_id: string
        }
        ComputedFields: never
        Insert: {
          assignment_id?: string | null
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          notes?: string | null
          pay_rate: number
          personnel_id: string
          project_id: string
        }
        Update: {
          assignment_id?: string | null
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string
          effective_from?: string
          effective_to?: string | null
          id?: string
          notes?: string | null
          pay_rate?: number
          personnel_id?: string
          project_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_personnel_rate_history_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "personnel_project_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_personnel_rate_history_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_personnel_rate_history_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_personnel_rate_history_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_rate_brackets: {
        Row: {
          bill_rate: number
          created_at: string
          default_pay_rate: number | null
          id: string
          is_active: boolean
          is_billable: boolean
          name: string
          overtime_multiplier: number
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bill_rate?: number
          created_at?: string
          default_pay_rate?: number | null
          id?: string
          is_active?: boolean
          is_billable?: boolean
          name: string
          overtime_multiplier?: number
          project_id: string
          updated_at?: string
        }
        Update: {
          bill_rate?: number
          created_at?: string
          default_pay_rate?: number | null
          id?: string
          is_active?: boolean
          is_billable?: boolean
          name?: string
          overtime_multiplier?: number
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_rate_brackets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_rooms: {
        Row: {
          assigned_contractor_id: string | null
          assigned_vendor_id: string | null
          ceiling_height: number | null
          created_at: string
          floor_number: number | null
          id: string
          notes: string | null
          project_id: string
          shower_size: string | null
          status: Database["public"]["Enums"]["room_status"]
          unit_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_contractor_id?: string | null
          assigned_vendor_id?: string | null
          ceiling_height?: number | null
          created_at?: string
          floor_number?: number | null
          id?: string
          notes?: string | null
          project_id: string
          shower_size?: string | null
          status?: Database["public"]["Enums"]["room_status"]
          unit_number: string
          updated_at?: string
        }
        Update: {
          assigned_contractor_id?: string | null
          assigned_vendor_id?: string | null
          ceiling_height?: number | null
          created_at?: string
          floor_number?: number | null
          id?: string
          notes?: string | null
          project_id?: string
          shower_size?: string | null
          status?: Database["public"]["Enums"]["room_status"]
          unit_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_rooms_assigned_contractor_id_fkey"
            columns: ["assigned_contractor_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_rooms_assigned_contractor_id_fkey"
            columns: ["assigned_contractor_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_rooms_assigned_vendor_id_fkey"
            columns: ["assigned_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_rooms_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_task_orders: {
        Row: {
          approx_duration: string | null
          created_at: string
          days_per_week: number | null
          headcount_needed: number
          hours_per_day: number | null
          id: string
          job_description: string | null
          location_address: string | null
          location_id: string | null
          location_lat: number | null
          location_lng: number | null
          lodging_notes: string | null
          lodging_status: string | null
          meals_notes: string | null
          meals_provided: boolean | null
          mob_demob_notes: string | null
          mob_demob_paid: boolean | null
          per_diem_amount: number | null
          per_diem_notes: string | null
          project_id: string
          schedule_notes: string | null
          start_at: string | null
          status: Database["public"]["Enums"]["task_order_status"]
          title: string
          updated_at: string
          work_summary: string | null
          work_summary_polished: Json | null
        }
        ComputedFields: never
        Insert: {
          approx_duration?: string | null
          created_at?: string
          days_per_week?: number | null
          headcount_needed?: number
          hours_per_day?: number | null
          id?: string
          job_description?: string | null
          location_address?: string | null
          location_id?: string | null
          location_lat?: number | null
          location_lng?: number | null
          lodging_notes?: string | null
          lodging_status?: string | null
          meals_notes?: string | null
          meals_provided?: boolean | null
          mob_demob_notes?: string | null
          mob_demob_paid?: boolean | null
          per_diem_amount?: number | null
          per_diem_notes?: string | null
          project_id: string
          schedule_notes?: string | null
          start_at?: string | null
          status?: Database["public"]["Enums"]["task_order_status"]
          title: string
          updated_at?: string
          work_summary?: string | null
          work_summary_polished?: Json | null
        }
        Update: {
          approx_duration?: string | null
          created_at?: string
          days_per_week?: number | null
          headcount_needed?: number
          hours_per_day?: number | null
          id?: string
          job_description?: string | null
          location_address?: string | null
          location_id?: string | null
          location_lat?: number | null
          location_lng?: number | null
          lodging_notes?: string | null
          lodging_status?: string | null
          meals_notes?: string | null
          meals_provided?: boolean | null
          mob_demob_notes?: string | null
          mob_demob_paid?: boolean | null
          per_diem_amount?: number | null
          per_diem_notes?: string | null
          project_id?: string
          schedule_notes?: string | null
          start_at?: string | null
          status?: Database["public"]["Enums"]["task_order_status"]
          title?: string
          updated_at?: string
          work_summary?: string | null
          work_summary_polished?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "project_task_orders_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_task_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_types: {
        Row: {
          active: boolean
          code: string
          color: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          color?: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          color?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_units: {
        Row: {
          created_at: string
          created_by: string | null
          floor: string | null
          id: string
          notes: string | null
          project_id: string
          unit_name: string | null
          unit_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          floor?: string | null
          id?: string
          notes?: string | null
          project_id: string
          unit_name?: string | null
          unit_number: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          floor?: string | null
          id?: string
          notes?: string | null
          project_id?: string
          unit_name?: string | null
          unit_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_units_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_vendors: {
        Row: {
          active: boolean
          added_at: string
          added_by: string | null
          id: string
          project_id: string
          updated_at: string
          updated_by: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          added_at?: string
          added_by?: string | null
          id?: string
          project_id: string
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
        }
        Update: {
          active?: boolean
          added_at?: string
          added_by?: string | null
          id?: string
          project_id?: string
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_vendors_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          address: string | null
          archived_at: string | null
          archived_by: string | null
          auto_close_after_hours: number
          checkout_rounding_minutes: number
          city: string | null
          closed_at: string | null
          closed_by: string | null
          closeout_summary: Json | null
          completed_at: string | null
          created_at: string
          customer_field_supervisor_email: string | null
          customer_field_supervisor_name: string | null
          customer_field_supervisor_phone: string | null
          customer_id: string | null
          customer_pm_email: string | null
          customer_pm_name: string | null
          customer_pm_phone: string | null
          customer_po: string | null
          day_shift_end: string | null
          day_shift_start: string
          default_shift_hours: number
          deleted_at: string | null
          deleted_by: string | null
          deployment_mode: boolean
          description: string | null
          early_window_minutes: number
          end_date: string | null
          geofence_radius_miles: number | null
          id: string
          late_grace_minutes: number
          late_max_minutes: number
          mandatory_payroll: boolean | null
          mileage_rate: number | null
          name: string
          night_shift_end: string | null
          night_shift_start: string
          our_field_superintendent_id: string | null
          poc_email: string | null
          poc_name: string | null
          poc_phone: string | null
          region: string | null
          reminder_lead_minutes: number
          require_clock_location: boolean | null
          site_geocoded_at: string | null
          site_lat: number | null
          site_lng: number | null
          stage: Database["public"]["Enums"]["project_stage"]
          standby_rate: number | null
          start_date: string
          state: string | null
          status: Database["public"]["Enums"]["project_status"]
          time_clock_enabled: boolean | null
          total_cost: number
          type_id: string | null
          updated_at: string
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          auto_close_after_hours?: number
          checkout_rounding_minutes?: number
          city?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closeout_summary?: Json | null
          completed_at?: string | null
          created_at?: string
          customer_field_supervisor_email?: string | null
          customer_field_supervisor_name?: string | null
          customer_field_supervisor_phone?: string | null
          customer_id?: string | null
          customer_pm_email?: string | null
          customer_pm_name?: string | null
          customer_pm_phone?: string | null
          customer_po?: string | null
          day_shift_end?: string | null
          day_shift_start?: string
          default_shift_hours?: number
          deleted_at?: string | null
          deleted_by?: string | null
          deployment_mode?: boolean
          description?: string | null
          early_window_minutes?: number
          end_date?: string | null
          geofence_radius_miles?: number | null
          id?: string
          late_grace_minutes?: number
          late_max_minutes?: number
          mandatory_payroll?: boolean | null
          mileage_rate?: number | null
          name: string
          night_shift_end?: string | null
          night_shift_start?: string
          our_field_superintendent_id?: string | null
          poc_email?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          region?: string | null
          reminder_lead_minutes?: number
          require_clock_location?: boolean | null
          site_geocoded_at?: string | null
          site_lat?: number | null
          site_lng?: number | null
          stage?: Database["public"]["Enums"]["project_stage"]
          standby_rate?: number | null
          start_date: string
          state?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          time_clock_enabled?: boolean | null
          total_cost?: number
          type_id?: string | null
          updated_at?: string
          zip?: string | null
        }
        Update: {
          address?: string | null
          archived_at?: string | null
          archived_by?: string | null
          auto_close_after_hours?: number
          checkout_rounding_minutes?: number
          city?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closeout_summary?: Json | null
          completed_at?: string | null
          created_at?: string
          customer_field_supervisor_email?: string | null
          customer_field_supervisor_name?: string | null
          customer_field_supervisor_phone?: string | null
          customer_id?: string | null
          customer_pm_email?: string | null
          customer_pm_name?: string | null
          customer_pm_phone?: string | null
          customer_po?: string | null
          day_shift_end?: string | null
          day_shift_start?: string
          default_shift_hours?: number
          deleted_at?: string | null
          deleted_by?: string | null
          deployment_mode?: boolean
          description?: string | null
          early_window_minutes?: number
          end_date?: string | null
          geofence_radius_miles?: number | null
          id?: string
          late_grace_minutes?: number
          late_max_minutes?: number
          mandatory_payroll?: boolean | null
          mileage_rate?: number | null
          name?: string
          night_shift_end?: string | null
          night_shift_start?: string
          our_field_superintendent_id?: string | null
          poc_email?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          region?: string | null
          reminder_lead_minutes?: number
          require_clock_location?: boolean | null
          site_geocoded_at?: string | null
          site_lat?: number | null
          site_lng?: number | null
          stage?: Database["public"]["Enums"]["project_stage"]
          standby_rate?: number | null
          start_date?: string
          state?: string | null
          status?: Database["public"]["Enums"]["project_status"]
          time_clock_enabled?: boolean | null
          total_cost?: number
          type_id?: string | null
          updated_at?: string
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_our_field_superintendent_id_fkey"
            columns: ["our_field_superintendent_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_our_field_superintendent_id_fkey"
            columns: ["our_field_superintendent_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_type_id_fkey"
            columns: ["type_id"]
            isOneToOne: false
            referencedRelation: "project_types"
            referencedColumns: ["id"]
          },
        ]
      }
      public_text_translations: {
        Row: {
          created_at: string
          job_posting_id: string | null
          lang: string
          source: string
          source_hash: string
          translated: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          job_posting_id?: string | null
          lang: string
          source: string
          source_hash: string
          translated: string
        }
        Update: {
          created_at?: string
          job_posting_id?: string | null
          lang?: string
          source?: string
          source_hash?: string
          translated?: string
        }
        Relationships: [
          {
            foreignKeyName: "public_text_translations_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_link_events: {
        Row: {
          accuracy_m: number | null
          gps_status: string
          id: string
          lat: number | null
          lng: number | null
          local_date: string
          location_id: string
          opened_at: string
          personnel_id: string
          visit_personnel_id: string | null
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          gps_status: string
          id: string
          lat?: number | null
          lng?: number | null
          local_date: string
          location_id: string
          opened_at?: string
          personnel_id: string
          visit_personnel_id?: string | null
        }
        Update: {
          accuracy_m?: number | null
          gps_status?: string
          id?: string
          lat?: number | null
          lng?: number | null
          local_date?: string
          location_id?: string
          opened_at?: string
          personnel_id?: string
          visit_personnel_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "punch_link_events_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_link_events_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_personnel_id"]
          },
          {
            foreignKeyName: "punch_link_events_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: false
            referencedRelation: "visit_personnel"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          billed_amount: number | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          customer_id: string
          customer_name: string
          deleted_at: string | null
          deleted_by: string | null
          due_date: string
          id: string
          is_closed: boolean | null
          job_order_id: string
          job_order_number: string
          notes: string | null
          number: string
          project_id: string
          project_name: string
          reopened_at: string | null
          reopened_by: string | null
          status: Database["public"]["Enums"]["purchase_order_status"]
          submitted_by: string | null
          submitted_for_approval_at: string | null
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          total_addendum_amount: number
          updated_at: string
          vendor_id: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          billed_amount?: number | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          customer_id: string
          customer_name: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date: string
          id?: string
          is_closed?: boolean | null
          job_order_id: string
          job_order_number: string
          notes?: string | null
          number: string
          project_id: string
          project_name: string
          reopened_at?: string | null
          reopened_by?: string | null
          status?: Database["public"]["Enums"]["purchase_order_status"]
          submitted_by?: string | null
          submitted_for_approval_at?: string | null
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          total_addendum_amount?: number
          updated_at?: string
          vendor_id: string
          vendor_name: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          billed_amount?: number | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          customer_id?: string
          customer_name?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string
          id?: string
          is_closed?: boolean | null
          job_order_id?: string
          job_order_number?: string
          notes?: string | null
          number?: string
          project_id?: string
          project_name?: string
          reopened_at?: string | null
          reopened_by?: string | null
          status?: Database["public"]["Enums"]["purchase_order_status"]
          submitted_by?: string | null
          submitted_for_approval_at?: string | null
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          total_addendum_amount?: number
          updated_at?: string
          vendor_id?: string
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_job_order_id_fkey"
            columns: ["job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      push_tokens: {
        Row: {
          created_at: string | null
          device_name: string | null
          id: string
          last_used_at: string | null
          platform: string | null
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          platform?: string | null
          token: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          device_name?: string | null
          id?: string
          last_used_at?: string | null
          platform?: string | null
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      qb_product_service_mappings: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          quickbooks_item_id: string | null
          quickbooks_item_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          quickbooks_item_id?: string | null
          quickbooks_item_type?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          quickbooks_item_id?: string | null
          quickbooks_item_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      quick_apply_invites: {
        Row: {
          applicant_id: string
          application_id: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          job_posting_id: string
          message: string | null
          opened_at: string | null
          phone: string | null
          sent_at: string | null
          source: string | null
          token: string
          updated_at: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          applicant_id: string
          application_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          job_posting_id: string
          message?: string | null
          opened_at?: string | null
          phone?: string | null
          sent_at?: string | null
          source?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
        }
        Update: {
          applicant_id?: string
          application_id?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          job_posting_id?: string
          message?: string | null
          opened_at?: string | null
          phone?: string | null
          sent_at?: string | null
          source?: string | null
          token?: string
          updated_at?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quick_apply_invites_applicant_id_fkey"
            columns: ["applicant_id"]
            isOneToOne: false
            referencedRelation: "applicants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_apply_invites_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quick_apply_invites_job_posting_id_fkey"
            columns: ["job_posting_id"]
            isOneToOne: false
            referencedRelation: "job_postings"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_account_mappings: {
        Row: {
          created_at: string | null
          expense_category_id: string
          id: string
          last_synced_at: string | null
          quickbooks_account_id: string
          quickbooks_account_name: string | null
          quickbooks_account_subtype: string | null
          quickbooks_account_type: string | null
          sync_status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          expense_category_id: string
          id?: string
          last_synced_at?: string | null
          quickbooks_account_id: string
          quickbooks_account_name?: string | null
          quickbooks_account_subtype?: string | null
          quickbooks_account_type?: string | null
          sync_status?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          expense_category_id?: string
          id?: string
          last_synced_at?: string | null
          quickbooks_account_id?: string
          quickbooks_account_name?: string | null
          quickbooks_account_subtype?: string | null
          quickbooks_account_type?: string | null
          sync_status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_account_mappings_expense_category_id_fkey"
            columns: ["expense_category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_bill_mappings: {
        Row: {
          bill_id: string
          created_at: string | null
          error_message: string | null
          id: string
          last_synced_at: string | null
          quickbooks_bill_id: string
          quickbooks_doc_number: string | null
          sync_status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_synced_at?: string | null
          quickbooks_bill_id: string
          quickbooks_doc_number?: string | null
          sync_status?: string
          updated_at?: string | null
        }
        Update: {
          bill_id?: string
          created_at?: string | null
          error_message?: string | null
          id?: string
          last_synced_at?: string | null
          quickbooks_bill_id?: string
          quickbooks_doc_number?: string | null
          sync_status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_bill_mappings_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: true
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_config: {
        Row: {
          access_token: string | null
          company_name: string | null
          created_at: string | null
          id: string
          is_connected: boolean | null
          last_sync_at: string | null
          realm_id: string | null
          refresh_token: string | null
          token_expires_at: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          access_token?: string | null
          company_name?: string | null
          created_at?: string | null
          id?: string
          is_connected?: boolean | null
          last_sync_at?: string | null
          realm_id?: string | null
          refresh_token?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Update: {
          access_token?: string | null
          company_name?: string | null
          created_at?: string | null
          id?: string
          is_connected?: boolean | null
          last_sync_at?: string | null
          realm_id?: string | null
          refresh_token?: string | null
          token_expires_at?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      quickbooks_customer_mappings: {
        Row: {
          created_at: string | null
          customer_id: string
          id: string
          last_synced_at: string | null
          quickbooks_customer_id: string
          sync_status:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          customer_id: string
          id?: string
          last_synced_at?: string | null
          quickbooks_customer_id: string
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          customer_id?: string
          id?: string
          last_synced_at?: string | null
          quickbooks_customer_id?: string
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_customer_mappings_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_estimate_mappings: {
        Row: {
          created_at: string
          estimate_id: string
          id: string
          last_synced_at: string | null
          quickbooks_estimate_id: string
          sync_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          estimate_id: string
          id?: string
          last_synced_at?: string | null
          quickbooks_estimate_id: string
          sync_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          estimate_id?: string
          id?: string
          last_synced_at?: string | null
          quickbooks_estimate_id?: string
          sync_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_estimate_mappings_estimate_id_fkey"
            columns: ["estimate_id"]
            isOneToOne: true
            referencedRelation: "estimates"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_invoice_mappings: {
        Row: {
          created_at: string | null
          id: string
          invoice_id: string
          quickbooks_doc_number: string | null
          quickbooks_invoice_id: string
          sync_status:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          synced_at: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          invoice_id: string
          quickbooks_doc_number?: string | null
          quickbooks_invoice_id: string
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          synced_at?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          invoice_id?: string
          quickbooks_doc_number?: string | null
          quickbooks_invoice_id?: string
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          synced_at?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_invoice_mappings_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_journal_entries: {
        Row: {
          created_at: string | null
          currency_code: string | null
          doc_number: string | null
          fetched_at: string | null
          id: string
          is_adjustment: boolean | null
          line_items: Json | null
          private_note: string | null
          quickbooks_id: string
          raw_data: Json | null
          total_amount: number | null
          txn_date: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          currency_code?: string | null
          doc_number?: string | null
          fetched_at?: string | null
          id?: string
          is_adjustment?: boolean | null
          line_items?: Json | null
          private_note?: string | null
          quickbooks_id: string
          raw_data?: Json | null
          total_amount?: number | null
          txn_date: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          currency_code?: string | null
          doc_number?: string | null
          fetched_at?: string | null
          id?: string
          is_adjustment?: boolean | null
          line_items?: Json | null
          private_note?: string | null
          quickbooks_id?: string
          raw_data?: Json | null
          total_amount?: number | null
          txn_date?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      quickbooks_po_mappings: {
        Row: {
          created_at: string
          id: string
          last_synced_at: string | null
          purchase_order_id: string
          quickbooks_po_id: string
          sync_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_synced_at?: string | null
          purchase_order_id: string
          quickbooks_po_id: string
          sync_status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_synced_at?: string | null
          purchase_order_id?: string
          quickbooks_po_id?: string
          sync_status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_po_mappings_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: true
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_product_mappings: {
        Row: {
          conflict_data: Json | null
          created_at: string | null
          id: string
          last_synced_at: string | null
          product_id: string
          quickbooks_item_id: string
          sync_direction: string | null
          sync_status:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          conflict_data?: Json | null
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          product_id: string
          quickbooks_item_id: string
          sync_direction?: string | null
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at?: string | null
        }
        Update: {
          conflict_data?: Json | null
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          product_id?: string
          quickbooks_item_id?: string
          sync_direction?: string | null
          sync_status?:
            | Database["public"]["Enums"]["quickbooks_sync_status"]
            | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_product_mappings_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: true
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      quickbooks_sync_log: {
        Row: {
          action: string
          created_at: string | null
          details: Json | null
          entity_id: string | null
          entity_type: string
          error_message: string | null
          id: string
          quickbooks_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          error_message?: string | null
          id?: string
          quickbooks_id?: string | null
          status: string
        }
        Update: {
          action?: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          error_message?: string | null
          id?: string
          quickbooks_id?: string | null
          status?: string
        }
        Relationships: []
      }
      quickbooks_sync_logs: {
        Row: {
          created_at: string | null
          details: Json | null
          error_message: string | null
          id: string
          records_synced: number | null
          status: string
          sync_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          details?: Json | null
          error_message?: string | null
          id?: string
          records_synced?: number | null
          status: string
          sync_type: string
        }
        Update: {
          created_at?: string | null
          details?: Json | null
          error_message?: string | null
          id?: string
          records_synced?: number | null
          status?: string
          sync_type?: string
        }
        Relationships: []
      }
      quickbooks_vendor_mappings: {
        Row: {
          conflict_data: Json | null
          created_at: string | null
          id: string
          last_synced_at: string | null
          quickbooks_vendor_id: string
          sync_direction: string | null
          sync_status: string
          updated_at: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          conflict_data?: Json | null
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          quickbooks_vendor_id: string
          sync_direction?: string | null
          sync_status?: string
          updated_at?: string | null
          vendor_id: string
        }
        Update: {
          conflict_data?: Json | null
          created_at?: string | null
          id?: string
          last_synced_at?: string | null
          quickbooks_vendor_id?: string
          sync_direction?: string | null
          sync_status?: string
          updated_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quickbooks_vendor_mappings_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      quiet_text_switch_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          changed_by_name: string | null
          enabled: boolean
          id: string
          location_assignment_id: string | null
          location_id: string
          personnel_id: string | null
          scope: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          enabled: boolean
          id?: string
          location_assignment_id?: string | null
          location_id: string
          personnel_id?: string | null
          scope: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          changed_by_name?: string | null
          enabled?: boolean
          id?: string
          location_assignment_id?: string | null
          location_id?: string
          personnel_id?: string | null
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiet_text_switch_log_location_assignment_id_fkey"
            columns: ["location_assignment_id"]
            isOneToOne: false
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiet_text_switch_log_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiet_text_switch_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiet_text_switch_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      reimbursements: {
        Row: {
          amount: number
          category: string
          category_id: string | null
          created_at: string | null
          description: string
          id: string
          notes: string | null
          paid_at: string | null
          payment_id: string | null
          personnel_id: string
          project_id: string | null
          receipt_url: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_at: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string
          category_id?: string | null
          created_at?: string | null
          description: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          payment_id?: string | null
          personnel_id: string
          project_id?: string | null
          receipt_url?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string
          updated_at?: string | null
        }
        Update: {
          amount?: number
          category?: string
          category_id?: string | null
          created_at?: string | null
          description?: string
          id?: string
          notes?: string | null
          paid_at?: string | null
          payment_id?: string | null
          personnel_id?: string
          project_id?: string | null
          receipt_url?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reimbursements_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reimbursements_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "personnel_payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reimbursements_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reimbursements_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reimbursements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      roof_inspections: {
        Row: {
          created_at: string | null
          customer_id: string
          findings: Json | null
          id: string
          inspection_date: string
          inspection_type: Database["public"]["Enums"]["inspection_type"]
          inspector_id: string | null
          notes: string | null
          overall_condition:
            | Database["public"]["Enums"]["roof_condition"]
            | null
          photos: Json | null
          project_id: string | null
          recommendations: string | null
          status: Database["public"]["Enums"]["inspection_status"]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          customer_id: string
          findings?: Json | null
          id?: string
          inspection_date: string
          inspection_type?: Database["public"]["Enums"]["inspection_type"]
          inspector_id?: string | null
          notes?: string | null
          overall_condition?:
            | Database["public"]["Enums"]["roof_condition"]
            | null
          photos?: Json | null
          project_id?: string | null
          recommendations?: string | null
          status?: Database["public"]["Enums"]["inspection_status"]
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          customer_id?: string
          findings?: Json | null
          id?: string
          inspection_date?: string
          inspection_type?: Database["public"]["Enums"]["inspection_type"]
          inspector_id?: string | null
          notes?: string | null
          overall_condition?:
            | Database["public"]["Enums"]["roof_condition"]
            | null
          photos?: Json | null
          project_id?: string | null
          recommendations?: string | null
          status?: Database["public"]["Enums"]["inspection_status"]
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "roof_inspections_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roof_inspections_inspector_id_fkey"
            columns: ["inspector_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roof_inspections_inspector_id_fkey"
            columns: ["inspector_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roof_inspections_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      roof_measurements: {
        Row: {
          areas: Json | null
          created_at: string | null
          customer_id: string
          eaves_length: number | null
          hips_length: number | null
          id: string
          measurement_date: string
          notes: string | null
          parapet_wall_length: number | null
          penetrations: Json | null
          pitch: string | null
          project_id: string | null
          rakes_length: number | null
          ridges_length: number | null
          roof_type: Database["public"]["Enums"]["roof_type"] | null
          step_flashing_length: number | null
          total_facets: number | null
          total_flat_area: number | null
          total_pitched_area: number | null
          total_roof_area: number | null
          total_squares: number | null
          transitions_length: number | null
          unspecified_length: number | null
          updated_at: string | null
          valleys_length: number | null
          wall_flashing_length: number | null
        }
        ComputedFields: never
        Insert: {
          areas?: Json | null
          created_at?: string | null
          customer_id: string
          eaves_length?: number | null
          hips_length?: number | null
          id?: string
          measurement_date?: string
          notes?: string | null
          parapet_wall_length?: number | null
          penetrations?: Json | null
          pitch?: string | null
          project_id?: string | null
          rakes_length?: number | null
          ridges_length?: number | null
          roof_type?: Database["public"]["Enums"]["roof_type"] | null
          step_flashing_length?: number | null
          total_facets?: number | null
          total_flat_area?: number | null
          total_pitched_area?: number | null
          total_roof_area?: number | null
          total_squares?: number | null
          transitions_length?: number | null
          unspecified_length?: number | null
          updated_at?: string | null
          valleys_length?: number | null
          wall_flashing_length?: number | null
        }
        Update: {
          areas?: Json | null
          created_at?: string | null
          customer_id?: string
          eaves_length?: number | null
          hips_length?: number | null
          id?: string
          measurement_date?: string
          notes?: string | null
          parapet_wall_length?: number | null
          penetrations?: Json | null
          pitch?: string | null
          project_id?: string | null
          rakes_length?: number | null
          ridges_length?: number | null
          roof_type?: Database["public"]["Enums"]["roof_type"] | null
          step_flashing_length?: number | null
          total_facets?: number | null
          total_flat_area?: number | null
          total_pitched_area?: number | null
          total_roof_area?: number | null
          total_squares?: number | null
          transitions_length?: number | null
          unspecified_length?: number | null
          updated_at?: string | null
          valleys_length?: number | null
          wall_flashing_length?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "roof_measurements_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roof_measurements_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      roof_warranties: {
        Row: {
          coverage_details: string | null
          created_at: string | null
          customer_id: string
          documents: Json | null
          end_date: string
          id: string
          notifications_enabled: boolean | null
          project_id: string | null
          provider: string
          start_date: string
          status: Database["public"]["Enums"]["warranty_status"]
          updated_at: string | null
          warranty_number: string | null
          warranty_type: Database["public"]["Enums"]["warranty_type"]
        }
        ComputedFields: never
        Insert: {
          coverage_details?: string | null
          created_at?: string | null
          customer_id: string
          documents?: Json | null
          end_date: string
          id?: string
          notifications_enabled?: boolean | null
          project_id?: string | null
          provider: string
          start_date: string
          status?: Database["public"]["Enums"]["warranty_status"]
          updated_at?: string | null
          warranty_number?: string | null
          warranty_type?: Database["public"]["Enums"]["warranty_type"]
        }
        Update: {
          coverage_details?: string | null
          created_at?: string | null
          customer_id?: string
          documents?: Json | null
          end_date?: string
          id?: string
          notifications_enabled?: boolean | null
          project_id?: string | null
          provider?: string
          start_date?: string
          status?: Database["public"]["Enums"]["warranty_status"]
          updated_at?: string | null
          warranty_number?: string | null
          warranty_type?: Database["public"]["Enums"]["warranty_type"]
        }
        Relationships: [
          {
            foreignKeyName: "roof_warranties_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roof_warranties_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      room_scope_items: {
        Row: {
          allocated_quantity: number
          billed_quantity: number
          completed_quantity: number
          created_at: string
          id: string
          job_order_line_item_id: string
          room_id: string
          scope_code: string | null
          scope_description: string | null
          status: Database["public"]["Enums"]["room_scope_status"]
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_quantity: number
          billed_quantity?: number
          completed_quantity?: number
          created_at?: string
          id?: string
          job_order_line_item_id: string
          room_id: string
          scope_code?: string | null
          scope_description?: string | null
          status?: Database["public"]["Enums"]["room_scope_status"]
          unit?: string | null
          updated_at?: string
        }
        Update: {
          allocated_quantity?: number
          billed_quantity?: number
          completed_quantity?: number
          created_at?: string
          id?: string
          job_order_line_item_id?: string
          room_id?: string
          scope_code?: string | null
          scope_description?: string | null
          status?: Database["public"]["Enums"]["room_scope_status"]
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_scope_items_job_order_line_item_id_fkey"
            columns: ["job_order_line_item_id"]
            isOneToOne: false
            referencedRelation: "job_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_scope_items_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "project_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      security_settings: {
        Row: {
          id: boolean
          limits: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          limits?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          limits?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sensitive_data_access_log: {
        Row: {
          access_basis: string
          accessed_at: string
          accessed_by: string | null
          data_type: string
          id: string
          personnel_id: string | null
          purpose: string | null
          registration_id: string | null
        }
        ComputedFields: never
        Insert: {
          access_basis: string
          accessed_at?: string
          accessed_by?: string | null
          data_type: string
          id?: string
          personnel_id?: string | null
          purpose?: string | null
          registration_id?: string | null
        }
        Update: {
          access_basis?: string
          accessed_at?: string
          accessed_by?: string | null
          data_type?: string
          id?: string
          personnel_id?: string | null
          purpose?: string | null
          registration_id?: string | null
        }
        Relationships: []
      }
      session_activity_log: {
        Row: {
          action_name: string | null
          activity_type: string
          created_at: string | null
          id: string
          metadata: Json | null
          route: string | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_name?: string | null
          activity_type: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          route?: string | null
          session_id: string
          user_id: string
        }
        Update: {
          action_name?: string | null
          activity_type?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          route?: string | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_activity_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "user_work_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_extensions: {
        Row: {
          decided_at: string | null
          decided_by: string | null
          ext_date: string
          id: string
          location_id: string
          personnel_id: string
          reason: string
          requested_at: string
          status: string
          until_at: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string | null
          decided_by?: string | null
          ext_date: string
          id?: string
          location_id: string
          personnel_id: string
          reason: string
          requested_at?: string
          status?: string
          until_at: string
        }
        Update: {
          decided_at?: string | null
          decided_by?: string | null
          ext_date?: string
          id?: string
          location_id?: string
          personnel_id?: string
          reason?: string
          requested_at?: string
          status?: string
          until_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_extensions_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_extensions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_extensions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      signin_provider_settings: {
        Row: {
          apply_facebook_enabled: boolean
          apply_google_enabled: boolean
          facebook_app_id: string | null
          google_client_id: string | null
          id: number
          staff_facebook_enabled: boolean
          staff_google_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apply_facebook_enabled?: boolean
          apply_google_enabled?: boolean
          facebook_app_id?: string | null
          google_client_id?: string | null
          id?: number
          staff_facebook_enabled?: boolean
          staff_google_enabled?: boolean
          updated_at?: string
        }
        Update: {
          apply_facebook_enabled?: boolean
          apply_google_enabled?: boolean
          facebook_app_id?: string | null
          google_client_id?: string | null
          id?: number
          staff_facebook_enabled?: boolean
          staff_google_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      signin_sheet_days: {
        Row: {
          countersign_in_geofence: boolean | null
          countersign_lat: number | null
          countersign_lng: number | null
          countersign_name: string | null
          countersign_url: string | null
          countersigned_at: string | null
          created_at: string
          document_id: string | null
          id: string
          location_id: string
          locked_by: string | null
          pdf_hash: string | null
          pdf_url: string | null
          sheet_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          countersign_in_geofence?: boolean | null
          countersign_lat?: number | null
          countersign_lng?: number | null
          countersign_name?: string | null
          countersign_url?: string | null
          countersigned_at?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          location_id: string
          locked_by?: string | null
          pdf_hash?: string | null
          pdf_url?: string | null
          sheet_date: string
          status?: string
        }
        Update: {
          countersign_in_geofence?: boolean | null
          countersign_lat?: number | null
          countersign_lng?: number | null
          countersign_name?: string | null
          countersign_url?: string | null
          countersigned_at?: string | null
          created_at?: string
          document_id?: string | null
          id?: string
          location_id?: string
          locked_by?: string | null
          pdf_hash?: string | null
          pdf_url?: string | null
          sheet_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "signin_sheet_days_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "project_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signin_sheet_days_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
        ]
      }
      signin_sheet_versions: {
        Row: {
          change_reason: string | null
          changed_by: string | null
          created_at: string
          id: string
          pdf_hash: string | null
          pdf_url: string | null
          sheet_day_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string
          id?: string
          pdf_hash?: string | null
          pdf_url?: string | null
          sheet_day_id: string
          version: number
        }
        Update: {
          change_reason?: string | null
          changed_by?: string | null
          created_at?: string
          id?: string
          pdf_hash?: string | null
          pdf_url?: string | null
          sheet_day_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "signin_sheet_versions_sheet_day_id_fkey"
            columns: ["sheet_day_id"]
            isOneToOne: false
            referencedRelation: "signin_sheet_days"
            referencedColumns: ["id"]
          },
        ]
      }
      site_checkin_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          last_used_at: string | null
          location_id: string
          personnel_id: string
          report_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_used_at?: string | null
          location_id: string
          personnel_id: string
          report_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_used_at?: string | null
          location_id?: string
          personnel_id?: string
          report_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_checkin_tokens_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_checkin_tokens_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_checkin_tokens_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      sms_blast_tokens: {
        Row: {
          created_at: string
          id: string
          max_recipients: number | null
          posting_id: string | null
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          max_recipients?: number | null
          posting_id?: string | null
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          max_recipients?: number | null
          posting_id?: string | null
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      task_order_positions: {
        Row: {
          advertised_pay_rate: number | null
          created_at: string
          headcount: number
          id: string
          notes: string | null
          position_label: string
          rate_bracket_id: string | null
          show_pay_publicly: boolean
          task_order_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advertised_pay_rate?: number | null
          created_at?: string
          headcount: number
          id?: string
          notes?: string | null
          position_label: string
          rate_bracket_id?: string | null
          show_pay_publicly?: boolean
          task_order_id: string
          updated_at?: string
        }
        Update: {
          advertised_pay_rate?: number | null
          created_at?: string
          headcount?: number
          id?: string
          notes?: string | null
          position_label?: string
          rate_bracket_id?: string | null
          show_pay_publicly?: boolean
          task_order_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_order_positions_rate_bracket_id_fkey"
            columns: ["rate_bracket_id"]
            isOneToOne: false
            referencedRelation: "project_rate_brackets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_order_positions_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "project_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assigned_to: string | null
          completed_at: string | null
          created_at: string
          created_by: string
          customer_id: string | null
          description: string | null
          due_date: string | null
          id: string
          priority: Database["public"]["Enums"]["task_priority"]
          project_id: string | null
          status: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          customer_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"]
          project_id?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          auto_clock_out_reason: string | null
          auto_clocked_out: boolean | null
          billable: boolean | null
          clock_blocked_until: string | null
          clock_in_accuracy: number | null
          clock_in_at: string | null
          clock_in_lat: number | null
          clock_in_lng: number | null
          clock_out_accuracy: number | null
          clock_out_at: string | null
          clock_out_lat: number | null
          clock_out_lng: number | null
          created_at: string
          description: string | null
          entry_date: string
          entry_source: string | null
          hourly_rate: number | null
          hours: number
          id: string
          invoice_id: string | null
          invoiced_at: string | null
          is_holiday: boolean | null
          is_locked: boolean | null
          is_on_lunch: boolean | null
          is_overhead: boolean | null
          job_order_id: string | null
          last_location_check_at: string | null
          last_location_lat: number | null
          last_location_lng: number | null
          location_id: string | null
          lunch_duration_minutes: number | null
          lunch_end_at: string | null
          lunch_start_at: string | null
          overhead_category: string | null
          overtime_hours: number | null
          personnel_id: string | null
          project_id: string
          regular_hours: number | null
          status: string | null
          updated_at: string
          user_id: string | null
          vendor_bill_id: string | null
          visit_personnel_id: string | null
          voided_at: string | null
          week_closeout_id: string | null
        }
        ComputedFields: never
        Insert: {
          auto_clock_out_reason?: string | null
          auto_clocked_out?: boolean | null
          billable?: boolean | null
          clock_blocked_until?: string | null
          clock_in_accuracy?: number | null
          clock_in_at?: string | null
          clock_in_lat?: number | null
          clock_in_lng?: number | null
          clock_out_accuracy?: number | null
          clock_out_at?: string | null
          clock_out_lat?: number | null
          clock_out_lng?: number | null
          created_at?: string
          description?: string | null
          entry_date: string
          entry_source?: string | null
          hourly_rate?: number | null
          hours: number
          id?: string
          invoice_id?: string | null
          invoiced_at?: string | null
          is_holiday?: boolean | null
          is_locked?: boolean | null
          is_on_lunch?: boolean | null
          is_overhead?: boolean | null
          job_order_id?: string | null
          last_location_check_at?: string | null
          last_location_lat?: number | null
          last_location_lng?: number | null
          location_id?: string | null
          lunch_duration_minutes?: number | null
          lunch_end_at?: string | null
          lunch_start_at?: string | null
          overhead_category?: string | null
          overtime_hours?: number | null
          personnel_id?: string | null
          project_id: string
          regular_hours?: number | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
          vendor_bill_id?: string | null
          visit_personnel_id?: string | null
          voided_at?: string | null
          week_closeout_id?: string | null
        }
        Update: {
          auto_clock_out_reason?: string | null
          auto_clocked_out?: boolean | null
          billable?: boolean | null
          clock_blocked_until?: string | null
          clock_in_accuracy?: number | null
          clock_in_at?: string | null
          clock_in_lat?: number | null
          clock_in_lng?: number | null
          clock_out_accuracy?: number | null
          clock_out_at?: string | null
          clock_out_lat?: number | null
          clock_out_lng?: number | null
          created_at?: string
          description?: string | null
          entry_date?: string
          entry_source?: string | null
          hourly_rate?: number | null
          hours?: number
          id?: string
          invoice_id?: string | null
          invoiced_at?: string | null
          is_holiday?: boolean | null
          is_locked?: boolean | null
          is_on_lunch?: boolean | null
          is_overhead?: boolean | null
          job_order_id?: string | null
          last_location_check_at?: string | null
          last_location_lat?: number | null
          last_location_lng?: number | null
          location_id?: string | null
          lunch_duration_minutes?: number | null
          lunch_end_at?: string | null
          lunch_start_at?: string | null
          overhead_category?: string | null
          overtime_hours?: number | null
          personnel_id?: string | null
          project_id?: string
          regular_hours?: number | null
          status?: string | null
          updated_at?: string
          user_id?: string | null
          vendor_bill_id?: string | null
          visit_personnel_id?: string | null
          voided_at?: string | null
          week_closeout_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_job_order_id_fkey"
            columns: ["job_order_id"]
            isOneToOne: false
            referencedRelation: "job_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_user_id_profiles_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_vendor_bill_id_fkey"
            columns: ["vendor_bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: true
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_personnel_id"]
          },
          {
            foreignKeyName: "time_entries_visit_personnel_id_fkey"
            columns: ["visit_personnel_id"]
            isOneToOne: true
            referencedRelation: "visit_personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_entries_week_closeout_id_fkey"
            columns: ["week_closeout_id"]
            isOneToOne: false
            referencedRelation: "time_week_closeouts"
            referencedColumns: ["id"]
          },
        ]
      }
      time_week_closeouts: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          created_at: string | null
          customer_id: string | null
          id: string
          notes: string | null
          project_id: string | null
          reopened_at: string | null
          reopened_by: string | null
          status: string
          updated_at: string | null
          week_end_date: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string | null
          customer_id?: string | null
          id?: string
          notes?: string | null
          project_id?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          updated_at?: string | null
          week_end_date: string
          week_start_date: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string | null
          customer_id?: string | null
          id?: string
          notes?: string | null
          project_id?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          updated_at?: string | null
          week_end_date?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "time_week_closeouts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "time_week_closeouts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      timesheet_presence_signatures: {
        Row: {
          created_at: string
          evidence: Json | null
          id: string
          location_id: string
          personnel_id: string
          request_id: string
          sign_date: string
          signature_path: string
          signed_at: string
          signed_via: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          evidence?: Json | null
          id?: string
          location_id: string
          personnel_id: string
          request_id: string
          sign_date: string
          signature_path: string
          signed_at?: string
          signed_via?: string
        }
        Update: {
          created_at?: string
          evidence?: Json | null
          id?: string
          location_id?: string
          personnel_id?: string
          request_id?: string
          sign_date?: string
          signature_path?: string
          signed_at?: string
          signed_via?: string
        }
        Relationships: [
          {
            foreignKeyName: "timesheet_presence_signatures_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheet_presence_signatures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheet_presence_signatures_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheet_presence_signatures_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "timesheet_signature_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      timesheet_signature_requests: {
        Row: {
          dates: string[] | null
          expires_at: string
          id: string
          last_sent_at: string | null
          last_sent_by: string | null
          location_id: string
          personnel_id: string
          requested_at: string
          requested_by: string
          send_count: number
          sheet_date: string
          show_times: boolean
          signed_at: string | null
          sms_error: string | null
          sms_status: string
          status: string
          token: string
          visit_personnel_id: string | null
        }
        ComputedFields: never
        Insert: {
          dates?: string[] | null
          expires_at?: string
          id?: string
          last_sent_at?: string | null
          last_sent_by?: string | null
          location_id: string
          personnel_id: string
          requested_at?: string
          requested_by: string
          send_count?: number
          sheet_date: string
          show_times?: boolean
          signed_at?: string | null
          sms_error?: string | null
          sms_status?: string
          status?: string
          token?: string
          visit_personnel_id?: string | null
        }
        Update: {
          dates?: string[] | null
          expires_at?: string
          id?: string
          last_sent_at?: string | null
          last_sent_by?: string | null
          location_id?: string
          personnel_id?: string
          requested_at?: string
          requested_by?: string
          send_count?: number
          sheet_date?: string
          show_times?: boolean
          signed_at?: string | null
          sms_error?: string | null
          sms_status?: string
          status?: string
          token?: string
          visit_personnel_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "timesheet_signature_requests_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheet_signature_requests_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timesheet_signature_requests_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      tm_ticket_line_items: {
        Row: {
          created_at: string
          description: string
          id: string
          is_taxable: boolean | null
          markup: number
          product_id: string | null
          quantity: number
          sort_order: number | null
          tm_ticket_id: string
          total: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          is_taxable?: boolean | null
          markup?: number
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          tm_ticket_id: string
          total?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_taxable?: boolean | null
          markup?: number
          product_id?: string | null
          quantity?: number
          sort_order?: number | null
          tm_ticket_id?: string
          total?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "tm_ticket_line_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tm_ticket_line_items_tm_ticket_id_fkey"
            columns: ["tm_ticket_id"]
            isOneToOne: false
            referencedRelation: "tm_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      tm_tickets: {
        Row: {
          approval_token: string | null
          change_type: Database["public"]["Enums"]["change_type"]
          created_at: string
          created_by: string | null
          created_in_field: boolean | null
          customer_id: string
          customer_rep_email: string | null
          customer_rep_name: string | null
          customer_rep_title: string | null
          description: string | null
          id: string
          notes: string | null
          project_id: string
          purchase_order_id: string | null
          signature_data: string | null
          signed_at: string | null
          status: Database["public"]["Enums"]["tm_ticket_status"]
          subtotal: number
          tax_amount: number
          tax_rate: number
          ticket_number: string
          total: number
          updated_at: string
          vendor_id: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          approval_token?: string | null
          change_type?: Database["public"]["Enums"]["change_type"]
          created_at?: string
          created_by?: string | null
          created_in_field?: boolean | null
          customer_id: string
          customer_rep_email?: string | null
          customer_rep_name?: string | null
          customer_rep_title?: string | null
          description?: string | null
          id?: string
          notes?: string | null
          project_id: string
          purchase_order_id?: string | null
          signature_data?: string | null
          signed_at?: string | null
          status?: Database["public"]["Enums"]["tm_ticket_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          ticket_number: string
          total?: number
          updated_at?: string
          vendor_id?: string | null
          work_date?: string
        }
        Update: {
          approval_token?: string | null
          change_type?: Database["public"]["Enums"]["change_type"]
          created_at?: string
          created_by?: string | null
          created_in_field?: boolean | null
          customer_id?: string
          customer_rep_email?: string | null
          customer_rep_name?: string | null
          customer_rep_title?: string | null
          description?: string | null
          id?: string
          notes?: string | null
          project_id?: string
          purchase_order_id?: string | null
          signature_data?: string | null
          signed_at?: string | null
          status?: Database["public"]["Enums"]["tm_ticket_status"]
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          ticket_number?: string
          total?: number
          updated_at?: string
          vendor_id?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "tm_tickets_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tm_tickets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tm_tickets_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tm_tickets_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      tmp_sig_xfer: {
        Row: {
          b64: string | null
          path: string
        }
        ComputedFields: never
        Insert: {
          b64?: string | null
          path: string
        }
        Update: {
          b64?: string | null
          path?: string
        }
        Relationships: []
      }
      travel_pay_rules: {
        Row: {
          created_at: string
          daily_cap_hours: number | null
          enabled: boolean
          id: string
          location_id: string | null
          pay_basis: string
          project_id: string | null
          rate_source: string
          scope: string
          threshold_minutes: number
          travel_rate: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_cap_hours?: number | null
          enabled?: boolean
          id?: string
          location_id?: string | null
          pay_basis?: string
          project_id?: string | null
          rate_source?: string
          scope: string
          threshold_minutes?: number
          travel_rate?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          daily_cap_hours?: number | null
          enabled?: boolean
          id?: string
          location_id?: string | null
          pay_basis?: string
          project_id?: string | null
          rate_source?: string
          scope?: string
          threshold_minutes?: number
          travel_rate?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "travel_pay_rules_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_pay_rules_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_trip_pay: {
        Row: {
          amount: number
          created_at: string
          pay_basis: string
          rate: number
          rate_source: string
          threshold_minutes: number
          trip_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          pay_basis: string
          rate: number
          rate_source: string
          threshold_minutes: number
          trip_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          pay_basis?: string
          rate?: number
          rate_source?: string
          threshold_minutes?: number
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_trip_pay_trip_id_fkey"
            columns: ["trip_id"]
            isOneToOne: true
            referencedRelation: "travel_trips"
            referencedColumns: ["id"]
          },
        ]
      }
      travel_trips: {
        Row: {
          approved_minutes: number | null
          auto_closed: boolean
          created_at: string
          departed_accuracy_m: number | null
          departed_at: string
          departed_lat: number | null
          departed_lng: number | null
          direction: string
          ended_accuracy_m: number | null
          ended_at: string | null
          ended_lat: number | null
          ended_lng: number | null
          estimate_minutes: number | null
          flags: string[]
          for_review: boolean
          id: string
          location_assignment_id: string
          location_id: string
          minutes: number | null
          payable_minutes: number | null
          payment_id: string | null
          personnel_id: string
          project_id: string | null
          review_note: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          vendor_bill_id: string | null
          work_date: string
        }
        ComputedFields: never
        Insert: {
          approved_minutes?: number | null
          auto_closed?: boolean
          created_at?: string
          departed_accuracy_m?: number | null
          departed_at: string
          departed_lat?: number | null
          departed_lng?: number | null
          direction: string
          ended_accuracy_m?: number | null
          ended_at?: string | null
          ended_lat?: number | null
          ended_lng?: number | null
          estimate_minutes?: number | null
          flags?: string[]
          for_review?: boolean
          id?: string
          location_assignment_id: string
          location_id: string
          minutes?: number | null
          payable_minutes?: number | null
          payment_id?: string | null
          personnel_id: string
          project_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          vendor_bill_id?: string | null
          work_date: string
        }
        Update: {
          approved_minutes?: number | null
          auto_closed?: boolean
          created_at?: string
          departed_accuracy_m?: number | null
          departed_at?: string
          departed_lat?: number | null
          departed_lng?: number | null
          direction?: string
          ended_accuracy_m?: number | null
          ended_at?: string | null
          ended_lat?: number | null
          ended_lng?: number | null
          estimate_minutes?: number | null
          flags?: string[]
          for_review?: boolean
          id?: string
          location_assignment_id?: string
          location_id?: string
          minutes?: number | null
          payable_minutes?: number | null
          payment_id?: string | null
          personnel_id?: string
          project_id?: string | null
          review_note?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          vendor_bill_id?: string | null
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "travel_trips_location_assignment_id_fkey"
            columns: ["location_assignment_id"]
            isOneToOne: false
            referencedRelation: "location_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_trips_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_trips_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "travel_trips_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      typing_indicators: {
        Row: {
          conversation_id: string
          id: string
          started_at: string | null
          user_id: string
          user_name: string
          user_type: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          started_at?: string | null
          user_id: string
          user_name: string
          user_type: string
        }
        Update: {
          conversation_id?: string
          id?: string
          started_at?: string | null
          user_id?: string
          user_name?: string
          user_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "typing_indicators_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_scope_items: {
        Row: {
          assigned_vendor_id: string | null
          created_at: string
          id: string
          jo_line_item_id: string
          notes: string | null
          quantity: number
          status: Database["public"]["Enums"]["unit_status"]
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_vendor_id?: string | null
          created_at?: string
          id?: string
          jo_line_item_id: string
          notes?: string | null
          quantity?: number
          status?: Database["public"]["Enums"]["unit_status"]
          unit_id: string
          updated_at?: string
        }
        Update: {
          assigned_vendor_id?: string | null
          created_at?: string
          id?: string
          jo_line_item_id?: string
          notes?: string | null
          quantity?: number
          status?: Database["public"]["Enums"]["unit_status"]
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_scope_items_assigned_vendor_id_fkey"
            columns: ["assigned_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_scope_items_jo_line_item_id_fkey"
            columns: ["jo_line_item_id"]
            isOneToOne: false
            referencedRelation: "job_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unit_scope_items_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "project_units"
            referencedColumns: ["id"]
          },
        ]
      }
      user_display_preferences: {
        Row: {
          created_at: string
          id: string
          show_session_earnings: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          show_session_earnings?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          show_session_earnings?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          can_add: boolean | null
          can_delete: boolean | null
          can_edit: boolean | null
          can_view: boolean | null
          created_at: string | null
          id: string
          module: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_add?: boolean | null
          can_delete?: boolean | null
          can_edit?: boolean | null
          can_view?: boolean | null
          created_at?: string | null
          id?: string
          module: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          can_add?: boolean | null
          can_delete?: boolean | null
          can_edit?: boolean | null
          can_view?: boolean | null
          created_at?: string | null
          id?: string
          module?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_sensitive_permissions: {
        Row: {
          can_view_billing_rates: boolean | null
          can_view_cost_rates: boolean | null
          can_view_margins: boolean | null
          can_view_personnel_pay_rates: boolean | null
          created_at: string | null
          id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_view_billing_rates?: boolean | null
          can_view_cost_rates?: boolean | null
          can_view_margins?: boolean | null
          can_view_personnel_pay_rates?: boolean | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          can_view_billing_rates?: boolean | null
          can_view_cost_rates?: boolean | null
          can_view_margins?: boolean | null
          can_view_personnel_pay_rates?: boolean | null
          created_at?: string | null
          id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_work_sessions: {
        Row: {
          clock_in_type: string | null
          created_at: string | null
          id: string
          idle_corrected_at: string | null
          idle_correction_version: number
          is_active: boolean | null
          session_end: string | null
          session_start: string
          total_active_seconds: number | null
          total_idle_seconds: number | null
          updated_at: string | null
          user_email: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clock_in_type?: string | null
          created_at?: string | null
          id?: string
          idle_corrected_at?: string | null
          idle_correction_version?: number
          is_active?: boolean | null
          session_end?: string | null
          session_start?: string
          total_active_seconds?: number | null
          total_idle_seconds?: number | null
          updated_at?: string | null
          user_email: string
          user_id: string
        }
        Update: {
          clock_in_type?: string | null
          created_at?: string | null
          id?: string
          idle_corrected_at?: string | null
          idle_correction_version?: number
          is_active?: boolean | null
          session_end?: string | null
          session_start?: string
          total_active_seconds?: number | null
          total_idle_seconds?: number | null
          updated_at?: string | null
          user_email?: string
          user_id?: string
        }
        Relationships: []
      }
      variance_resolutions: {
        Row: {
          created_at: string
          id: string
          kind: string
          note: string | null
          personnel_id: string
          project_id: string
          resolution: string
          resolved_by: string | null
          var_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          note?: string | null
          personnel_id: string
          project_id: string
          resolution: string
          resolved_by?: string | null
          var_date: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          note?: string | null
          personnel_id?: string
          project_id?: string
          resolution?: string
          resolved_by?: string | null
          var_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "variance_resolutions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variance_resolutions_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "variance_resolutions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bill_attachments: {
        Row: {
          bill_id: string
          created_at: string | null
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          created_at?: string | null
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          uploaded_by?: string | null
        }
        Update: {
          bill_id?: string
          created_at?: string | null
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bill_attachments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bill_line_items: {
        Row: {
          bill_id: string
          category_id: string | null
          created_at: string
          description: string
          id: string
          jo_line_item_id: string | null
          po_addendum_line_item_id: string | null
          po_line_item_id: string | null
          project_id: string | null
          qb_product_mapping_id: string | null
          quantity: number
          total: number
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          bill_id: string
          category_id?: string | null
          created_at?: string
          description: string
          id?: string
          jo_line_item_id?: string | null
          po_addendum_line_item_id?: string | null
          po_line_item_id?: string | null
          project_id?: string | null
          qb_product_mapping_id?: string | null
          quantity?: number
          total?: number
          unit_cost?: number
        }
        Update: {
          bill_id?: string
          category_id?: string | null
          created_at?: string
          description?: string
          id?: string
          jo_line_item_id?: string | null
          po_addendum_line_item_id?: string | null
          po_line_item_id?: string | null
          project_id?: string | null
          qb_product_mapping_id?: string | null
          quantity?: number
          total?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bill_line_items_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_jo_line_item_id_fkey"
            columns: ["jo_line_item_id"]
            isOneToOne: false
            referencedRelation: "job_order_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_po_addendum_line_item_id_fkey"
            columns: ["po_addendum_line_item_id"]
            isOneToOne: false
            referencedRelation: "po_addendum_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_po_line_item_id_fkey"
            columns: ["po_line_item_id"]
            isOneToOne: false
            referencedRelation: "po_line_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bill_line_items_qb_product_mapping_id_fkey"
            columns: ["qb_product_mapping_id"]
            isOneToOne: false
            referencedRelation: "qb_product_service_mappings"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bill_payment_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id: string
          payment_id: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name: string
          file_path: string
          file_size: number
          file_type: string
          id?: string
          payment_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_path?: string
          file_size?: number
          file_type?: string
          id?: string
          payment_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bill_payment_attachments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "vendor_bill_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bill_payments: {
        Row: {
          amount: number
          bill_id: string
          created_at: string
          id: string
          notes: string | null
          payment_date: string
          payment_method: string
          quickbooks_payment_id: string | null
          reference_number: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          bill_id: string
          created_at?: string
          id?: string
          notes?: string | null
          payment_date: string
          payment_method?: string
          quickbooks_payment_id?: string | null
          reference_number?: string | null
        }
        Update: {
          amount?: number
          bill_id?: string
          created_at?: string
          id?: string
          notes?: string | null
          payment_date?: string
          payment_method?: string
          quickbooks_payment_id?: string | null
          reference_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bill_payments_bill_id_fkey"
            columns: ["bill_id"]
            isOneToOne: false
            referencedRelation: "vendor_bills"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_bills: {
        Row: {
          account: string | null
          bill_date: string
          class: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          due_date: string
          id: string
          location: string | null
          memo: string | null
          notes: string | null
          number: string
          paid_amount: number
          purchase_order_id: string | null
          purchase_order_number: string | null
          remaining_amount: number
          status: Database["public"]["Enums"]["vendor_bill_status"]
          submitted_at: string | null
          submitted_by_vendor: boolean | null
          subtotal: number
          tax_amount: number
          tax_rate: number
          total: number
          updated_at: string
          vendor_id: string
          vendor_name: string
        }
        ComputedFields: never
        Insert: {
          account?: string | null
          bill_date: string
          class?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date: string
          id?: string
          location?: string | null
          memo?: string | null
          notes?: string | null
          number: string
          paid_amount?: number
          purchase_order_id?: string | null
          purchase_order_number?: string | null
          remaining_amount?: number
          status?: Database["public"]["Enums"]["vendor_bill_status"]
          submitted_at?: string | null
          submitted_by_vendor?: boolean | null
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          vendor_id: string
          vendor_name: string
        }
        Update: {
          account?: string | null
          bill_date?: string
          class?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_date?: string
          id?: string
          location?: string | null
          memo?: string | null
          notes?: string | null
          number?: string
          paid_amount?: number
          purchase_order_id?: string | null
          purchase_order_number?: string | null
          remaining_amount?: number
          status?: Database["public"]["Enums"]["vendor_bill_status"]
          submitted_at?: string | null
          submitted_by_vendor?: boolean | null
          subtotal?: number
          tax_amount?: number
          tax_rate?: number
          total?: number
          updated_at?: string
          vendor_id?: string
          vendor_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_bills_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_bills_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_documents: {
        Row: {
          created_at: string | null
          document_name: string
          document_type: string
          document_url: string
          expiry_date: string | null
          id: string
          uploaded_at: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          document_name: string
          document_type: string
          document_url: string
          expiry_date?: string | null
          id?: string
          uploaded_at?: string | null
          vendor_id: string
        }
        Update: {
          created_at?: string | null
          document_name?: string
          document_type?: string
          document_url?: string
          expiry_date?: string | null
          id?: string
          uploaded_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_documents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_invitations: {
        Row: {
          accepted_at: string | null
          created_at: string | null
          email: string
          expires_at: string
          id: string
          invited_by: string
          status: string
          token: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string | null
          email: string
          expires_at?: string
          id?: string
          invited_by: string
          status?: string
          token?: string
          vendor_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          status?: string
          token?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_invitations_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_onboarding_documents: {
        Row: {
          created_at: string | null
          document_type: string
          expiry_date: string | null
          file_name: string
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          uploaded_at: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          document_type: string
          expiry_date?: string | null
          file_name: string
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          uploaded_at?: string | null
          vendor_id: string
        }
        Update: {
          created_at?: string | null
          document_type?: string
          expiry_date?: string | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          uploaded_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_onboarding_documents_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_onboarding_tokens: {
        Row: {
          created_at: string | null
          expires_at: string
          id: string
          token: string
          used_at: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
          vendor_id: string
        }
        Update: {
          created_at?: string | null
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_onboarding_tokens_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendors: {
        Row: {
          account_number: string | null
          address: string | null
          bank_account_number: string | null
          bank_account_type: string | null
          bank_name: string | null
          bank_routing_number: string | null
          billing_rate: number | null
          business_type: string | null
          citizenship_status: string | null
          city: string | null
          company: string | null
          contact_name: string | null
          contact_title: string | null
          created_at: string
          default_expense_category_id: string | null
          deleted_at: string | null
          deleted_by: string | null
          email: string
          id: string
          immigration_status: string | null
          insurance_expiry: string | null
          is_active: boolean | null
          is_staffing_agency: boolean
          itin: string | null
          license_number: string | null
          logo_url: string | null
          merge_reason: string | null
          merged_at: string | null
          merged_by: string | null
          merged_into_id: string | null
          name: string
          notes: string | null
          onboarding_completed_at: string | null
          onboarding_status: string | null
          opening_balance: number | null
          payment_terms: string | null
          phone: string | null
          rating: number | null
          signup_token: string
          specialty: string | null
          state: string | null
          status: Database["public"]["Enums"]["vendor_status"]
          tax_id: string | null
          track_1099: boolean | null
          updated_at: string
          user_id: string | null
          vendor_agreement_signature: string | null
          vendor_agreement_signed_at: string | null
          vendor_type: Database["public"]["Enums"]["vendor_type"]
          w9_on_file: boolean | null
          w9_signature: string | null
          w9_signed_at: string | null
          website: string | null
          years_in_business: number | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          account_number?: string | null
          address?: string | null
          bank_account_number?: string | null
          bank_account_type?: string | null
          bank_name?: string | null
          bank_routing_number?: string | null
          billing_rate?: number | null
          business_type?: string | null
          citizenship_status?: string | null
          city?: string | null
          company?: string | null
          contact_name?: string | null
          contact_title?: string | null
          created_at?: string
          default_expense_category_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email: string
          id?: string
          immigration_status?: string | null
          insurance_expiry?: string | null
          is_active?: boolean | null
          is_staffing_agency?: boolean
          itin?: string | null
          license_number?: string | null
          logo_url?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          name: string
          notes?: string | null
          onboarding_completed_at?: string | null
          onboarding_status?: string | null
          opening_balance?: number | null
          payment_terms?: string | null
          phone?: string | null
          rating?: number | null
          signup_token?: string
          specialty?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["vendor_status"]
          tax_id?: string | null
          track_1099?: boolean | null
          updated_at?: string
          user_id?: string | null
          vendor_agreement_signature?: string | null
          vendor_agreement_signed_at?: string | null
          vendor_type?: Database["public"]["Enums"]["vendor_type"]
          w9_on_file?: boolean | null
          w9_signature?: string | null
          w9_signed_at?: string | null
          website?: string | null
          years_in_business?: number | null
          zip?: string | null
        }
        Update: {
          account_number?: string | null
          address?: string | null
          bank_account_number?: string | null
          bank_account_type?: string | null
          bank_name?: string | null
          bank_routing_number?: string | null
          billing_rate?: number | null
          business_type?: string | null
          citizenship_status?: string | null
          city?: string | null
          company?: string | null
          contact_name?: string | null
          contact_title?: string | null
          created_at?: string
          default_expense_category_id?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string
          id?: string
          immigration_status?: string | null
          insurance_expiry?: string | null
          is_active?: boolean | null
          is_staffing_agency?: boolean
          itin?: string | null
          license_number?: string | null
          logo_url?: string | null
          merge_reason?: string | null
          merged_at?: string | null
          merged_by?: string | null
          merged_into_id?: string | null
          name?: string
          notes?: string | null
          onboarding_completed_at?: string | null
          onboarding_status?: string | null
          opening_balance?: number | null
          payment_terms?: string | null
          phone?: string | null
          rating?: number | null
          signup_token?: string
          specialty?: string | null
          state?: string | null
          status?: Database["public"]["Enums"]["vendor_status"]
          tax_id?: string | null
          track_1099?: boolean | null
          updated_at?: string
          user_id?: string | null
          vendor_agreement_signature?: string | null
          vendor_agreement_signed_at?: string | null
          vendor_type?: Database["public"]["Enums"]["vendor_type"]
          w9_on_file?: boolean | null
          w9_signature?: string | null
          w9_signed_at?: string | null
          website?: string | null
          years_in_business?: number | null
          zip?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendors_default_expense_category_id_fkey"
            columns: ["default_expense_category_id"]
            isOneToOne: false
            referencedRelation: "expense_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendors_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      visit_personnel: {
        Row: {
          accuracy_m: number | null
          actual_in_at: string | null
          actual_out_at: string | null
          auto_close_reason: string | null
          auto_closed_at: string | null
          checked_in_at: string | null
          checked_in_by: string | null
          checked_out_at: string | null
          demobe_task_order_id: string | null
          distance_m: number | null
          early_in_reason: string | null
          early_out_reason: string | null
          id: string
          in_geofence: boolean | null
          late_ack_at: string | null
          late_ack_by: string | null
          late_ack_reason: string | null
          late_minutes: number | null
          late_reason: string | null
          manual_time_override: boolean
          offsite_approved_at: string | null
          offsite_approved_by: string | null
          offsite_reason: string | null
          personnel_id: string
          reported_out_at: string | null
          scheduled_end_at: string | null
          scheduled_start_at: string | null
          selfie_url: string | null
          signature_evidence: Json | null
          signature_url: string | null
          signed_at: string | null
          synced_late: boolean
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          actual_in_at?: string | null
          actual_out_at?: string | null
          auto_close_reason?: string | null
          auto_closed_at?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_out_at?: string | null
          demobe_task_order_id?: string | null
          distance_m?: number | null
          early_in_reason?: string | null
          early_out_reason?: string | null
          id?: string
          in_geofence?: boolean | null
          late_ack_at?: string | null
          late_ack_by?: string | null
          late_ack_reason?: string | null
          late_minutes?: number | null
          late_reason?: string | null
          manual_time_override?: boolean
          offsite_approved_at?: string | null
          offsite_approved_by?: string | null
          offsite_reason?: string | null
          personnel_id: string
          reported_out_at?: string | null
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          selfie_url?: string | null
          signature_evidence?: Json | null
          signature_url?: string | null
          signed_at?: string | null
          synced_late?: boolean
          visit_id: string
        }
        Update: {
          accuracy_m?: number | null
          actual_in_at?: string | null
          actual_out_at?: string | null
          auto_close_reason?: string | null
          auto_closed_at?: string | null
          checked_in_at?: string | null
          checked_in_by?: string | null
          checked_out_at?: string | null
          demobe_task_order_id?: string | null
          distance_m?: number | null
          early_in_reason?: string | null
          early_out_reason?: string | null
          id?: string
          in_geofence?: boolean | null
          late_ack_at?: string | null
          late_ack_by?: string | null
          late_ack_reason?: string | null
          late_minutes?: number | null
          late_reason?: string | null
          manual_time_override?: boolean
          offsite_approved_at?: string | null
          offsite_approved_by?: string | null
          offsite_reason?: string | null
          personnel_id?: string
          reported_out_at?: string | null
          scheduled_end_at?: string | null
          scheduled_start_at?: string | null
          selfie_url?: string | null
          signature_evidence?: Json | null
          signature_url?: string | null
          signed_at?: string | null
          synced_late?: boolean
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_personnel_demobe_task_order_id_fkey"
            columns: ["demobe_task_order_id"]
            isOneToOne: false
            referencedRelation: "location_task_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "location_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_id"]
          },
        ]
      }
      visit_photos: {
        Row: {
          caption: string | null
          created_by: string | null
          id: string
          lat: number | null
          lng: number | null
          photo_url: string
          taken_at: string
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_by?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          photo_url: string
          taken_at?: string
          visit_id: string
        }
        Update: {
          caption?: string | null
          created_by?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          photo_url?: string
          taken_at?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_photos_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "location_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_photos_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_id"]
          },
        ]
      }
      visit_purchases: {
        Row: {
          amount: number | null
          created_at: string
          created_by: string | null
          id: string
          note: string | null
          receipt_url: string | null
          vendor: string | null
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          receipt_url?: string | null
          vendor?: string | null
          visit_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string | null
          receipt_url?: string | null
          vendor?: string | null
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_purchases_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "location_visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_purchases_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "personnel_location_trail"
            referencedColumns: ["visit_id"]
          },
        ]
      }
      watchdog_actions: {
        Row: {
          action_type: string
          after: Json | null
          before: Json | null
          created_at: string
          id: string
          incident_id: string | null
          performed_by: string
          target: Json | null
          undone_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          incident_id?: string | null
          performed_by?: string
          target?: Json | null
          undone_at?: string | null
        }
        Update: {
          action_type?: string
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          incident_id?: string | null
          performed_by?: string
          target?: Json | null
          undone_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "watchdog_actions_incident_id_fkey"
            columns: ["incident_id"]
            isOneToOne: false
            referencedRelation: "watchdog_incidents"
            referencedColumns: ["id"]
          },
        ]
      }
      watchdog_incidents: {
        Row: {
          created_at: string
          diagnosis: string | null
          error_code: string | null
          event_count: number
          event_type: string | null
          field_id: string | null
          first_seen: string
          form_template_id: string | null
          id: string
          job_posting_id: string | null
          last_seen: string
          recommended_action: Json | null
          sample_message: string | null
          session_count: number
          severity: string
          signature: string
          stage: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          diagnosis?: string | null
          error_code?: string | null
          event_count?: number
          event_type?: string | null
          field_id?: string | null
          first_seen?: string
          form_template_id?: string | null
          id?: string
          job_posting_id?: string | null
          last_seen?: string
          recommended_action?: Json | null
          sample_message?: string | null
          session_count?: number
          severity?: string
          signature: string
          stage?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          diagnosis?: string | null
          error_code?: string | null
          event_count?: number
          event_type?: string | null
          field_id?: string | null
          first_seen?: string
          form_template_id?: string | null
          id?: string
          job_posting_id?: string | null
          last_seen?: string
          recommended_action?: Json | null
          sample_message?: string | null
          session_count?: number
          severity?: string
          signature?: string
          stage?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      watchdog_settings: {
        Row: {
          alert_email: string | null
          alert_phone: string | null
          auto_fix_enabled: boolean
          auto_recovery_sms_enabled: boolean
          cooldown_hours: number
          created_at: string
          enabled: boolean
          hourly_sweep_enabled: boolean
          id: number
          last_run_at: string | null
          last_run_trigger: string | null
          pending_run: boolean
          running: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_email?: string | null
          alert_phone?: string | null
          auto_fix_enabled?: boolean
          auto_recovery_sms_enabled?: boolean
          cooldown_hours?: number
          created_at?: string
          enabled?: boolean
          hourly_sweep_enabled?: boolean
          id?: number
          last_run_at?: string | null
          last_run_trigger?: string | null
          pending_run?: boolean
          running?: boolean
          updated_at?: string
        }
        Update: {
          alert_email?: string | null
          alert_phone?: string | null
          auto_fix_enabled?: boolean
          auto_recovery_sms_enabled?: boolean
          cooldown_hours?: number
          created_at?: string
          enabled?: boolean
          hourly_sweep_enabled?: boolean
          id?: number
          last_run_at?: string | null
          last_run_trigger?: string | null
          pending_run?: boolean
          running?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      weather_logs: {
        Row: {
          conditions: string | null
          created_at: string | null
          id: string
          location: string
          log_date: string
          notes: string | null
          precipitation: number | null
          project_id: string | null
          temperature_high: number | null
          temperature_low: number | null
          wind_speed: number | null
          work_suitable: boolean | null
        }
        ComputedFields: never
        Insert: {
          conditions?: string | null
          created_at?: string | null
          id?: string
          location: string
          log_date?: string
          notes?: string | null
          precipitation?: number | null
          project_id?: string | null
          temperature_high?: number | null
          temperature_low?: number | null
          wind_speed?: number | null
          work_suitable?: boolean | null
        }
        Update: {
          conditions?: string | null
          created_at?: string | null
          id?: string
          location?: string
          log_date?: string
          notes?: string | null
          precipitation?: number | null
          project_id?: string | null
          temperature_high?: number | null
          temperature_low?: number | null
          wind_speed?: number | null
          work_suitable?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "weather_logs_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      week_closeouts: {
        Row: {
          closed_at: string
          closed_by: string | null
          id: string
          project_id: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by?: string | null
          id?: string
          project_id: string
          week_start: string
        }
        Update: {
          closed_at?: string
          closed_by?: string | null
          id?: string
          project_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "week_closeouts_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_labor_invoice_sources: {
        Row: {
          created_at: string | null
          id: string
          project_labor_expense_id: string
          weekly_labor_invoice_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          project_labor_expense_id: string
          weekly_labor_invoice_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          project_labor_expense_id?: string
          weekly_labor_invoice_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_labor_invoice_sources_project_labor_expense_id_fkey"
            columns: ["project_labor_expense_id"]
            isOneToOne: false
            referencedRelation: "project_labor_expenses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_labor_invoice_sources_weekly_labor_invoice_id_fkey"
            columns: ["weekly_labor_invoice_id"]
            isOneToOne: false
            referencedRelation: "weekly_labor_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_labor_invoices: {
        Row: {
          created_at: string | null
          customer_id: string
          id: string
          invoice_id: string
          project_id: string
          week_end_date: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          customer_id: string
          id?: string
          invoice_id: string
          project_id: string
          week_end_date: string
          week_start_date: string
        }
        Update: {
          created_at?: string | null
          customer_id?: string
          id?: string
          invoice_id?: string
          project_id?: string
          week_end_date?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_labor_invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_labor_invoices_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_labor_invoices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      worker_messages: {
        Row: {
          body: string
          channel: string
          checkin_id: string | null
          created_at: string
          error: string | null
          fallback_of: string | null
          id: string
          kind: string
          location_id: string | null
          media_path: string | null
          personnel_id: string | null
          provider_id: string | null
          status: string
          status_at: string
          subject: string | null
          to_hint: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          channel: string
          checkin_id?: string | null
          created_at?: string
          error?: string | null
          fallback_of?: string | null
          id?: string
          kind: string
          location_id?: string | null
          media_path?: string | null
          personnel_id?: string | null
          provider_id?: string | null
          status?: string
          status_at?: string
          subject?: string | null
          to_hint?: string | null
        }
        Update: {
          body?: string
          channel?: string
          checkin_id?: string | null
          created_at?: string
          error?: string | null
          fallback_of?: string | null
          id?: string
          kind?: string
          location_id?: string | null
          media_path?: string | null
          personnel_id?: string | null
          provider_id?: string | null
          status?: string
          status_at?: string
          subject?: string | null
          to_hint?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "worker_messages_checkin_id_fkey"
            columns: ["checkin_id"]
            isOneToOne: false
            referencedRelation: "assignment_checkins"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_messages_fallback_of_fkey"
            columns: ["fallback_of"]
            isOneToOne: false
            referencedRelation: "worker_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_messages_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_messages_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "worker_messages_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      zip_centroids: {
        Row: {
          lat: number
          lng: number
          zip: string
        }
        ComputedFields: never
        Insert: {
          lat: number
          lng: number
          zip: string
        }
        Update: {
          lat?: number
          lng?: number
          zip?: string
        }
        Relationships: []
      }
      zip_codes: {
        Row: {
          city: string
          state: string
          zip: string
        }
        ComputedFields: never
        Insert: {
          city: string
          state: string
          zip: string
        }
        Update: {
          city?: string
          state?: string
          zip?: string
        }
        Relationships: []
      }
    }
    Views: {
      personnel_current_status: {
        Row: {
          effective_at: string | null
          first_name: string | null
          last_name: string | null
          note: string | null
          personnel_id: string | null
          project_id: string | null
          project_name: string | null
          set_by: string | null
          status: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "personnel_status_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_status_log_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_status_log_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_directory: {
        Row: {
          first_name: string | null
          id: string | null
          last_name: string | null
          photo_url: string | null
          status: Database["public"]["Enums"]["personnel_status"] | null
        }
        ComputedFields: never
        Insert: {
          first_name?: string | null
          id?: string | null
          last_name?: string | null
          photo_url?: string | null
          status?: Database["public"]["Enums"]["personnel_status"] | null
        }
        Update: {
          first_name?: string | null
          id?: string | null
          last_name?: string | null
          photo_url?: string | null
          status?: Database["public"]["Enums"]["personnel_status"] | null
        }
        Relationships: []
      }
      personnel_location_trail: {
        Row: {
          actual_in_at: string | null
          actual_out_at: string | null
          checked_in_by: string | null
          crew_id: string | null
          first_name: string | null
          hours: number | null
          in_at: string | null
          last_name: string | null
          location_id: string | null
          location_name: string | null
          out_at: string | null
          personnel_id: string | null
          project_id: string | null
          signature_url: string | null
          visit_id: string | null
          visit_personnel_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "location_visits_crew_id_fkey"
            columns: ["crew_id"]
            isOneToOne: false
            referencedRelation: "crews"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_visits_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "project_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_locations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_personnel_personnel_id_fkey"
            columns: ["personnel_id"]
            isOneToOne: false
            referencedRelation: "personnel_directory"
            referencedColumns: ["id"]
          },
        ]
      }
      public_task_order_positions: {
        Row: {
          advertised_pay_rate: number | null
          headcount: number | null
          id: string | null
          position_label: string | null
          task_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          advertised_pay_rate?: never
          headcount?: number | null
          id?: string | null
          position_label?: string | null
          task_order_id?: string | null
        }
        Update: {
          advertised_pay_rate?: never
          headcount?: number | null
          id?: string | null
          position_label?: string | null
          task_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_order_positions_task_order_id_fkey"
            columns: ["task_order_id"]
            isOneToOne: false
            referencedRelation: "project_task_orders"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _agency_audit: {
        Args: { p_action: string; p_meta: Json; p_proposal: string }
        Returns: undefined
      }
      _agency_company_docs: { Args: { p_task_order: string }; Returns: Json }
      _agency_invoice_rows: {
        Args: { p_staff: boolean; p_vendor: string }
        Returns: Json
      }
      _agency_pay_refuse: {
        Args: { p_personnel: string; p_what: string }
        Returns: undefined
      }
      _agency_place: {
        Args: {
          p_active: boolean
          p_by: string
          p_location: string
          p_person: string
          p_role: string
        }
        Returns: string
      }
      _agency_reqs_met: { Args: { p: Json }; Returns: boolean }
      _agency_roster_state: {
        Args: { p_location: string; p_personnel: string }
        Returns: string
      }
      _agency_sha: { Args: { p: Json }; Returns: string }
      _agency_staff_bell: {
        Args: {
          p_message: string
          p_related: string
          p_title: string
          p_type: string
          p_vendor: string
        }
        Returns: undefined
      }
      _agency_to_snapshot: { Args: { p_id: string }; Returns: Json }
      _agency_week: {
        Args: { p_task_order: string; p_week_start: string }
        Returns: Json
      }
      _agency_week_audit: {
        Args: { p_action: string; p_meta: Json; p_task_order: string }
        Returns: undefined
      }
      _agency_week_rows: { Args: { p_vendor: string }; Returns: Json }
      _agency_week_state: {
        Args: { p_task_order: string; p_week_start: string }
        Returns: Json
      }
      _agency_worker_reqs: {
        Args: {
          p_attested: Json
          p_ff: Json
          p_personnel: string
          p_task_order: string
        }
        Returns: Json
      }
      _archived_purge_snapshot: { Args: { p_ids: string[] }; Returns: Json }
      _attempt_lock: {
        Args: {
          p_contact: string
          p_ip: string
          p_link_kind: string
          p_person_id: string
          p_person_type: string
          p_reason: string
          p_scope: string
          p_subjects: string[]
        }
        Returns: number
      }
      _attempt_window_wait: {
        Args: {
          p_action: string
          p_max: number
          p_subject: string
          p_window: string
        }
        Returns: number
      }
      _closed_site_end: {
        Args: { p_location: string }
        Returns: {
          end_date: string
          end_source: string
          tz: string
        }[]
      }
      _guard_punch_recount: {
        Args: { p_in: string; p_out: string; p_stay: string }
        Returns: undefined
      }
      _hygiene_applicant_candidates: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      _hygiene_personnel_candidates: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      _invite_application_status: {
        Args: { p_application: string }
        Returns: Json
      }
      _invite_candidates_core: {
        Args: { p_position_id?: string; p_posting_id: string }
        Returns: {
          applicant_id: string
          availability_status: string
          available_from: string
          first_name: string
          full_name: string
          has_consent: boolean
          hidden_reason: string
          invited_at: string
          key: string
          kind: string
          lang: string
          last_applied_on: string
          last_project_name: string
          last_worked_on: string
          match_reason: string
          miles: number
          on_bench: boolean
          personnel_id: string
          phone: string
          profile_complete: boolean
          rating: number
          skill_match: boolean
        }[]
      }
      _invite_link_claim: {
        Args: {
          p_batch: string
          p_code_hash: string
          p_dry_run?: boolean
          p_key: string
          p_lang: string
          p_msg_position: string
          p_phone: string
          p_position: string
          p_posting: string
          p_source: string
          p_user: string
        }
        Returns: Json
      }
      _invite_link_open: { Args: { p_code: string }; Returns: Json }
      _invite_send_rows: {
        Args: { p_keys: string[]; p_position_id: string; p_posting_id: string }
        Returns: {
          applicant_id: string
          first_name: string
          full_name: string
          has_consent: boolean
          hidden_reason: string
          key: string
          kind: string
          lang: string
          miles: number
          msg_pay: number
          msg_position_id: string
          msg_position_label: string
          on_bench: boolean
          personnel_id: string
          phone: string
        }[]
      }
      _is_staff_manager: { Args: Record<PropertyKey, never>; Returns: boolean }
      _is_subcontractor_link: {
        Args: {
          p_first: string
          p_last: string
          p_linked: string
          v_id: string
          v_name: string
          v_portal: boolean
          v_type: string
        }
        Returns: boolean
      }
      _link_device_ok: {
        Args: { p_contacts: string[]; p_devices: string[] }
        Returns: boolean
      }
      _link_device_ok_long: {
        Args: { p_contacts: string[]; p_devices: string[] }
        Returns: boolean
      }
      _name_tokens_shared: { Args: { a: string; b: string }; Returns: number }
      _names_similar: {
        Args: { f1: string; f2: string; l1: string; l2: string }
        Returns: boolean
      }
      _needs_face_consent: { Args: { p_personnel: string }; Returns: boolean }
      _onboarding_draft_person: {
        Args: { p_devices: string[]; p_token: string }
        Returns: string
      }
      _personnel_merge_card: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["personnel"]["Row"],
            Database["public"]["Tables"]["personnel"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      _personnel_merge_may: {
        Args: { p_admin_only: boolean }
        Returns: boolean
      }
      _personnel_merge_overlaps: {
        Args: { p_primary: string; p_secondary: string }
        Returns: Json
      }
      _personnel_merge_targets: {
        Args: Record<PropertyKey, never>
        Returns: {
          col: string
          cond: string
          ord: number
          tbl: string
        }[]
      }
      _place_on_site: {
        Args: {
          p_allow_pending?: boolean
          p_application: string
          p_by: string
          p_location: string
          p_person: string
          p_role: string
        }
        Returns: string
      }
      _profile_gaps_core: {
        Args: { p_id: string; p_posting_id?: string; p_type: string }
        Returns: {
          gap: string
          level: string
          ord: number
          reason: string
        }[]
      }
      _project_notice_blocked: {
        Args: {
          p_location_id: string
          p_personnel_ids: string[]
          p_project_id: string
        }
        Returns: string[]
      }
      _punch_bind_device: {
        Args: { p_device: string; p_personnel: string }
        Returns: undefined
      }
      _punch_contacts: { Args: { p_personnel: string }; Returns: string[] }
      _punch_core:
        | {
            Args: {
              p_accuracy: number
              p_at: string
              p_lat: number
              p_lng: number
              p_location: string
              p_override_reason: string
              p_personnel: string
            }
            Returns: Json
          }
        | {
            Args: {
              p_accuracy: number
              p_at: string
              p_early_reason?: string
              p_lat: number
              p_late_reason?: string
              p_lng: number
              p_location: string
              p_override_reason: string
              p_personnel: string
            }
            Returns: Json
          }
      _punch_device_state: {
        Args: { p_devices: string[]; p_personnel: string }
        Returns: Json
      }
      _recall_candidates_core: {
        Args: { p_task_order_id: string }
        Returns: {
          already_applied: boolean
          applicant_id: string
          availability_status: string
          availability_updated_at: string
          available_from: string
          can_text: boolean
          cant_text_reason: string
          first_name: string
          full_name: string
          invited_at: string
          last_project_name: string
          last_worked_on: string
          match_reason: string
          miles: number
          on_bench: boolean
          personnel_id: string
          phone: string
          position_id: string
          position_label: string
          rank: number
          rating: number
        }[]
      }
      _recruiting_metrics_core: {
        Args: { p_days: number; p_project_id: string }
        Returns: Json
      }
      _refresh_punch_attendance: {
        Args: { p_stay: string }
        Returns: undefined
      }
      _request_roster_backfill: {
        Args: { p_by: string; p_dry: boolean; p_request: string }
        Returns: Json
      }
      _shift_end_for: {
        Args: { p_in: string; p_location: string }
        Returns: string
      }
      _shift_start_for: {
        Args: { p_at: string; p_location: string }
        Returns: string
      }
      accept_invitation: {
        Args: { _invitation_id: string; _user_id: string }
        Returns: Json
      }
      acknowledge_onboarding_email_change: {
        Args: { p_personnel_id: string }
        Returns: undefined
      }
      admin_get_personnel_banking: {
        Args: { _personnel_id: string }
        Returns: {
          bank_account_last4: string
          bank_account_number: string
          bank_account_type: string
          bank_name: string
          bank_routing_number: string
          banking_info_updated_at: string
        }[]
      }
      admin_notify_once: {
        Args: {
          p_minutes: number
          p_related_id: string
          p_rows: Json
          p_type: string
        }
        Returns: number
      }
      agency_accept_terms: {
        Args: {
          p_name: string
          p_sha256: string
          p_signature: string
          p_task_order: string
          p_title: string
          p_version: number
        }
        Returns: Json
      }
      agency_gate_probe: { Args: Record<PropertyKey, never>; Returns: boolean }
      agency_hours_portal: {
        Args: { p_task_order: string; p_week_start: string }
        Returns: Json
      }
      agency_hours_question: {
        Args: {
          p_message: string
          p_personnel: string
          p_task_order: string
          p_week_start: string
        }
        Returns: Json
      }
      agency_invoice_decide: {
        Args: { p_approve: boolean; p_id: string; p_note: string }
        Returns: Json
      }
      agency_invoice_payment: {
        Args: {
          p_amount: number
          p_date: string
          p_invoice: string
          p_method: string
          p_reference: string
        }
        Returns: Json
      }
      agency_invoice_submit: {
        Args: {
          p_number: string
          p_task_order: string
          p_total: number
          p_week_start: string
        }
        Returns: Json
      }
      agency_invoice_tracker_portal: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      agency_invoice_tracker_staff: {
        Args: { p_vendor: string }
        Returns: Json
      }
      agency_invoices_portal: { Args: { p_task_order: string }; Returns: Json }
      agency_invoices_staff: { Args: { p_vendor: string }; Returns: Json }
      agency_ops_attendance: {
        Args: { _from: string; _location: string; _to: string }
        Returns: {
          first_name: string
          hours: number
          in_at: string
          last_name: string
          local_day: string
          on_site: boolean
          out_at: string
          personnel_id: string
          signed: boolean
          visit_personnel_id: string
        }[]
      }
      agency_ops_location_ok: { Args: { _location: string }; Returns: boolean }
      agency_ops_locations: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_count: number
          city: string
          location_id: string
          location_name: string
          project_id: string
          project_name: string
          state: string
          status: string
          timezone: string
        }[]
      }
      agency_ops_people_ok: {
        Args: { _location: string; _personnel: string[] }
        Returns: boolean
      }
      agency_ops_roster: {
        Args: { _location: string }
        Returns: {
          arrived_today: boolean
          checkin: string
          first_name: string
          last_name: string
          personnel_id: string
          role_label: string
          roster: string
        }[]
      }
      agency_personnel_among: {
        Args: { p_ids: string[] }
        Returns: {
          agency: string
          personnel_id: string
        }[]
      }
      agency_portal_me: { Args: Record<PropertyKey, never>; Returns: Json }
      agency_portal_overview: {
        Args: { p_date?: string; p_token: string }
        Returns: Json
      }
      agency_portal_task_orders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      agency_portal_users_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      agency_portal_week: {
        Args: { p_token: string; p_week_start: string }
        Returns: Json
      }
      agency_proposal_checks: {
        Args: { p_ff_checks: Json; p_id: string }
        Returns: Json
      }
      agency_proposal_counts: { Args: { p_task_order: string }; Returns: Json }
      agency_proposal_decide: {
        Args: {
          p_approve: boolean
          p_ff_checks?: Json
          p_id: string
          p_reason: string
          p_shared_note: string
        }
        Returns: Json
      }
      agency_proposal_withdraw: { Args: { p_id: string }; Returns: Json }
      agency_proposals_portal: { Args: { p_task_order: string }; Returns: Json }
      agency_proposals_staff: {
        Args: { p_location?: string; p_vendor?: string }
        Returns: Json
      }
      agency_propose: {
        Args: {
          p_attested: Json
          p_personnel: string
          p_position: string
          p_task_order: string
        }
        Returns: Json
      }
      agency_request_gate: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      agency_role_for: { Args: { _user: string }; Returns: string }
      agency_statement_generate: {
        Args: { p_task_order: string; p_week_start: string }
        Returns: Json
      }
      agency_task_order_issue: { Args: { p_id: string }; Returns: Json }
      agency_task_order_save: {
        Args: {
          p_id: string
          p_order: Json
          p_positions: Json
          p_requirements: Json
        }
        Returns: string
      }
      agency_task_orders_staff: {
        Args: { p_location?: string; p_vendor?: string }
        Returns: Json
      }
      agency_team_add: {
        Args: { p_first: string; p_last: string; p_phone: string }
        Returns: Json
      }
      agency_team_contact: {
        Args: { p_email: string; p_personnel: string; p_phone: string }
        Returns: Json
      }
      agency_team_link: { Args: { p_personnel: string }; Returns: Json }
      agency_team_list: { Args: Record<PropertyKey, never>; Returns: Json }
      agency_team_status: { Args: { p_vendor: string }; Returns: Json }
      agency_unassign_decide: {
        Args: { p_confirm: boolean; p_id: string }
        Returns: Json
      }
      agency_unassign_request: {
        Args: { p_id: string; p_note: string }
        Returns: Json
      }
      agency_vendor_for: { Args: { _user: string }; Returns: string }
      agency_week_publish: {
        Args: { p_publish: boolean; p_task_order: string; p_week_start: string }
        Returns: Json
      }
      agency_week_resolve: {
        Args: {
          p_note: string
          p_personnel: string
          p_task_order: string
          p_week_start: string
        }
        Returns: Json
      }
      agency_week_review: {
        Args: {
          p_action: string
          p_note: string
          p_personnel: string
          p_task_order: string
          p_week_start: string
        }
        Returns: Json
      }
      agency_week_staff: {
        Args: { p_task_order: string; p_week_start: string }
        Returns: Json
      }
      agency_worker_extras: { Args: { p_personnel: string }; Returns: Json }
      agency_worker_extras_save: {
        Args: { p: Json; p_personnel: string }
        Returns: Json
      }
      agency_worker_form: { Args: { p_personnel: string }; Returns: Json }
      agency_worker_form_asks: { Args: { p_personnel: string }; Returns: Json }
      agency_worker_form_complete: {
        Args: { p_personnel: string }
        Returns: boolean
      }
      agency_worker_form_missing: {
        Args: { p_personnel: string }
        Returns: string[]
      }
      agency_worker_form_save: {
        Args: { p: Json; p_personnel: string }
        Returns: Json
      }
      agency_worker_form_submit: {
        Args: { p: Json; p_personnel: string }
        Returns: Json
      }
      ai_usage_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      ai_watch_scan: {
        Args: { p_test?: boolean }
        Returns: {
          issue_key: string
          kind: string
          link: string
          once: boolean
          personnel_id: string
          summary: string
        }[]
      }
      applicant_application_history: {
        Args: { p_phone: string; p_proof: string }
        Returns: {
          applied_at: string
          status: string
          title: string
        }[]
      }
      applicant_is_onboarded: {
        Args: { _applicant_id: string }
        Returns: boolean
      }
      application_answer: {
        Args: {
          p_answers: Json
          p_fields: Json
          p_key: string
          p_label_pattern: string
        }
        Returns: string
      }
      application_card_extras: {
        Args: { p_ids: string[] }
        Returns: {
          application_id: string
          personnel_id: string
          sites: Json
        }[]
      }
      application_site_options: {
        Args: { p_application_id: string }
        Returns: Json
      }
      applications_fold_scope: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_message: string | null
          answers: Json | null
          applicant_id: string
          client_submitted_at: string | null
          contacted_at: string | null
          contacted_by: string | null
          created_at: string
          edit_token: string | null
          edit_token_expires_at: string | null
          form_version: number | null
          geo_accuracy: number | null
          geo_captured_at: string | null
          geo_error: string | null
          geo_lat: number | null
          geo_lng: number | null
          geo_source: string | null
          id: string
          intake_receipt_at: string | null
          intake_token: string
          job_posting_id: string
          missing_fields: Json | null
          notes: string | null
          position_id: string | null
          referrer_applicant_id: string | null
          referrer_personnel_id: string | null
          score: number | null
          score_breakdown: Json | null
          scored_at: string | null
          shared_invite_link_id: string | null
          sms_confirmation_sent_at: string | null
          sms_consent: boolean | null
          sms_consent_at: string | null
          sms_consent_ip: string | null
          sms_consent_method: string | null
          sms_consent_phone: string | null
          sms_consent_text_version: string | null
          source: string
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          submitted_by_user_id: string | null
          updated_at: string
          user_agent: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "applications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      applications_list_counts: {
        Args: {
          p_experience?: string
          p_filters?: Json
          p_fold?: boolean
          p_location?: string
          p_posting?: string
          p_project?: string
          p_search?: string
        }
        Returns: Json
      }
      applications_list_page: {
        Args: {
          p_experience?: string
          p_filters?: Json
          p_fold?: boolean
          p_limit?: number
          p_location?: string
          p_offset?: number
          p_posting?: string
          p_project?: string
          p_search?: string
          p_sort?: string
          p_tab: string
        }
        Returns: Json
      }
      applications_list_rows: {
        Args: {
          p_experience?: string
          p_filters?: Json
          p_fold?: boolean
          p_location?: string
          p_posting?: string
          p_project?: string
          p_search?: string
        }
        Returns: {
          city: string
          created_at: string
          first_name: string
          id: string
          last_name: string
          miles: number
          state: string
          submitted_at: string
          tab: string
        }[]
      }
      applications_tab_counts: {
        Args: {
          p_experience?: string
          p_location?: string
          p_posting?: string
          p_project?: string
          p_search?: string
        }
        Returns: Json
      }
      applications_tab_rows: {
        Args: {
          p_experience?: string
          p_location?: string
          p_posting?: string
          p_project?: string
          p_search?: string
          p_tab: string
        }
        Returns: {
          admin_message: string | null
          answers: Json | null
          applicant_id: string
          client_submitted_at: string | null
          contacted_at: string | null
          contacted_by: string | null
          created_at: string
          edit_token: string | null
          edit_token_expires_at: string | null
          form_version: number | null
          geo_accuracy: number | null
          geo_captured_at: string | null
          geo_error: string | null
          geo_lat: number | null
          geo_lng: number | null
          geo_source: string | null
          id: string
          intake_receipt_at: string | null
          intake_token: string
          job_posting_id: string
          missing_fields: Json | null
          notes: string | null
          position_id: string | null
          referrer_applicant_id: string | null
          referrer_personnel_id: string | null
          score: number | null
          score_breakdown: Json | null
          scored_at: string | null
          shared_invite_link_id: string | null
          sms_confirmation_sent_at: string | null
          sms_consent: boolean | null
          sms_consent_at: string | null
          sms_consent_ip: string | null
          sms_consent_method: string | null
          sms_consent_phone: string | null
          sms_consent_text_version: string | null
          source: string
          status: Database["public"]["Enums"]["application_status"]
          submitted_at: string | null
          submitted_by_user_id: string | null
          updated_at: string
          user_agent: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "applications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      apply_application_attribution: {
        Args: {
          p_agency?: boolean
          p_application: string
          p_ref?: string
          p_src?: string
        }
        Returns: Json
      }
      approval_other_jobs: {
        Args: { p_application_ids: string[]; p_links?: Json; p_sites?: Json }
        Returns: Json
      }
      approval_site_options: {
        Args: { p_application_ids: string[] }
        Returns: Json
      }
      approve_join_request: { Args: { p_request: string }; Returns: Json }
      asset_catalog: { Args: Record<PropertyKey, never>; Returns: Json }
      asset_number_suggestion: {
        Args: { p_letter?: string; p_year: number }
        Returns: string
      }
      asset_placements: {
        Args: {
          p_location_id?: string
          p_personnel_id?: string
          p_project_id?: string
        }
        Returns: Json
      }
      assign_application_to_site: {
        Args: {
          p_application_id: string
          p_confirm_other_project?: boolean
          p_location_id: string
        }
        Returns: Json
      }
      assign_to_authorization: {
        Args: {
          p_asset?: string
          p_kind: string
          p_label: string
          p_order: string
          p_person?: string
        }
        Returns: string
      }
      attempt_check: {
        Args: { p_scope: string; p_subjects: string[] }
        Returns: number
      }
      attempt_clear: { Args: { p_subjects: string[] }; Returns: undefined }
      attempt_limits: { Args: Record<PropertyKey, never>; Returns: Json }
      attempt_lookup: {
        Args: { p_ip: string; p_subjects: string[] }
        Returns: number
      }
      attempt_once: {
        Args: { p_action: string; p_minutes: number; p_subject: string }
        Returns: boolean
      }
      attempt_open: {
        Args: {
          p_contact?: string
          p_ip: string
          p_link_kind: string
          p_person_id?: string
          p_person_type?: string
          p_subject: string
        }
        Returns: number
      }
      attempt_send: {
        Args: { p_ip: string; p_subject: string }
        Returns: number
      }
      attempt_wrong: {
        Args: {
          p_contact: string
          p_ip: string
          p_link_kind: string
          p_person_id?: string
          p_person_type?: string
          p_subjects: string[]
        }
        Returns: Json
      }
      availability_checkin_recipients: {
        Args: { p_applicant_ids?: string[] }
        Returns: {
          applicant_id: string
          eligible: boolean
          first_name: string
          phone: string
          reason: string
        }[]
      }
      check_contact_proof: {
        Args: {
          p_contact: string
          p_proof: string
          p_purpose: string
          p_type: string
        }
        Returns: boolean
      }
      check_returning_contact: {
        Args: { _contact: string; _device?: string }
        Returns: boolean
      }
      checkin_approve: {
        Args: { p_check_only?: boolean; p_checkin: string }
        Returns: Json
      }
      checkin_confirm_by_phone: { Args: { p_checkin: string }; Returns: Json }
      checkin_keep_anyway: { Args: { p_checkin: string }; Returns: Json }
      close_out_stale_applications: {
        Args: { p_by: string; p_posting_id: string }
        Returns: {
          applicant_id: string
          application_id: string
          can_text: boolean
          first_name: string
          phone: string
        }[]
      }
      closed_site_active_assignments: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      company_basic_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          holiday_multiplier: number
          logo_url: string
          overtime_multiplier: number
          overtime_threshold: number
          phone: string
          weekly_overtime_threshold: number
        }[]
      }
      complete_personnel_onboarding: {
        Args: {
          p_address?: string
          p_bank_account_number?: string
          p_bank_account_type?: string
          p_bank_name?: string
          p_bank_routing_number?: string
          p_citizenship_status?: string
          p_city?: string
          p_date_of_birth?: string
          p_devices?: string[]
          p_direct_deposit_signature?: string
          p_documents?: Json
          p_email: string
          p_emergency_contacts?: Json
          p_first_name: string
          p_ica_signature?: string
          p_immigration_status?: string
          p_itin?: string
          p_last_name: string
          p_personnel_id: string
          p_phone?: string
          p_photo_url?: string
          p_ssn_full?: string
          p_state?: string
          p_tax_business_name?: string
          p_tax_classification?: string
          p_tax_ein?: string
          p_token: string
          p_w9_certification?: boolean
          p_w9_signature?: string
          p_zip?: string
        }
        Returns: Json
      }
      complete_personnel_onboarding_saved: {
        Args: { p_args: Json; p_devices: string[]; p_use_saved?: string[] }
        Returns: Json
      }
      complete_to_sheet: {
        Args: {
          p_person: string
          p_role: string
          p_sheet: string
          p_stay: string
        }
        Returns: string
      }
      complete_vendor_onboarding: {
        Args: {
          p_address?: string
          p_bank_account_number?: string
          p_bank_account_type?: string
          p_bank_name?: string
          p_bank_routing_number?: string
          p_billing_rate?: number
          p_business_type?: string
          p_citizenship_status?: string
          p_city?: string
          p_company?: string
          p_contact_name?: string
          p_contact_title?: string
          p_documents?: Json
          p_email?: string
          p_immigration_status?: string
          p_itin?: string
          p_license_number?: string
          p_name: string
          p_payment_terms?: string
          p_phone?: string
          p_specialty?: string
          p_state?: string
          p_tax_id?: string
          p_token: string
          p_track_1099?: boolean
          p_vendor_agreement_signature?: string
          p_vendor_id: string
          p_w9_signature?: string
          p_website?: string
          p_years_in_business?: number
          p_zip?: string
        }
        Returns: Json
      }
      confirm_my_contact: {
        Args: { p_primary_email?: string; p_primary_phone?: string }
        Returns: Json
      }
      confirm_quick_apply: {
        Args: { _email?: string; _phone?: string; _token: string }
        Returns: Json
      }
      consume_contact_proof: {
        Args: {
          p_contact: string
          p_proof: string
          p_purpose: string
          p_type: string
        }
        Returns: string
      }
      conversation_list_for_user: {
        Args: { p_all?: boolean }
        Returns: {
          created_at: string
          id: string
          is_owned_by_me: boolean
          last_message_at: string
          last_message_preview: string
          other_id: string
          other_name: string
          other_photo: string
          other_type: string
          owner_id: string
          owner_name: string
          participant_1_id: string
          participant_1_type: string
          participant_2_id: string
          participant_2_type: string
          unread_count: number
          updated_at: string
        }[]
      }
      conversation_messages_page: {
        Args: {
          p_before?: string
          p_before_id?: string
          p_conversation_id: string
          p_limit?: number
        }
        Returns: {
          content: string
          conversation_id: string
          created_at: string
          delivered_at: string
          error_code: string
          error_message: string
          failed_at: string
          id: string
          message_type: string
          metadata: Json
          read_at: string
          retry_count: number
          sender_id: string
          sender_name: string
          sender_type: string
          status: string
        }[]
      }
      correct_asset_placement_dates: {
        Args: {
          p_assignment_id: string
          p_end_at: string
          p_expected_updated_at: string
          p_reason: string
          p_start_at: string
        }
        Returns: undefined
      }
      create_applicant_return_id: {
        Args: {
          _address?: string
          _city?: string
          _email: string
          _first_name: string
          _home_zip?: string
          _last_name: string
          _phone?: string
          _photo_url?: string
          _state?: string
        }
        Returns: string
      }
      create_application_return_id: {
        Args: {
          _answers?: Json
          _applicant_id: string
          _client_submitted_at?: string
          _geo_accuracy?: number
          _geo_captured_at?: string
          _geo_error?: string
          _geo_lat?: number
          _geo_lng?: number
          _geo_source?: string
          _job_posting_id: string
          _sms_consent?: boolean
          _sms_consent_phone?: string
          _sms_consent_text_version?: string
          _user_agent?: string
        }
        Returns: string
      }
      create_personnel_override: {
        Args: { p_payload: Json; p_reason: string }
        Returns: string
      }
      create_personnel_vendor: {
        Args: { p_personnel_id: string }
        Returns: string
      }
      crew_rating_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      current_consent_versions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      customer_ops_attendance: {
        Args: { _from: string; _location: string; _to: string }
        Returns: {
          first_name: string
          hours: number
          in_at: string
          last_name: string
          local_day: string
          out_at: string
          personnel_id: string
          signed: boolean
          visit_personnel_id: string
        }[]
      }
      customer_ops_customer_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      customer_ops_location_ok: {
        Args: { _location: string }
        Returns: boolean
      }
      customer_ops_locations: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_count: number
          city: string
          location_id: string
          location_name: string
          project_id: string
          project_name: string
          state: string
          status: string
          timezone: string
        }[]
      }
      customer_ops_roster: {
        Args: { _location: string }
        Returns: {
          assigned_at: string
          first_name: string
          last_name: string
          on_location: boolean
          personnel_id: string
          phone: string
          role_label: string
          unassigned_at: string
        }[]
      }
      customer_ops_set_assignment: {
        Args: { _assign: boolean; _location: string; _personnel: string }
        Returns: Json
      }
      customer_ops_sheets: {
        Args: { _location: string }
        Returns: {
          countersign_name: string
          countersigned_at: string
          has_pdf: boolean
          sheet_date: string
          sheet_day_id: string
          status: string
        }[]
      }
      customer_portal_messages: { Args: { p_token: string }; Returns: Json }
      customer_portal_overview: {
        Args: { p_date?: string; p_token: string }
        Returns: Json
      }
      customer_portal_task_orders: { Args: { p_token: string }; Returns: Json }
      customer_post_message: {
        Args: { p_body: string; p_name: string; p_token: string }
        Returns: Json
      }
      customer_submit_task_order: {
        Args: {
          p_effective: string
          p_kind: string
          p_lines: Json
          p_location: string
          p_name: string
          p_notes: string
          p_to_number: string
          p_token: string
        }
        Returns: Json
      }
      data_hygiene_preview: { Args: Record<PropertyKey, never>; Returns: Json }
      data_hygiene_run: { Args: Record<PropertyKey, never>; Returns: Json }
      delete_location_to_draft: { Args: { p_id: string }; Returns: undefined }
      deny_join_request: { Args: { p_request: string }; Returns: Json }
      dismiss_duplicate_group: {
        Args: { p_ids: string[]; p_reason?: string }
        Returns: undefined
      }
      document_check_allowed: { Args: { p_ip: string }; Returns: boolean }
      edit_application_by_token: {
        Args: { p_answers: Json; p_applicant: Json; p_token: string }
        Returns: Json
      }
      edit_location_task_order: {
        Args: {
          p_expected: string
          p_id: string
          p_lines: Json
          p_values: Json
        }
        Returns: undefined
      }
      email_opted_out: { Args: { p_email: string }; Returns: boolean }
      end_closed_site_assignments: {
        Args: { p_assignment_ids: string[] }
        Returns: Json
      }
      event_move_asset: {
        Args: {
          p_assignment_id: string
          p_bill_rate?: number
          p_company_id?: string
          p_location_id: string
          p_notes?: string
          p_person_id?: string
          p_start_at: string
        }
        Returns: string
      }
      expire_old_invitations: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      export_archived_applicants: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      find_applicant_id_by_contact: {
        Args: { _email: string; _phone?: string }
        Returns: string
      }
      find_applicant_id_by_email: { Args: { _email: string }; Returns: string }
      find_contact_matches: {
        Args: {
          p_email: string
          p_first_name: string
          p_last_name: string
          p_phone: string
        }
        Returns: {
          created_at: string
          email: string
          entity_id: string
          entity_type: string
          full_name: string
          phone: string
          reasons: string[]
          ref_number: string
        }[]
      }
      find_duplicate_applicant_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          applicant_ids: string[]
          created_dates: string[]
          emails: string[]
          group_key: string
          match_type: string
          names: string[]
          phones: string[]
        }[]
      }
      find_duplicate_customers: {
        Args: { p_customer_id: string }
        Returns: {
          duplicate_company: string
          duplicate_email: string
          duplicate_id: string
          duplicate_name: string
          duplicate_phone: string
          match_score: number
          match_type: string
        }[]
      }
      find_duplicate_personnel: {
        Args: { p_personnel_id: string }
        Returns: {
          duplicate_email: string
          duplicate_id: string
          duplicate_name: string
          duplicate_phone: string
          duplicate_ssn_last_four: string
          match_score: number
          match_type: string
        }[]
      }
      find_duplicate_vendors: {
        Args: { p_vendor_id: string }
        Returns: {
          duplicate_company: string
          duplicate_email: string
          duplicate_id: string
          duplicate_name: string
          duplicate_phone: string
          duplicate_tax_id: string
          match_score: number
          match_type: string
        }[]
      }
      find_pending_invitation_for_me: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      flag_stale_biometric_photos: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      gen_referral_code: { Args: Record<PropertyKey, never>; Returns: string }
      generate_change_order_number: {
        Args: { p_project_id: string }
        Returns: string
      }
      generate_estimate_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_invoice_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_job_order_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_personnel_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_personnel_payment_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_po_addendum_number: {
        Args: { p_purchase_order_id: string }
        Returns: string
      }
      generate_purchase_order_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_quick_apply_invites: {
        Args: {
          _applicant_ids: string[]
          _created_by?: string
          _expires_days?: number
          _job_posting_id: string
          _message?: string
        }
        Returns: {
          already_applied: boolean
          applicant_id: string
          token: string
        }[]
      }
      generate_tm_ticket_number: {
        Args: { p_project_id: string }
        Returns: string
      }
      generate_vendor_bill_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_invitation_by_token: {
        Args: { p_token: string }
        Returns: {
          email: string
          expires_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          status: string
        }[]
      }
      get_join_info: { Args: { p_token: string }; Returns: Json }
      get_kiosk_info: { Args: { p_kiosk: string }; Returns: Json }
      get_my_banking_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          bank_account_last4: string
          bank_account_type: string
          bank_name: string
          banking_info_updated_at: string
        }[]
      }
      get_onboarding_delivery_warning: {
        Args: { p_personnel_id: string }
        Returns: Json
      }
      get_personnel_id_for_user: { Args: { _user_id: string }; Returns: string }
      get_personnel_tax_identity: {
        Args: { p_personnel_id: string; p_purpose?: string }
        Returns: {
          itin: string
          ssn: string
          ssn_last_four: string
        }[]
      }
      get_photo_request_info: {
        Args: { _token: string }
        Returns: {
          first_name: string
        }[]
      }
      get_public_signin_providers: {
        Args: Record<PropertyKey, never>
        Returns: {
          apply_facebook_enabled: boolean
          apply_google_enabled: boolean
          facebook_app_id: string
          google_client_id: string
          staff_facebook_enabled: boolean
          staff_google_enabled: boolean
        }[]
      }
      get_quick_apply_invite: { Args: { _token: string }; Returns: Json }
      get_registration_ssn: {
        Args: { p_registration_id: string }
        Returns: string
      }
      get_site_checkin_info: {
        Args: { p_devices?: string[]; p_token: string }
        Returns: Json
      }
      get_vendor_id_for_user: { Args: { _user_id: string }; Returns: string }
      get_vendor_onboarding_info: { Args: { p_token: string }; Returns: Json }
      get_workforce_invite: {
        Args: { _token: string }
        Returns: {
          email: string
          first_name: string
          job_posting_id: string
          last_name: string
          phone: string
        }[]
      }
      has_active_application_for_posting: {
        Args: { _applicant_id: string; _job_posting_id: string }
        Returns: boolean
      }
      has_permission: {
        Args: { _action: string; _module: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      haversine_miles: {
        Args: { lat1: number; lat2: number; lng1: number; lng2: number }
        Returns: number
      }
      image_compression_candidates: {
        Args: { p_limit: number }
        Returns: {
          bucket_id: string
          bytes: number
          mime: string
          object_path: string
        }[]
      }
      increment_unread_count: {
        Args: {
          p_conversation_id: string
          p_exclude_id: string
          p_exclude_type: string
        }
        Returns: undefined
      }
      invite_candidate_phone: { Args: { p_key: string }; Returns: string }
      invite_candidates: {
        Args: {
          p_filters?: Json
          p_limit?: number
          p_offset?: number
          p_only_applicant_ids?: string[]
          p_position_id?: string
          p_posting_id: string
          p_sort?: string
        }
        Returns: Json
      }
      invite_open_postings: {
        Args: Record<PropertyKey, never>
        Returns: {
          posting_id: string
          project_name: string
          start_at: string
          title: string
        }[]
      }
      invite_posting_meta: { Args: { p_posting_id: string }; Returns: Json }
      is_agency_portal_user: { Args: { _uid: string }; Returns: boolean }
      is_assigned_to_project: {
        Args: { _project_id: string; _user_id: string }
        Returns: boolean
      }
      is_conversation_member: {
        Args: { conv_id: string; uid: string }
        Returns: boolean
      }
      is_customer_ops: { Args: { _uid: string }; Returns: boolean }
      is_field_member_of_location: {
        Args: { _location: string }
        Returns: boolean
      }
      is_office_staff: { Args: { _user_id: string }; Returns: boolean }
      is_personnel: { Args: { _user_id: string }; Returns: boolean }
      is_recent_public_application: {
        Args: { _applicant_id: string; _application_id: string }
        Returns: boolean
      }
      is_vendor: { Args: { _user_id: string }; Returns: boolean }
      join_project: {
        Args: {
          p_email?: string
          p_first: string
          p_last: string
          p_phone: string
          p_token: string
        }
        Returns: Json
      }
      kiosk_badge_punch: {
        Args: {
          p_accuracy?: number
          p_badge: string
          p_early_reason?: string
          p_kiosk: string
          p_lat?: number
          p_late_reason?: string
          p_lng?: number
          p_override_reason?: string
        }
        Returns: Json
      }
      kiosk_find_person: {
        Args: { p_kiosk: string; p_query: string }
        Returns: Json
      }
      kiosk_punch: {
        Args: {
          p_accuracy?: number
          p_early_reason?: string
          p_kiosk: string
          p_lat?: number
          p_late_reason?: string
          p_lng?: number
          p_override_reason?: string
          p_personnel: string
        }
        Returns: Json
      }
      location_authorized_asof: {
        Args: { p_date?: string; p_location: string }
        Returns: {
          authorized: number
          label: string
          line_kind: string
        }[]
      }
      location_to_at: {
        Args: { p_at: string; p_location: string }
        Returns: {
          authorized: number
          label: string
          line_kind: string
        }[]
      }
      location_to_billing_sources: {
        Args: { p_location: string }
        Returns: Json
      }
      log_application_attempt_error: {
        Args: {
          _job_posting_id: string
          _last_error: string
          _session_id: string
        }
        Returns: undefined
      }
      log_application_event: {
        Args: {
          _error_code?: string
          _event_type: string
          _field_id?: string
          _field_label?: string
          _job_posting_id: string
          _message?: string
          _session_id: string
          _stage?: string
          _user_agent?: string
        }
        Returns: string
      }
      mark_applicants_contacted: {
        Args: { p_applicant_ids: string[]; p_by?: string }
        Returns: number
      }
      mark_onboarding_link_opened: {
        Args: { p_token: string }
        Returns: undefined
      }
      mark_personnel_applicant_contacted: {
        Args: { p_by?: string; p_personnel_id: string }
        Returns: number
      }
      mark_workforce_invite_opened: {
        Args: { _token: string }
        Returns: undefined
      }
      mark_workforce_invite_used: {
        Args: { _application_id: string; _token: string }
        Returns: undefined
      }
      merge_applicants: {
        Args: { _keep_id: string; _merge_id: string }
        Returns: Json
      }
      move_location_project: {
        Args: {
          p_expected_project_id: string
          p_location_id: string
          p_reason: string
          p_target_project_id: string
        }
        Returns: Json
      }
      move_onboarding_to_personnel: {
        Args: { p_choices: Json; p_source: string; p_target: string }
        Returns: Json
      }
      move_personnel_on_approval: {
        Args: {
          p_application_id: string
          p_moves: Json
          p_to_location?: string
        }
        Returns: Json
      }
      my_contact_confirmation: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      normalize_application_source: { Args: { p: string }; Returns: string }
      normalize_email: { Args: { p: string }; Returns: string }
      normalize_person_name: { Args: { p: string }; Returns: string }
      normalize_phone: { Args: { p: string }; Returns: string }
      onboarding_draft_clear: {
        Args: { p_devices: string[]; p_token: string }
        Returns: Json
      }
      onboarding_draft_get: {
        Args: { p_devices: string[]; p_token: string }
        Returns: Json
      }
      onboarding_draft_save: {
        Args: {
          p_answers: Json
          p_devices: string[]
          p_secret?: Json
          p_signatures?: Json
          p_step: number
          p_token: string
        }
        Returns: Json
      }
      onboarding_link_channel: { Args: { p_token: string }; Returns: string }
      onboarding_link_open: {
        Args: { p_devices?: string[]; p_token: string }
        Returns: Json
      }
      onboarding_set_sizes: {
        Args: {
          p_boot: string
          p_devices: string[]
          p_shirt: string
          p_token: string
        }
        Returns: Json
      }
      onboarding_sms_consent: {
        Args: {
          p_devices?: string[]
          p_personnel_id: string
          p_record?: boolean
          p_token: string
        }
        Returns: Json
      }
      personnel_agency_name: { Args: { p_id: string }; Returns: string }
      personnel_consent_request_recipients: {
        Args: { p_ids?: string[] }
        Returns: {
          eligible: boolean
          first_name: string
          full_name: string
          personnel_id: string
          phone: string
          reason: string
        }[]
      }
      personnel_duplicate_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          match_key: string
          personnel: Json
          reason: string
        }[]
      }
      personnel_duplicate_match: {
        Args: {
          p_email: string
          p_first: string
          p_last: string
          p_phone: string
        }
        Returns: {
          full_name: string
          personnel_id: string
          personnel_number: string
          reason: string
        }[]
      }
      personnel_kind: { Args: { p_id: string }; Returns: string }
      personnel_kinds: {
        Args: Record<PropertyKey, never>
        Returns: {
          employer: string
          kind: string
          person_id: string
        }[]
      }
      personnel_merge: {
        Args: {
          p_actor?: string
          p_first_name?: string
          p_last_name?: string
          p_primary: string
          p_reason: string
          p_secondary: string
        }
        Returns: Json
      }
      personnel_merge_execute: {
        Args: {
          p_actor?: string
          p_first_name?: string
          p_last_name?: string
          p_primary: string
          p_reason: string
          p_secondary: string
        }
        Returns: Json
      }
      personnel_merge_preview: {
        Args: { p_a: string; p_b: string }
        Returns: Json
      }
      personnel_merge_revert: {
        Args: { p_actor?: string; p_merge_id: string }
        Returns: Json
      }
      personnel_merge_undo: {
        Args: { p_actor?: string; p_merge_id: string }
        Returns: Json
      }
      place_approved_application: {
        Args: {
          p_application_id: string
          p_location_id?: string
          p_personnel_id?: string
          p_project_only?: boolean
        }
        Returns: Json
      }
      position_capability_category_ids: {
        Args: { p_label: string }
        Returns: string[]
      }
      preview_move_onboarding: {
        Args: { p_source: string; p_target: string }
        Returns: Json
      }
      profile_gaps: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          gap: string
          level: string
          reason: string
        }[]
      }
      profile_gaps_batch: {
        Args: { p_entity_type: string; p_ids: string[] }
        Returns: {
          complete: boolean
          entity_id: string
          gaps: Json
        }[]
      }
      project_notice_blocked: {
        Args: {
          p_location_id?: string
          p_personnel_ids: string[]
          p_project_id?: string
        }
        Returns: string[]
      }
      project_personnel_directory: {
        Args: { p_search?: string }
        Returns: {
          bench_rank: number
          employer_customer_id: string
          first_name: string
          id: string
          last_name: string
          non_billable: boolean
          on_bench: boolean
          status: string
          vendor_id: string
        }[]
      }
      project_personnel_roster: {
        Args: { p_project: string }
        Returns: {
          added_at: string
          assignment_id: string
          bench_rank: number
          employer_customer_id: string
          first_name: string
          id: string
          last_name: string
          non_billable: boolean
          on_bench: boolean
          status: string
          vendor_id: string
        }[]
      }
      project_staffing_summary: { Args: { p_project: string }; Returns: Json }
      project_vendor_names: {
        Args: { p_project: string }
        Returns: {
          active: boolean
          added_at: string
          id: string
          name: string
        }[]
      }
      public_company_contact: {
        Args: Record<PropertyKey, never>
        Returns: {
          company_name: string
          email: string
          phone: string
        }[]
      }
      punch_link_gate: {
        Args: { p_devices: string[]; p_token: string }
        Returns: Json
      }
      purge_archived_applicants: {
        Args: { p_confirmation: string; p_export_id: string }
        Returns: number
      }
      recall_candidates: {
        Args: { p_task_order_id: string }
        Returns: {
          already_applied: boolean
          applicant_id: string
          availability_status: string
          availability_updated_at: string
          available_from: string
          can_text: boolean
          cant_text_reason: string
          full_name: string
          invited_at: string
          last_project_name: string
          last_worked_on: string
          match_reason: string
          miles: number
          on_bench: boolean
          personnel_id: string
          position_id: string
          position_label: string
          rank: number
          rating: number
        }[]
      }
      record_applicant_intake: {
        Args: {
          _application_id: string
          _background_consent?: boolean
          _background_version?: string
          _gender?: string
          _language?: string
          _photo_consent?: boolean
          _photo_url?: string
          _photo_version?: string
          _sms_consent?: boolean
          _sms_version?: string
        }
        Returns: boolean
      }
      record_applicant_intake_secure: {
        Args: { p_application: string; p_intake: Json; p_receipt: string }
        Returns: boolean
      }
      record_availability_reply: {
        Args: { p_choice: number; p_phone: string }
        Returns: number
      }
      record_onboarding_contact_verification: {
        Args: {
          p_email: string
          p_email_proof?: string
          p_phone: string
          p_phone_proof?: string
          p_token: string
        }
        Returns: Json
      }
      record_onboarding_delivery_alert: {
        Args: { p_delivery_id: string; p_event: string }
        Returns: undefined
      }
      record_punch_link_open: {
        Args: {
          p_accuracy?: number
          p_id: string
          p_lat?: number
          p_lng?: number
          p_token: string
        }
        Returns: Json
      }
      record_sms_optin_reply: { Args: { p_phone: string }; Returns: number }
      record_sms_stop: { Args: { p_phone: string }; Returns: number }
      record_to_sheet_signature: {
        Args: {
          p_in: string
          p_out: string
          p_path: string
          p_person: string
          p_role: string
          p_sheet: string
        }
        Returns: string
      }
      recruiting_blocked: {
        Args: {
          p_applicant_ids?: string[]
          p_emails?: string[]
          p_personnel_ids?: string[]
          p_phones?: string[]
        }
        Returns: Json
      }
      recruiting_daily_digest: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recruiting_metrics: {
        Args: { p_days?: number; p_project_id?: string }
        Returns: Json
      }
      request_closed_shift_extension: {
        Args: { p_reason: string; p_token: string; p_until: string }
        Returns: Json
      }
      request_roster_backfill: {
        Args: { p_dry_run?: boolean; p_request_id: string }
        Returns: Json
      }
      request_shift_extension: {
        Args: { p_reason: string; p_token: string; p_until: string }
        Returns: Json
      }
      reset_vendor_bill_sequence_for_new_year: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      resolve_contact_review: {
        Args: { p_decision: string; p_item: string; p_notes?: string }
        Returns: Json
      }
      resolve_join_agency: {
        Args: { p_expected_vendor: string; p_person: string; p_request: string }
        Returns: undefined
      }
      resubmit_application: {
        Args: {
          _answers?: Json
          _applicant_id: string
          _client_submitted_at?: string
          _geo_accuracy?: number
          _geo_captured_at?: string
          _geo_error?: string
          _geo_lat?: number
          _geo_lng?: number
          _geo_source?: string
          _job_posting_id: string
          _sms_consent?: boolean
          _sms_consent_phone?: string
          _sms_consent_text_version?: string
          _user_agent?: string
        }
        Returns: string
      }
      retire_to_allocation: {
        Args: { p_id: string; p_until: string }
        Returns: undefined
      }
      review_punch_shift: {
        Args: { p_id: string; p_kind: string; p_status: string }
        Returns: Json
      }
      save_application_attempt: {
        Args: {
          _email: string
          _first_name: string
          _job_posting_id: string
          _last_name: string
          _phone: string
          _session_id: string
          _user_agent?: string
        }
        Returns: undefined
      }
      save_location_to_engine: {
        Args: {
          p_expected: string
          p_id: string
          p_lines: Json
          p_location: string
          p_terms: Json
          p_values: Json
        }
        Returns: string
      }
      save_profile_update: {
        Args: {
          p_id: string
          p_patch: Json
          p_posting_id?: string
          p_type: string
        }
        Returns: Json
      }
      scheduled_close_punches: {
        Args: { p_at?: string; p_dry?: boolean; p_location?: string }
        Returns: Json
      }
      score_application: { Args: { p_application_id: string }; Returns: Json }
      set_assignment_shift: {
        Args: { p_assignments: string[]; p_location: string; p_shift: string }
        Returns: number
      }
      set_email_opt_out: {
        Args: { p_email: string; p_out: boolean }
        Returns: number
      }
      set_my_sms_consent: { Args: { p_on: boolean }; Returns: boolean }
      set_photo_by_token: {
        Args: { _photo_url: string; _token: string }
        Returns: boolean
      }
      set_project_personnel_roster: {
        Args: { p_active: boolean; p_person: string; p_project: string }
        Returns: string
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      site_punch: {
        Args: {
          p_accuracy?: number
          p_at?: string
          p_devices?: string[]
          p_early_reason?: string
          p_lat?: number
          p_late_reason?: string
          p_lng?: number
          p_override_reason?: string
          p_token: string
        }
        Returns: Json
      }
      sms_blocked_for: {
        Args: { p_id: string; p_phone: string; p_type: string }
        Returns: boolean
      }
      stale_posting_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          posting_id: string
          project_id: string
          project_name: string
          stale_count: number
          task_order_id: string
          textable_count: number
          title: string
        }[]
      }
      submit_public_application: {
        Args: {
          p_applicant: Json
          p_posting: string
          p_submission: Json
          p_vendor?: string
        }
        Returns: Json
      }
      sync_requirements_from_task_orders: {
        Args: { p_location: string }
        Returns: undefined
      }
      sync_trailer_rooms: { Args: { p_placement: string }; Returns: undefined }
      sync_visit_time_entry: { Args: { p_vp: string }; Returns: undefined }
      timesheet_signature_left_at: {
        Args: { p_location_id: string; p_personnel_ids: string[] }
        Returns: {
          left_at: string
          personnel_id: string
        }[]
      }
      update_applicant_geo: {
        Args: {
          _applicant_id: string
          _geocode_source?: string
          _is_geocodable: boolean
          _lat: number
          _lng: number
        }
        Returns: undefined
      }
      update_applicant_profile_on_submit: {
        Args: {
          _address?: string
          _applicant_id: string
          _city?: string
          _first_name?: string
          _home_zip?: string
          _last_name?: string
          _phone?: string
          _photo_url?: string
          _state?: string
        }
        Returns: undefined
      }
      update_my_banking_info: {
        Args: {
          _account: string
          _account_type: string
          _bank_name: string
          _routing: string
        }
        Returns: Json
      }
      validate_onboarding_token: { Args: { p_token: string }; Returns: Json }
      vendors_page: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_status?: string
          p_tab?: string
        }
        Returns: Json
      }
      verify_cron_secret: { Args: { p_token: string }; Returns: boolean }
      watchdog_auto_resolve_stale: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      zip_from_text: {
        Args: { p_address: string; p_zip: string }
        Returns: string
      }
    }
    Enums: {
      activity_priority: "low" | "medium" | "high" | "urgent"
      activity_type:
        | "call"
        | "email"
        | "meeting"
        | "note"
        | "site_visit"
        | "follow_up"
      app_role:
        | "admin"
        | "manager"
        | "user"
        | "personnel"
        | "vendor"
        | "accounting"
        | "customer_ops"
      applicant_status:
        | "new"
        | "approved"
        | "rejected"
        | "inactive"
        | "archived"
      application_status:
        | "submitted"
        | "reviewing"
        | "approved"
        | "rejected"
        | "needs_info"
        | "updated"
      appointment_status:
        | "scheduled"
        | "confirmed"
        | "in_progress"
        | "completed"
        | "cancelled"
        | "no_show"
      appointment_type:
        | "inspection"
        | "estimate"
        | "installation"
        | "follow_up"
        | "consultation"
        | "warranty_service"
      change_order_status:
        | "draft"
        | "pending_approval"
        | "approved"
        | "rejected"
        | "invoiced"
        | "pending_field_supervisor"
        | "pending_customer_pm"
        | "approved_pending_wo"
      change_type: "additive" | "deductive"
      claim_status:
        | "filed"
        | "pending_adjuster"
        | "adjuster_scheduled"
        | "approved"
        | "denied"
        | "in_progress"
        | "completed"
      contractor_bill_status:
        | "submitted"
        | "field_verified"
        | "pm_approved"
        | "accounting_approved"
        | "paid"
        | "rejected"
      customer_type:
        | "residential"
        | "commercial"
        | "government"
        | "non_profit"
        | "other"
      estimate_status: "draft" | "pending" | "approved" | "sent" | "closed"
      everify_status:
        | "pending"
        | "verified"
        | "rejected"
        | "expired"
        | "not_required"
      expense_category_type: "vendor" | "personnel" | "both"
      inspection_status: "scheduled" | "in_progress" | "completed" | "cancelled"
      inspection_type:
        | "initial"
        | "progress"
        | "final"
        | "warranty"
        | "storm_damage"
      invoice_status: "draft" | "sent" | "partially_paid" | "paid" | "overdue"
      item_type: "product" | "service" | "labor"
      job_order_status: "active" | "in-progress" | "completed" | "on-hold"
      personnel_payment_type: "regular" | "bonus" | "reimbursement" | "advance"
      personnel_status: "active" | "inactive" | "do_not_hire"
      project_stage:
        | "standby"
        | "task_order"
        | "active"
        | "complete"
        | "canceled"
      project_status: "active" | "completed" | "on-hold"
      purchase_order_status:
        | "draft"
        | "pending_approval"
        | "sent"
        | "acknowledged"
        | "in-progress"
        | "completed"
        | "cancelled"
        | "partially_billed"
        | "fully_billed"
        | "closed"
      quickbooks_sync_status: "synced" | "pending" | "conflict" | "error"
      roof_condition: "excellent" | "good" | "fair" | "poor" | "critical"
      roof_type:
        | "gable"
        | "hip"
        | "flat"
        | "mansard"
        | "gambrel"
        | "shed"
        | "combination"
      room_scope_status: "pending" | "in_progress" | "complete" | "verified"
      room_status: "not_started" | "in_progress" | "complete" | "verified"
      task_order_status: "draft" | "open" | "filled" | "closed"
      task_priority: "low" | "medium" | "high" | "urgent"
      task_status: "pending" | "in_progress" | "completed" | "cancelled"
      tm_ticket_status:
        | "draft"
        | "pending_signature"
        | "signed"
        | "approved"
        | "invoiced"
        | "void"
      unit_status: "not_started" | "in_progress" | "complete" | "verified"
      vendor_bill_status: "draft" | "open" | "paid" | "partially_paid" | "void"
      vendor_status: "active" | "inactive"
      vendor_type: "contractor" | "personnel" | "supplier"
      warranty_status: "active" | "expired" | "claimed" | "voided"
      warranty_type: "manufacturer" | "workmanship" | "extended"
      work_auth_type:
        | "citizen"
        | "permanent_resident"
        | "work_visa"
        | "ead"
        | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      activity_priority: ["low", "medium", "high", "urgent"],
      activity_type: [
        "call",
        "email",
        "meeting",
        "note",
        "site_visit",
        "follow_up",
      ],
      app_role: [
        "admin",
        "manager",
        "user",
        "personnel",
        "vendor",
        "accounting",
        "customer_ops",
      ],
      applicant_status: ["new", "approved", "rejected", "inactive", "archived"],
      application_status: [
        "submitted",
        "reviewing",
        "approved",
        "rejected",
        "needs_info",
        "updated",
      ],
      appointment_status: [
        "scheduled",
        "confirmed",
        "in_progress",
        "completed",
        "cancelled",
        "no_show",
      ],
      appointment_type: [
        "inspection",
        "estimate",
        "installation",
        "follow_up",
        "consultation",
        "warranty_service",
      ],
      change_order_status: [
        "draft",
        "pending_approval",
        "approved",
        "rejected",
        "invoiced",
        "pending_field_supervisor",
        "pending_customer_pm",
        "approved_pending_wo",
      ],
      change_type: ["additive", "deductive"],
      claim_status: [
        "filed",
        "pending_adjuster",
        "adjuster_scheduled",
        "approved",
        "denied",
        "in_progress",
        "completed",
      ],
      contractor_bill_status: [
        "submitted",
        "field_verified",
        "pm_approved",
        "accounting_approved",
        "paid",
        "rejected",
      ],
      customer_type: [
        "residential",
        "commercial",
        "government",
        "non_profit",
        "other",
      ],
      estimate_status: ["draft", "pending", "approved", "sent", "closed"],
      everify_status: [
        "pending",
        "verified",
        "rejected",
        "expired",
        "not_required",
      ],
      expense_category_type: ["vendor", "personnel", "both"],
      inspection_status: ["scheduled", "in_progress", "completed", "cancelled"],
      inspection_type: [
        "initial",
        "progress",
        "final",
        "warranty",
        "storm_damage",
      ],
      invoice_status: ["draft", "sent", "partially_paid", "paid", "overdue"],
      item_type: ["product", "service", "labor"],
      job_order_status: ["active", "in-progress", "completed", "on-hold"],
      personnel_payment_type: ["regular", "bonus", "reimbursement", "advance"],
      personnel_status: ["active", "inactive", "do_not_hire"],
      project_stage: [
        "standby",
        "task_order",
        "active",
        "complete",
        "canceled",
      ],
      project_status: ["active", "completed", "on-hold"],
      purchase_order_status: [
        "draft",
        "pending_approval",
        "sent",
        "acknowledged",
        "in-progress",
        "completed",
        "cancelled",
        "partially_billed",
        "fully_billed",
        "closed",
      ],
      quickbooks_sync_status: ["synced", "pending", "conflict", "error"],
      roof_condition: ["excellent", "good", "fair", "poor", "critical"],
      roof_type: [
        "gable",
        "hip",
        "flat",
        "mansard",
        "gambrel",
        "shed",
        "combination",
      ],
      room_scope_status: ["pending", "in_progress", "complete", "verified"],
      room_status: ["not_started", "in_progress", "complete", "verified"],
      task_order_status: ["draft", "open", "filled", "closed"],
      task_priority: ["low", "medium", "high", "urgent"],
      task_status: ["pending", "in_progress", "completed", "cancelled"],
      tm_ticket_status: [
        "draft",
        "pending_signature",
        "signed",
        "approved",
        "invoiced",
        "void",
      ],
      unit_status: ["not_started", "in_progress", "complete", "verified"],
      vendor_bill_status: ["draft", "open", "paid", "partially_paid", "void"],
      vendor_status: ["active", "inactive"],
      vendor_type: ["contractor", "personnel", "supplier"],
      warranty_status: ["active", "expired", "claimed", "voided"],
      warranty_type: ["manufacturer", "workmanship", "extended"],
      work_auth_type: [
        "citizen",
        "permanent_resident",
        "work_visa",
        "ead",
        "other",
      ],
    },
  },
} as const
