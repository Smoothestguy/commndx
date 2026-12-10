import { useState, useEffect, useCallback, useRef } from "react";
import { renderMergeTags } from "@/lib/mergeTags";
import { useParams, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { format } from "date-fns";
import { MapPin, Calendar, Users, CheckCircle2, Loader2, Mail, AlertTriangle, Navigation, UserCheck, X, DollarSign, Facebook } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useJobPostingByToken, useSubmitApplication } from "@/integrations/supabase/hooks/useStaffingApplications";
import { uploadPrivateFile } from '@/utils/privateUpload';
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { FormField as FormFieldType, FormTheme, FormRow, CoreFieldsConfig, DEFAULT_CORE_FIELDS, FormSettings } from "@/integrations/supabase/hooks/useApplicationFormTemplates";
import { AddressField, AddressValue } from "@/components/form-builder/AddressField";
import { FormattedPhoneInput } from "@/components/form-builder/FormattedPhoneInput";
import { LanguageSelector } from "@/components/form-builder/LanguageSelector";
import { useFormTranslation } from "@/hooks/useFormTranslation";
import { useGeolocation } from "@/hooks/useGeolocation";
import { cn } from "@/lib/utils";
import { SignaturePad } from "@/components/form-builder/SignaturePad";
import { FormFileUpload } from "@/components/form-builder/FormFileUpload";
import { useApplicantLookup, FoundApplicantData, LookupResult } from "@/hooks/useApplicantLookup";
import { suggestEmailFix } from "@/lib/emailTypo";
import { cleanName, normalizeEmail, normalizePhone, normalizeZip } from "@/lib/applyNormalize";
import { captureAttribution } from "@/lib/applySource";
import { SEO } from "@/components/SEO";
import { IntakeConsentBlock } from "@/components/intake/IntakeConsentBlock";
import { GenderRadio } from "@/components/intake/GenderRadio";
import { ProfilePhotoCapture } from "@/components/intake/ProfilePhotoCapture";
import { INTAKE_TEXT, intakeLang, SMS_CONSENT_VERSION, PHOTO_CONSENT_VERSION } from "@/lib/intakeConsents";
import { PublicJobFactsPanel } from "@/components/staffing/PublicJobFactsPanel";
import { SocialPrefillButtons, SocialProfile } from "@/components/staffing/SocialPrefillButtons";
import { CertificationsFormSection, saveCertifications, type CertEntry } from "@/components/staffing/CertificationsFormSection";
import { ContactCodeDialog } from "@/components/verification/ContactCodeDialog";
import { clearStoredDevice, readStoredDevice, writeStoredDevice, type StoredDevice } from "@/lib/applyDevice";
import { VerificationRequiredError } from "@/integrations/supabase/hooks/useStaffingApplications";
import { CONNECTION_SAVED_MESSAGE, isSubmitNetworkError, readApplicationDraft } from '@/lib/applicationSubmit';


// Helper function to render fields based on layout
function renderFieldsWithLayout(
  fields: FormFieldType[], 
  layout: FormRow[] | undefined, 
  renderField: (field: FormFieldType) => React.ReactNode,
  errors: Record<string, string> = {}
) {
  const wrap = (field: FormFieldType) => (
    <div
      key={field.id}
      data-field-id={field.id}
      aria-invalid={errors[field.id] ? true : undefined}
      className={errors[field.id] ? "scroll-mt-24 rounded-lg border-2 border-destructive bg-destructive/5 p-3" : "scroll-mt-24"}
    >
      {renderField(field)}
      {errors[field.id] && (
        <p role="alert" className="mt-1.5 text-sm font-medium text-destructive">{errors[field.id]}</p>
      )}
    </div>
  );

  // If we have a layout, use it
  if (layout && layout.length > 0) {
    const fieldMap = new Map(fields.map(f => [f.id, f]));
    
    return layout.map((row, rowIndex) => {
      const rowFields = row.fieldIds
        .map(id => fieldMap.get(id))
        .filter((f): f is FormFieldType => f !== undefined);
      
      if (rowFields.length === 0) return null;

      const gridClass = rowFields.length === 1 
        ? "grid-cols-1" 
        : rowFields.length === 2 
          ? "grid-cols-1 sm:grid-cols-2" 
          : "grid-cols-1 sm:grid-cols-3";

      return (
        <div key={row.id || rowIndex} className={cn("grid gap-4", gridClass)}>
          {rowFields.map((field) => wrap(field))}
        </div>
      );
    });
  }

  // Fallback: render each field as full width
  return fields.map((field) => wrap(field));
}

// Base schema for core fields. Values are cleaned up first (formatting, +1, ZIP+4, stray spaces, common
// email typos) and only rejected when still unusable.
const baseSchema = z.object({
  first_name: z.string().transform(cleanName).pipe(z.string().min(1, "First name is required / Falta el nombre")),
  last_name: z.string().transform(cleanName).pipe(z.string().min(1, "Last name is required / Falta el apellido")),
  email: z.string().transform(normalizeEmail).pipe(z.string().min(1, "Email is required / Falta el correo").email("That email doesn't look right / Revisa el correo")),
  phone: z.string().transform(normalizePhone).pipe(
    z.string()
      .min(1, "Phone number is required / Falta el teléfono")
      .regex(/^\d{10}$/, "Enter your 10-digit phone number / Ingresa tu número de 10 dígitos")),
  // Optional ZIP never blocks: anything without five digits is simply left empty.
  home_zip: z.string().optional().transform((v) => normalizeZip(v)),
  photo_url: z.string().optional(),
});

// Schema variant used when Home ZIP is marked required in the template settings.
const schemaWithHomeZipRequired = baseSchema.extend({
  home_zip: z.string().optional().transform((v) => normalizeZip(v)).pipe(
    z.string().min(1, "Enter your 5-digit home ZIP code / Ingresa tu código postal de 5 dígitos")),
});

const CORE_FIELD_LABELS: Record<string, string> = {
  first_name: "First name / Nombre",
  last_name: "Last name / Apellido",
  email: "Email / Correo",
  phone: "Phone / Teléfono",
  home_zip: "Home ZIP code / Código postal",
};

const FRG_FACEBOOK_URL = "https://www.facebook.com/profile.php?id=100090326967604";
const REDIRECT_SECONDS = 4;

/**
 * Rendered only on the post-submit success screen. Counts down, then sends the
 * applicant to FRG's Facebook page. The explicit button beside it stays usable
 * for anyone whose browser blocks the automatic navigation.
 */
function FacebookFollowRedirect() {
  const [secondsLeft, setSecondsLeft] = useState(REDIRECT_SECONDS);
  const redirected = useRef(false);

  useEffect(() => {
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      const remaining = Math.max(
        0,
        REDIRECT_SECONDS - Math.floor((Date.now() - startedAt) / 1000),
      );
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(id);
        if (!redirected.current) {
          redirected.current = true;
          window.location.href = FRG_FACEBOOK_URL;
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  if (secondsLeft <= 0) return null;

  return (
    <p className="text-xs text-muted-foreground">Redirecting in {secondsLeft}…</p>
  );
}

export default function PublicApplicationForm() {
  // Force dark theme on public applicant form (brand consistency)
  useEffect(() => {
    const root = document.documentElement;
    const hadDark = root.classList.contains("dark");
    const hadLight = root.classList.contains("light");
    root.classList.remove("light");
    root.classList.add("dark");
    return () => {
      if (!hadDark) root.classList.remove("dark");
      if (hadLight) root.classList.add("light");
    };
  }, []);
  const { token } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  // Workforce invite deep link: /apply/<public_token>?inv=<invite_token>
  const inviteToken = searchParams.get("inv");
  // Personal one-time link from texting JOBS: /apply/<public_token>?t=<token>
  const linkToken = inviteToken ? null : searchParams.get("t");
  const [submitted, setSubmitted] = useState(false);
  const [customFields, setCustomFields] = useState<FormFieldType[]>([]);
  const [customLayout, setCustomLayout] = useState<FormRow[]>([]);
  const [customAnswers, setCustomAnswers] = useState<Record<string, any>>({});
  const [theme, setTheme] = useState<FormTheme>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [formTemplateId, setFormTemplateId] = useState<string | undefined>();
  const [uploadingFields, setUploadingFields] = useState<Set<string>>(new Set());
  const [coreFields, setCoreFields] = useState<CoreFieldsConfig>(DEFAULT_CORE_FIELDS);
  const [formSettings, setFormSettings] = useState<FormSettings>({});
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [customFieldErrors, setCustomFieldErrors] = useState<Record<string, string>>({});
  const [submitFailureMessage, setSubmitFailureMessage] = useState<string | null>(null);
  // Only set when an existing contact matched; normal new applicants never see a code.
  const [codeChannel, setCodeChannel] = useState<"email" | "sms" | null>(null);
  const verificationRef = useRef<{ proof_id?: string; skip?: boolean } | undefined>(undefined);
  const draftKey = `application_draft:${token || ''}`;
  // A draft only counts once the applicant is past the phone step; an empty one must not skip the
  // phone-first entry, the remembered-device offer or a texted link on refresh.
  const [savedDraft] = useState(() => { const d = readApplicationDraft(draftKey); return d?.expressPath ? d : null; });
  // ?src= / ?ref= are read once and kept for the whole form session (personal invite links set their own source).
  const [attribution] = useState(() => (token ? captureAttribution(token, searchParams) : {}));

  const [smsConsent, setSmsConsent] = useState(false);
  const [smsConsentError, setSmsConsentError] = useState<string | null>(null);
  const [photoConsent, setPhotoConsent] = useState(false);
  const [photoConsentError, setPhotoConsentError] = useState<string | null>(null);
  const [gender, setGender] = useState<"male" | "female" | null>(null);
  const [genderError, setGenderError] = useState<string | null>(null);
  
  // Returning applicant auto-fill state
  const [isReturningApplicant, setIsReturningApplicant] = useState(false);
  const [coreFieldsLocked, setCoreFieldsLocked] = useState(false);
  const [customFieldsLocked, setCustomFieldsLocked] = useState(false);
  const [lockedAnswerIds, setLockedAnswerIds] = useState<Set<string>>(new Set());
  const { lookupApplicant, isLookingUp, foundApplicant, clearApplicant } = useApplicantLookup();

  // Express apply gate
  type ExpressPath = null | "returning" | "new";
  const [expressPath, setExpressPath] = useState<ExpressPath>(null);
  const [stepPhone, setStepPhone] = useState("");
  const [expressChecking, setExpressChecking] = useState(false);
  const [phoneCodeOpen, setPhoneCodeOpen] = useState(false);
  // Returning via verified phone: email stays editable; the phone proof lets submit update it.
  const [phoneProofMode, setPhoneProofMode] = useState(false);
  // Remembered device ("Apply as Juan G.?"); token issued only after a trusted submission.
  const [deviceInfo, setDeviceInfo] = useState<StoredDevice | null>(() => readStoredDevice());
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [linkState, setLinkState] = useState<"idle" | "redeeming" | "invalid">(linkToken ? "redeeming" : "idle");
  const [positionApplyingFor, setPositionApplyingFor] = useState<string>("");
  const [positionId, setPositionId] = useState<string>("");
  const isExpressMode = expressPath === "returning";

  const { data: posting, isLoading, error } = useJobPostingByToken(token || "");
  const submitApplication = useSubmitApplication();
  
  // Geolocation — only prompt on mount when the template actually requires it.
  // Otherwise we ask silently at submit time with a short timeout (non-blocking).
  const { geoData, isRequesting: isRequestingLocation, requestLocation, hasLocation } =
    useGeolocation(!!formSettings.requireLocation);


  // Translation hook
  const {
    currentLanguage,
    changeLanguage,
    isTranslating,
    getCoreLabel,
    getCustomField,
    getUIText,
    supportedLanguages,
  } = useFormTranslation({
    formTemplateId,
    customFields,
    successMessage: successMessage || undefined,
  });

  // Fetch form template if the posting has one
  useEffect(() => {
    const fetchTemplate = async () => {
      if (posting?.form_template_id) {
        setFormTemplateId(posting.form_template_id);
        const { data: template, error } = await supabase
          .from("application_form_templates")
          .select("fields, theme, success_message, settings")
          .eq("id", posting.form_template_id)
          .single();
        
        if (!error && template) {
          // Parse settings including core fields and requirements
          const settings = template.settings as unknown as FormSettings | null;
          if (settings) {
            setFormSettings(settings);
            if (settings.coreFields) {
              setCoreFields(settings.coreFields);
            }
          }
          if (template.fields) {
            const fields = template.fields as unknown as FormFieldType[];
            setCustomFields(fields);
            
            // Generate layout from fields if not provided (each field gets its own row)
            const generatedLayout: FormRow[] = fields.map(f => ({
              id: `row_${f.id}`,
              fieldIds: [f.id]
            }));
            setCustomLayout(generatedLayout);
            
            // Initialize default values for custom fields
            const defaults: Record<string, any> = {};
            fields.forEach(field => {
              if (field.type === "checkbox") {
                defaults[field.id] = false;
              } else if (field.type === "multiselect") {
                defaults[field.id] = [];
              } else if (field.type === "address") {
                defaults[field.id] = { street: "", line2: "", city: "", state: "", zip: "" };
              } else if (field.type === "file") {
                defaults[field.id] = null;
              } else {
                defaults[field.id] = "";
              }
            });
            setCustomAnswers(prev => ({ ...defaults, ...prev, ...(savedDraft?.customAnswers || {}) }));
          }
          if (template.theme) {
            const nextTheme = template.theme as unknown as FormTheme;
            if(nextTheme.backgroundImage){const media=await supabase.functions.invoke('intake-media',{body:{purpose:'apply',token}});setTheme({...nextTheme,backgroundImage:media.data?.url||undefined});}else setTheme(nextTheme);
          }
          if (template.success_message) {
            setSuccessMessage(template.success_message);
          }
        }
      }
    };
    
    if (posting) {
      fetchTemplate();
    }
  }, [posting]);

  const activeSchema = formSettings.requireHomeZip ? schemaWithHomeZipRequired : baseSchema;
  const form = useForm({
    resolver: zodResolver(activeSchema),
    defaultValues: {
      first_name: "",
      last_name: "",
      email: "",
      phone: "",
      home_zip: "",
      photo_url: "",
    },
  });

  // ---------------------------------------------------------------------------
  // Auto-save partial applicant info (name + phone + email) so we never lose a
  // lead if the user abandons or hits an error before submitting.
  // Uses a per-browser session id stored in sessionStorage and upserts via the
  // save_application_attempt RPC (anon-safe, cannot read anyone else's data).
  // ---------------------------------------------------------------------------
  const watchedFirst = form.watch("first_name");
  const watchedLast = form.watch("last_name");
  const watchedPhone = form.watch("phone");
  const watchedEmail = form.watch("email");

  useEffect(() => {
    if (!posting?.id || submitted) return;

    // Require at least a name-start OR a partial phone/email to be worth saving
    const hasSomething =
      (watchedFirst && watchedFirst.trim().length >= 2) ||
      (watchedLast && watchedLast.trim().length >= 2) ||
      (watchedPhone && watchedPhone.replace(/\D/g, "").length >= 3) ||
      (watchedEmail && watchedEmail.includes("@"));
    if (!hasSomething) return;

    // Stable per-session id (per posting) so repeated edits update one row.
    const storageKey = `application_attempt_session:${posting.id}`;
    let sessionId = sessionStorage.getItem(storageKey);
    if (!sessionId) {
      sessionId =
        (crypto as any)?.randomUUID?.() ??
        `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(storageKey, sessionId);
    }

    const timeout = setTimeout(() => {
      supabase
        .rpc("save_application_attempt" as any, {
          _session_id: sessionId,
          _job_posting_id: posting.id,
          _first_name: watchedFirst || null,
          _last_name: watchedLast || null,
          _phone: watchedPhone || null,
          _email: watchedEmail || null,
          _user_agent: navigator.userAgent.slice(0, 300),
        })
        .then(({ error }) => {
          if (error) console.warn("[Attempt] auto-save failed (non-fatal)", error);
        });
    }, 800);

    return () => clearTimeout(timeout);
  }, [posting?.id, submitted, watchedFirst, watchedLast, watchedPhone, watchedEmail]);

  // Log silent failures (e.g. photo upload failures) against the current
  // session's attempt row so we can see them in the DB going forward.
  const logAttemptError = useCallback((reason: string) => {
    if (!posting?.id) return;
    const storageKey = `application_attempt_session:${posting.id}`;
    const sessionId = sessionStorage.getItem(storageKey);
    if (!sessionId) return;
    supabase
      .rpc("log_application_attempt_error" as any, {
        _session_id: sessionId,
        _job_posting_id: posting.id,
        _last_error: reason,
      })
      .then(({ error }) => {
        if (error) console.warn("[Attempt] log_application_attempt_error failed (non-fatal)", error);
      });
  }, [posting?.id]);


  // ---------------------------------------------------------------------------
  // Application Watchdog instrumentation.
  // Every path that stops an applicant is logged to public.application_events
  // through the anon-safe log_application_event RPC, so failures are never
  // silent again. Uses the same per-posting sessionStorage session id.
  // ---------------------------------------------------------------------------
  const ensureSessionId = useCallback((): string | null => {
    const scope = posting?.id || token;
    if (!scope) return null;
    const storageKey = `application_attempt_session:${scope}`;
    let sessionId = sessionStorage.getItem(storageKey);
    if (!sessionId) {
      sessionId =
        (crypto as any)?.randomUUID?.() ??
        `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(storageKey, sessionId);
    }
    return sessionId;
  }, [posting?.id, token]);

  // Prefill from a workforce invite and skip the Express gate.
  const [inviteApplied, setInviteApplied] = useState(false);
  useEffect(() => {
    if (!inviteToken || inviteApplied) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc("get_workforce_invite", { _token: inviteToken });
      const invite = Array.isArray(data) ? data[0] : data;
      if (cancelled || error || !invite) return;
      form.setValue("first_name", invite.first_name ?? "");
      form.setValue("last_name", invite.last_name ?? "");
      if (invite.phone) form.setValue("phone", invite.phone);
      if (invite.email) form.setValue("email", invite.email);
      setExpressPath("returning");
      setInviteApplied(true);
      supabase.rpc("mark_workforce_invite_opened", { _token: inviteToken });
    })();
    return () => { cancelled = true; };
  }, [inviteToken, inviteApplied, form]);

  const logEvent = useCallback(
    (
      eventType: string,
      opts: {
        stage?: string;
        fieldId?: string;
        fieldLabel?: string;
        errorCode?: string;
        message?: string;
      } = {}
    ) => {
      const sessionId = ensureSessionId();
      if (!sessionId) return;
      supabase
        .rpc("log_application_event" as any, {
          _session_id: sessionId,
          _job_posting_id: posting?.id ?? null,
          _event_type: eventType,
          _stage: opts.stage ?? null,
          _field_id: opts.fieldId ?? null,
          _field_label: opts.fieldLabel ?? null,
          _error_code: opts.errorCode ?? null,
          _message: opts.message ? String(opts.message).slice(0, 500) : null,
          _user_agent: navigator.userAgent.slice(0, 300),
        })
        .then(({ error }) => {
          if (error) console.warn("[Watchdog] event log failed (non-fatal)", error);
        });
    },
    [ensureSessionId, posting?.id]
  );

  // Upload failures land in both the attempt row and the event stream.
  const handleUploadError = useCallback(
    (reason: string) => {
      logAttemptError(reason);
      logEvent("upload_error", { message: reason });
    },
    [logAttemptError, logEvent]
  );

  // Posting / template load failures
  const loggedLoadError = useRef(false);
  useEffect(() => {
    if (error && !loggedLoadError.current) {
      loggedLoadError.current = true;
      logEvent("form_load_error", {
        stage: "posting_fetch",
        message: (error as any)?.message || "Posting could not be loaded",
      });
    }
  }, [error, logEvent]);

  // Geolocation denials / failures
  const loggedGeoError = useRef<string | null>(null);
  useEffect(() => {
    if (geoData.error && loggedGeoError.current !== geoData.error) {
      loggedGeoError.current = geoData.error;
      logEvent("geo_denied", { message: geoData.error });
    }
  }, [geoData.error, logEvent]);




  const isAnswerCompatible = (answer: any, field: FormFieldType): boolean => {
    if (field.type === "radio" || field.type === "dropdown") {
      // Check if the answer is one of the available options
      return field.options?.includes(answer) || false;
    }
    if (field.type === "multiselect") {
      // Check if all selected options exist in current field
      if (!Array.isArray(answer)) return false;
      return answer.every(opt => field.options?.includes(opt));
    }
    if (field.type === "checkbox") {
      return typeof answer === "boolean";
    }
    return true; // Other types are generally compatible
  };

  // Handle auto-fill when applicant is found
  const handleAutoFill = useCallback((lookupResult: LookupResult) => {
    // A restored local draft takes precedence over older application answers.
    if (savedDraft) return;
    const applicantData = lookupResult.applicant;
    if (!applicantData) return;
    
    // Fill core fields
    form.setValue("first_name", applicantData.first_name || "");
    form.setValue("last_name", applicantData.last_name || "");
    form.setValue("email", applicantData.email || "");
    form.setValue("phone", applicantData.phone || "");
    form.setValue("home_zip", applicantData.home_zip || "");
    if (applicantData.photo_url) {
      form.setValue("photo_url", applicantData.photo_url);
    }
    
    // Fill previous custom answers if available
    const prevAnswers = lookupResult.previousAnswers;
    const prevFields = lookupResult.previousFields;
    
    if (prevAnswers && Object.keys(prevAnswers).length > 0) {
      const answeredIds = new Set<string>();
      const mergedAnswers: Record<string, any> = {};
      
      // First pass: exact ID matches
      Object.entries(prevAnswers).forEach(([fieldId, value]) => {
        const currentField = customFields.find(f => f.id === fieldId);
        if (currentField) {
          const hasValue = value !== undefined && value !== null && value !== "" && 
            !(Array.isArray(value) && value.length === 0) &&
            !(typeof value === "object" && Object.keys(value).length === 0);
          
          // Check compatibility and exclude signature fields
          if (hasValue && currentField.type !== "signature" && isAnswerCompatible(value, currentField)) {
            mergedAnswers[fieldId] = value;
            answeredIds.add(fieldId);
          }
        }
      });
      
      // Second pass: smart matching by label similarity for unmatched current fields
      // This handles cases where a new form has similar questions with different IDs
      if (prevFields && prevFields.length > 0) {
        customFields.forEach(currentField => {
          // Skip if already matched or is a signature
          if (answeredIds.has(currentField.id) || currentField.type === "signature") return;
          
          // Find a previous field with similar label and same type
          const normalizeLabel = (label: string) => 
            label.toLowerCase().replace(/[^a-z0-9]/g, '');
          
          const currentLabelNorm = normalizeLabel(currentField.label);
          
          for (const prevField of prevFields) {
            if (prevField.type !== currentField.type) continue;
            
            const prevLabelNorm = normalizeLabel(prevField.label);
            const prevAnswer = prevAnswers[prevField.id];
            
            // Check for exact label match or high similarity
            const isSimilar = currentLabelNorm === prevLabelNorm ||
              currentLabelNorm.includes(prevLabelNorm) ||
              prevLabelNorm.includes(currentLabelNorm);
            
            if (isSimilar && prevAnswer !== undefined) {
              const hasValue = prevAnswer !== null && prevAnswer !== "" && 
                !(Array.isArray(prevAnswer) && prevAnswer.length === 0) &&
                !(typeof prevAnswer === "object" && Object.keys(prevAnswer).length === 0);
              
              if (hasValue && isAnswerCompatible(prevAnswer, currentField)) {
                mergedAnswers[currentField.id] = prevAnswer;
                answeredIds.add(currentField.id);
                break; // Found a match, move to next field
              }
            }
          }
        });
      }
      
      setCustomAnswers(prev => ({ ...prev, ...mergedAnswers }));
      setLockedAnswerIds(answeredIds);
      setCustomFieldsLocked(answeredIds.size > 0);
    }
    
    // Pre-fill SMS consent if they've previously consented
    if (lookupResult.previousSmsConsent) {
      setSmsConsent(true);
    }
    
    setIsReturningApplicant(true);
    setCoreFieldsLocked(true);
    toast.success("Welcome back! We've pre-filled your information from your previous application.");
  }, [form, customFields, savedDraft]);

  // Contact lookups no longer prefill on blur: profile data requires a verified code proof (lookup-applicant).

  // Clear auto-fill and allow editing
  const handleClearAutoFill = useCallback(() => {
    setPhoneProofMode(false);
    verificationRef.current = undefined;
    setIsReturningApplicant(false);
    setCoreFieldsLocked(false);
    setCustomFieldsLocked(false);
    setLockedAnswerIds(new Set());
    setSmsConsent(false);
    clearApplicant();
    form.reset();
    // Reset custom answers to defaults
    const defaults: Record<string, any> = {};
    customFields.forEach(field => {
      if (field.type === "checkbox") {
        defaults[field.id] = false;
      } else if (field.type === "multiselect") {
        defaults[field.id] = [];
      } else if (field.type === "address") {
        defaults[field.id] = { street: "", line2: "", city: "", state: "", zip: "" };
      } else if (field.type === "file") {
        defaults[field.id] = null;
      } else {
        defaults[field.id] = "";
      }
    });
    setCustomAnswers(defaults);
    toast.info("You can now enter new information.");
  }, [clearApplicant, form, customFields]);

  // Phone-first step: check_returning_contact returns ONLY a boolean. Known numbers get a texted code;
  // profile data is fetched only after verification (lookup-applicant checks the proof without consuming it).
  const toFullFormWithPhone = useCallback(() => {
    setPhoneCodeOpen(false);
    setExpressPath("new");
  }, []);

  const handlePhoneContinue = useCallback(async () => {
    const digits = stepPhone.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      toast.error("Enter a 10-digit mobile number / Ingresa un número de 10 dígitos");
      return;
    }
    form.setValue("phone", digits);
    logEvent("phone_step_submitted");
    setExpressChecking(true);
    try {
      const { data, error } = await supabase.rpc("check_returning_contact", { _contact: digits });
      if (error) throw error;
      if (data === true) {
        logEvent("phone_returning_found");
        setPhoneCodeOpen(true);
      } else {
        setExpressPath("new");
      }
    } catch (err: any) {
      logEvent("express_check_error", { message: err?.message || String(err) });
      setExpressPath("new");
    } finally {
      setExpressChecking(false);
    }
  }, [stepPhone, form, logEvent]);

  // Shared by code verification, remembered device and texted links: all end with a fresh phone proof.
  const applyPhoneProof = useCallback(async (proof_id: string) => {
    verificationRef.current = { proof_id };
    const digits = form.getValues("phone");
    const result = await lookupApplicant(undefined, digits, proof_id);
    if (result?.applicant) {
      handleAutoFill(result);
      form.setValue("phone", digits);
      setPhoneProofMode(true);
      setExpressPath("returning");
    } else {
      setExpressPath("new");
    }
  }, [form, lookupApplicant, handleAutoFill]);

  const handlePhoneVerified = useCallback(async (proof_id: string) => {
    logEvent("phone_code_verified");
    await applyPhoneProof(proof_id);
  }, [applyPhoneProof, logEvent]);

  const showDeviceOffer = !!deviceInfo && !inviteToken && !linkToken && !savedDraft && expressPath === null;
  const deviceOfferLogged = useRef(false);
  useEffect(() => {
    if (!showDeviceOffer || !posting?.id || deviceOfferLogged.current) return;
    deviceOfferLogged.current = true;
    logEvent("device_offer_shown");
  }, [showDeviceOffer, posting?.id, logEvent]);

  const forgetDevice = useCallback(() => { clearStoredDevice(); setDeviceInfo(null); }, []);

  const handleDeviceApply = useCallback(async () => {
    if (!deviceInfo || !token) return;
    setDeviceBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("redeem-apply-device", { body: { token: deviceInfo.token, posting_token: token } });
      if (error || !data?.valid || !data?.proof_id || !data?.phone) {
        logEvent("device_invalid", { message: error?.message });
        forgetDevice();
        return;
      }
      logEvent("device_apply");
      form.setValue("phone", data.phone);
      setStepPhone(data.phone);
      await applyPhoneProof(data.proof_id);
    } finally {
      setDeviceBusy(false);
    }
  }, [deviceInfo, token, form, applyPhoneProof, logEvent, forgetDevice]);

  const handleDeviceNotMe = useCallback(() => { logEvent("device_not_me"); forgetDevice(); }, [logEvent, forgetDevice]);

  // ?t= texted link: redeem once, then known numbers go to Express, others to the full form with phone prefilled.
  const linkStarted = useRef(false);
  useEffect(() => {
    if (!linkToken || !token || !posting?.id || linkStarted.current) return;
    if (savedDraft) { setLinkState("idle"); return; }
    linkStarted.current = true;
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke("redeem-apply-link", { body: { token: linkToken, posting_token: token } });
        if (error || !data?.valid || !data?.proof_id || !data?.phone) {
          logEvent("sms_link_invalid", { message: error?.message });
          setLinkState("invalid");
          return;
        }
        logEvent("sms_link_redeemed");
        form.setValue("phone", data.phone);
        setStepPhone(data.phone);
        const { data: known, error: kErr } = await supabase.rpc("check_returning_contact", { _contact: data.phone });
        if (!kErr && known === true) await applyPhoneProof(data.proof_id);
        else setExpressPath("new");
        setLinkState("idle");
      } catch (err: any) {
        logEvent("sms_link_invalid", { message: err?.message || String(err) });
        setLinkState("invalid");
      }
    })();
  }, [linkToken, token, posting?.id, savedDraft, form, applyPhoneProof, logEvent]);

  const maskedStepPhone = (() => {
    const d = (form.getValues("phone") || "").replace(/\D/g, "");
    return `(XXX) XXX-${d.slice(-4)}`;
  })();

  // ---------------------------------------------------------------------------
  // Social prefill (Google / Facebook). Prefill ONLY — no auth account is
  // created for applicants. Fills empty core fields, uploads the profile photo
  // into the existing application-files/profile-photos path, and runs the
  // returning-contact lookup so known applicants land in Express mode.
  // ---------------------------------------------------------------------------
  const handleSocialProfile = useCallback(
    async (profile: SocialProfile) => {
      try {
        const setIfEmpty = (field: "first_name" | "last_name" | "email", value?: string) => {
          if (!value) return;
          const current = (form.getValues(field) || "").trim();
          if (!current) form.setValue(field, field === "email" ? value.toLowerCase() : value);
        };
        setIfEmpty("first_name", profile.first_name);
        setIfEmpty("last_name", profile.last_name);
        setIfEmpty("email", profile.email);

        logEvent("social_prefill", { stage: profile.provider });

        // Profile photo — best effort, never blocks the applicant.
        if (profile.picture_url && !form.getValues("photo_url")) {
          try {
            const res = await fetch(profile.picture_url);
            if (!res.ok) throw new Error(`photo fetch ${res.status}`);
            const blob = await res.blob();
            const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
            const path = `profile-photos/${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${ext}`;
            const uploaded = await uploadPrivateFile('application-files','profile-photos',blob);
            form.setValue("photo_url", uploaded.reference);
          } catch (photoErr: any) {
            console.warn("[SocialPrefill] photo import failed", photoErr);
            logEvent("upload_error", {
              stage: profile.provider,
              message: `social_photo_failed: ${photoErr?.message || photoErr}`,
            });
          }
        }

        // Returning-contact lookup so they can use Express mode.
        if (profile.email) {
          try {
            const { data } = await supabase.rpc("check_returning_contact", { _contact: profile.email });
            setExpressPath(data === true ? "returning" : "new");
            if (data === true) toast.success("Welcome back — we already have your file on record.");
          } catch {
            setExpressPath((p) => p ?? "new");
          }
        } else {
          setExpressPath((p) => p ?? "new");
        }
        toast.success("Prefilled from your profile");
      } catch (err: any) {
        console.warn("[SocialPrefill] failed", err);
      }
    },
    [form, logEvent]
  );




  const handleFileUploadStateChange = useCallback((fieldId: string, isUploading: boolean) => {
    setUploadingFields(prev => {
      const has = prev.has(fieldId);
      if (isUploading === has) return prev;
      const next = new Set(prev);
      if (isUploading) {
        next.add(fieldId);
      } else {
        next.delete(fieldId);
      }
      return next;
    });
  }, []);

  const isAnyFileUploading = uploadingFields.size > 0;

  // Returning applicants get their saved details locked, but only values that are usable: an empty or
  // broken saved phone / ZIP / name stays editable, otherwise the applicant can never get past it.
  const lockedCore = {
    first_name: coreFieldsLocked && cleanName(form.watch("first_name")).length > 0,
    last_name: coreFieldsLocked && cleanName(form.watch("last_name")).length > 0,
    phone: coreFieldsLocked && normalizePhone(form.watch("phone")).length === 10,
    home_zip: coreFieldsLocked && normalizeZip(form.watch("home_zip")).length === 5,
  };

  // Posting positions: a single position is chosen automatically (and its picker hidden).
  const postingPositionList = (((posting as any)?.positions ?? []) as { id: string; position_label: string; advertised_pay_rate: number | null }[]);
  const selectedPosition =
    postingPositionList.find((p) => p.id === positionId) ??
    postingPositionList.find((p) => p.position_label === positionApplyingFor) ??
    (postingPositionList.length === 1 ? postingPositionList[0] : undefined);

  // Scroll the first field that failed validation into view.
  const focusField = (fieldId: string) => {
    if (typeof document === "undefined") return;
    const el = document.querySelector<HTMLElement>(`[data-field-id="${fieldId}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    const target = el.querySelector<HTMLElement>('input:not([type="hidden"]), textarea, select, button[role="radio"], button[role="combobox"], button[role="checkbox"], button');
    target?.focus({ preventScroll: true });
  };

  // Drop a field's highlight as soon as the applicant answers it.
  useEffect(() => {
    setCustomFieldErrors((prev) => {
      const keys = Object.keys(prev).filter((id) => {
        const v = customAnswers[id];
        return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
      });
      return keys.length === Object.keys(prev).length ? prev : Object.fromEntries(keys.map((k) => [k, prev[k]]));
    });
  }, [customAnswers]);

  const validateCustomFields = () => {
    // In express mode, skip non-required custom fields entirely.
    const fieldsToCheck = isExpressMode ? customFields.filter(f => f.required) : customFields;
    const errors: Record<string, string> = {};
    let firstInvalid: { id: string; label: string; message: string } | null = null;

    const fail = (field: FormFieldType, message: string) => {
      errors[field.id] = message;
      if (!firstInvalid) firstInvalid = { id: field.id, label: field.label, message };
    };

    for (const field of fieldsToCheck) {
      if (!field.required) continue;
      const value = customAnswers[field.id];

      if (value === undefined || value === "" || value === null) {
        fail(field, `Required / Obligatorio: ${field.label}`);
        continue;
      }

      if (field.type === "file") {
        const isEmptyObject = typeof value === "object" && Object.keys(value).length === 0;
        const isValidUrl = typeof value === "string" && value.startsWith("http");
        if (isEmptyObject || !isValidUrl) {
          fail(field, `Please upload a file for ${field.label}`);
          continue;
        }
      }

      if (field.type === "address" && typeof value === "object") {
        const addr = value as AddressValue;
        if (!addr.street || !addr.city || !addr.state || !addr.zip) {
          fail(field, `Please complete all required fields in ${field.label}`);
          continue;
        }
      }

      if (field.type === "multiselect" && Array.isArray(value) && value.length === 0) {
        fail(field, `Required / Obligatorio: ${field.label}`);
      }
    }

    setCustomFieldErrors(errors);

    if (firstInvalid) {
      const invalid = firstInvalid as { id: string; label: string; message: string };
      logEvent("submit_blocked", {
        stage: "custom_field_required",
        fieldId: invalid.id,
        fieldLabel: invalid.label,
        message: invalid.message,
      });
      toast.error(invalid.message);
      focusField(invalid.id);
      return false;
    }
    return true;
  };


  const [certEntries, setCertEntries] = useState<CertEntry[]>([]);

  useEffect(() => {
    if (!savedDraft) return;
    form.reset(savedDraft.values);
    setCustomAnswers(savedDraft.customAnswers || {});
    setExpressPath(savedDraft.expressPath || 'new');
    setPositionApplyingFor(savedDraft.positionApplyingFor || '');
    setSmsConsent(!!savedDraft.smsConsent);
    setPhotoConsent(!!savedDraft.photoConsent);
    setGender(savedDraft.gender || null);
    setCertEntries(savedDraft.certEntries || []);
  }, [savedDraft, form]);

  useEffect(() => {
    const save = () => {
      if (submitted || expressPath === null) return;
      try { sessionStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), values: form.getValues(), customAnswers, expressPath, positionApplyingFor, smsConsent, photoConsent, gender, certEntries })); }
      catch { /* Storage can be unavailable; in-memory form remains intact. */ }
    };
    save();
    const subscription = form.watch(save);
    return () => subscription.unsubscribe();
  }, [draftKey, form, customAnswers, expressPath, positionApplyingFor, smsConsent, photoConsent, gender, certEntries, submitted]);

  // One submit at a time: a second tap while intake/certs are still saving used to
  // re-submit and rotate the intake receipt, so the first tap's consents were rejected.
  const submitLockRef = useRef(false);
  const onSubmit = async (data: z.infer<typeof baseSchema>) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    try { await onSubmitInner(data); } finally { submitLockRef.current = false; }
  };

  const onSubmitInner = async (data: z.infer<typeof baseSchema>) => {
    if (!posting) return;

    // Clear previous errors
    setPhotoError(null);
    setSmsConsentError(null);
    setSubmitFailureMessage(null);
    setCustomFieldErrors({});

    const it = INTAKE_TEXT[intakeLang(currentLanguage)];
    setPhotoConsentError(null);
    setGenderError(null);
    let consentBlocked = false;
    if (!smsConsent) { setSmsConsentError(it.smsError); consentBlocked = true; }
    if (!photoConsent) { setPhotoConsentError(it.photoError); consentBlocked = true; }
    if (!isExpressMode && !gender) { setGenderError(it.genderError); consentBlocked = true; }
    if (consentBlocked) {
      const consentMissing = !smsConsent || !photoConsent;
      logEvent("submit_blocked", { stage: "intake_consents_required", fieldId: consentMissing ? "consents" : "gender" });
      toast.error(consentMissing ? it.agreeError : it.genderError);
      // The consent box and gender sit at the top of a long form: bring the missing one into view.
      focusField(consentMissing ? "intake-consents" : "intake-gender");
      return;
    }

    // Validate required profile photo (skipped in express mode)
    const requiresPhoto = !isExpressMode && coreFields.profilePicture && (formSettings.requireProfilePhoto !== false);
    if (requiresPhoto && !data.photo_url) {
      setPhotoError(it.photoRequired);
      logEvent("submit_blocked", { stage: "photo_required" });
      toast.error("Please upload a profile photo to submit your application");
      return;
    }

    // Position select required when the posting has positions
    if (postingPositionList.length > 0 && !selectedPosition) {
      logEvent("submit_blocked", { stage: "position_required" });
      toast.error("Please select the position you're applying for / Selecciona el puesto");
      focusField("position");
      return;
    }

    // Validate required location
    if (formSettings.requireLocation && !hasLocation) {
      logEvent("submit_blocked", {
        stage: "location_required",
        message: geoData.error || "No location captured",
      });
      toast.error("Location access is required to submit this form. Please enable location services and try again.");
      return;
    }

    // Validate SMS consent if required
    if (formSettings.requireSmsConsent && !smsConsent) {
      setSmsConsentError("You must consent to SMS notifications to complete this application");
      logEvent("submit_blocked", { stage: "sms_consent_required" });
      toast.error("You must consent to SMS notifications to complete this application");
      return;
    }


    // Validate custom fields
    if (!validateCustomFields()) return;

    // When location isn't required we still try to capture it, silently, with a
    // short timeout — it must never block or delay the submission meaningfully.
    let geoToSend = geoData;
    if (!formSettings.requireLocation && !hasLocation && typeof navigator !== "undefined" && navigator.geolocation) {
      geoToSend = await new Promise<typeof geoData>((resolve) => {
        let settled = false;
        const done = (value: typeof geoData) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        setTimeout(() => done(geoData), 3000);
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            done({
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              source: "device",
              capturedAt: new Date().toISOString(),
              error: null,
            }),
          () => done(geoData),
          { enableHighAccuracy: false, timeout: 3000, maximumAge: 300000 }
        );
      });
    }



    try {
      // Extract address fields from customAnswers if present
      let extractedAddress = "";
      let extractedCity = "";
      let extractedState = "";
      let extractedZip = data.home_zip || "";

      for (const value of Object.values(customAnswers)) {
        if (typeof value === "object" && value !== null && "city" in value) {
          const addr = value as { street?: string; city?: string; state?: string; zip?: string };
          extractedAddress = addr.street || "";
          extractedCity = addr.city || "";
          extractedState = addr.state || "";
          extractedZip = extractedZip || addr.zip || "";
          break;
        }
      }

      const submitResult = await submitApplication.mutateAsync({
        agencyToken: searchParams.get('agency') || undefined,
        postingToken: token,
        posting_id: posting.id,
        applicant: {
          first_name: data.first_name,
          last_name: data.last_name,
          email: data.email,
          phone: data.phone,
          address: extractedAddress || undefined,
          city: extractedCity || undefined,
          state: extractedState || undefined,
          home_zip: extractedZip || data.home_zip,
          photo_url: data.photo_url,
        },
        answers: {
          ...customAnswers,
          // Exact position (id) plus its label for older screens and exports.
          ...(selectedPosition ? { position_id: selectedPosition.id, position_applying_for: selectedPosition.position_label } : {}),
        },
        attribution: inviteToken ? { ref: attribution.ref } : attribution,
        geo: geoToSend,
        clientSubmittedAt: new Date().toISOString(),
        userAgent: navigator.userAgent,
        smsConsent: smsConsent,
        smsConsentPhone: smsConsent ? data.phone : undefined,
        smsConsentTextVersion: smsConsent ? SMS_CONSENT_VERSION : undefined,
        verification: verificationRef.current,
      });
      verificationRef.current = undefined;
      if ((submitResult as any)?.device_token) {
        const r = submitResult as any;
        writeStoredDevice({ token: r.device_token, label: r.device_label || data.first_name });
      }
      {
        const r = submitResult as any;
        const appId = r?.application?.id ?? r?.id ?? null;
        if (appId) {
          const recordIntake = () => supabase.rpc("record_applicant_intake_secure", {
            p_application: appId, p_receipt: r.intake_token, p_intake: {
            gender: gender,
            photo_url: data.photo_url || null,
            sms_consent: smsConsent,
            sms_version: SMS_CONSENT_VERSION,
            photo_consent: photoConsent,
            photo_version: PHOTO_CONSENT_VERSION,
            language: intakeLang(currentLanguage), },
          });
          let { error: intakeErr } = await recordIntake();
          // One quiet retry for a dropped connection; the application itself is already saved,
          // so a failure here never blocks the applicant.
          if (intakeErr && isSubmitNetworkError(intakeErr)) {
            await new Promise((res) => setTimeout(res, 1500));
            ({ error: intakeErr } = await recordIntake());
          }
          if (intakeErr) logEvent("submit_error", { stage: "intake_consents", message: intakeErr.message });
        }
      }
      logEvent("submit_success", { stage: isExpressMode ? "express" : "full" });
      if (certEntries.some((c) => c.cert_type)) {
        const r = submitResult as any;
        await saveCertifications(
          certEntries,
          r?.id ?? r?.application?.id,
          r?.applicant_id ?? r?.application?.applicant_id,
        );
      }
      if (inviteToken) {
        const appId = (submitResult as any)?.application?.id ?? (submitResult as any)?.id ?? null;
        supabase.rpc("mark_workforce_invite_used", {
          _token: inviteToken,
          _application_id: appId,
        });
      }
      toast.success("Thank you for applying! We appreciate your interest and will review your application soon.");
      setSubmitted(true);
      try { sessionStorage.removeItem(draftKey); } catch { /* unavailable storage */ }
    } catch (err: any) {
      if (err instanceof VerificationRequiredError) {
        verificationRef.current = undefined;
        logEvent("verification_required", { stage: err.channel });
        setCodeChannel(err.channel);
        return;
      }
      console.error("[Form] Application submission error:", err);

      let friendly =
        "We couldn't send your application just now. Please try again in a moment. / No pudimos enviar tu solicitud. Inténtalo de nuevo en un momento.";

      if (isSubmitNetworkError(err)) {
        friendly = CONNECTION_SAVED_MESSAGE;
      } else if (err?.message === "DUPLICATE_APPLICATION" || err?.code === "23505") {
        friendly =
          "You've already applied for this position. / Ya aplicaste para esta posición.";
      } else if (err?.message?.includes("row-level security")) {
        friendly =
          "Something on our side blocked the submission. We've been notified — please try again shortly. / Algo de nuestro lado bloqueó el envío. Ya fuimos notificados; inténtalo pronto.";
      } else if (err?.code === "PGRST301") {
        friendly =
          "Connection problem. Please check your signal and try again. / Problema de conexión. Revisa tu señal e inténtalo de nuevo.";
      }

      logEvent("submit_error", {
        stage: isExpressMode ? "express" : "full",
        errorCode: err?.code ? String(err.code) : undefined,
        message: err?.message || String(err),
      });
      setSubmitFailureMessage(friendly);
    }
  };


  const updateCustomAnswer = (fieldId: string, value: any) => {
    setCustomAnswers(prev => ({ ...prev, [fieldId]: value }));
  };

  const renderCustomField = (field: FormFieldType) => {
    const value = customAnswers[field.id];
    const translated = getCustomField(field.id);
    const isFieldLocked = lockedAnswerIds.has(field.id);
    
    // Locked styling
    const lockedInputClass = isFieldLocked ? "bg-muted cursor-not-allowed opacity-70" : "";
    
    // Grid layout for options
    const optionGridClass = field.optionLayout === "grid" 
      ? "grid grid-cols-2 sm:grid-cols-3 gap-2" 
      : "space-y-2";

    switch (field.type) {
      case "section":
        return (
          <div key={field.id} className="pt-4 pb-2 border-b">
            <h3 className="text-lg font-semibold">{translated.label}</h3>
            {translated.helpText && (
              <p className="text-sm text-muted-foreground mt-1">{translated.helpText}</p>
            )}
          </div>
        );

      case "firstname":
      case "lastname":
      case "text":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <Input
              value={value || ""}
              onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value)}
              placeholder={translated.placeholder}
              readOnly={isFieldLocked}
              className={cn(lockedInputClass)}
            />
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "email":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <div className="relative flex items-center">
              {field.showIcon !== false && (
                <div className="absolute left-0 flex items-center justify-center w-10 h-full bg-muted border border-r-0 rounded-l-md">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                </div>
              )}
              <Input
                type="email"
                value={value || ""}
                onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value)}
                placeholder={translated.placeholder}
                readOnly={isFieldLocked}
                className={cn(field.showIcon !== false ? "pl-12 rounded-l-none" : "", lockedInputClass)}
              />
            </div>
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "phone":
        return (
          <div key={field.id}>
            {field.showIcon !== false ? (
              <FormattedPhoneInput
                label={translated.label + (field.required ? " *" : "")}
                value={value || ""}
                onChange={(v) => !isFieldLocked && updateCustomAnswer(field.id, v)}
                helpText={translated.helpText}
                showIcon={true}
                disabled={isFieldLocked}
                className={lockedInputClass}
              />
            ) : (
              <div className="space-y-2">
                <FormLabel>
                  {translated.label}
                  {field.required && " *"}
                </FormLabel>
                <Input
                  type="tel"
                  value={value || ""}
                  onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value.replace(/\D/g, ""))}
                  placeholder={translated.placeholder}
                  maxLength={10}
                  readOnly={isFieldLocked}
                  className={cn(lockedInputClass)}
                />
                {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
              </div>
            )}
          </div>
        );

      case "address":
        return (
          <div key={field.id}>
            <AddressField
              label={translated.label + (field.required ? " *" : "")}
              value={value as AddressValue}
              onChange={(v) => !isFieldLocked && updateCustomAnswer(field.id, v)}
              helpText={translated.helpText}
              disabled={isFieldLocked}
            />
          </div>
        );

      case "textarea":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <Textarea
              value={value || ""}
              onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value)}
              placeholder={translated.placeholder}
              className={cn("min-h-[100px]", lockedInputClass)}
              readOnly={isFieldLocked}
            />
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "number":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <Input
              type="number"
              value={value || ""}
              onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value)}
              placeholder={translated.placeholder}
              readOnly={isFieldLocked}
              className={cn(lockedInputClass)}
            />
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "dropdown":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <Select
              value={value || ""}
              onValueChange={(v) => !isFieldLocked && updateCustomAnswer(field.id, v)}
              disabled={isFieldLocked}
            >
              <SelectTrigger className={cn(lockedInputClass)}>
                <SelectValue placeholder={`Select ${translated.label.toLowerCase()}`} />
              </SelectTrigger>
              <SelectContent>
                {(translated.options || field.options)?.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "multiselect":
        const selectedValues = Array.isArray(value) ? value : [];
        const multiselectOptions = translated.options || field.options || [];
        return (
          <div key={field.id} className={cn("space-y-2", isFieldLocked && "opacity-70 pointer-events-none")}>
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <div className={optionGridClass}>
              {multiselectOptions.map((option) => (
                <div key={option} className="flex items-center gap-2">
                  <Checkbox
                    checked={selectedValues.includes(option)}
                    disabled={isFieldLocked}
                    onCheckedChange={(checked) => {
                      if (isFieldLocked) return;
                      if (checked) {
                        updateCustomAnswer(field.id, [...selectedValues, option]);
                      } else {
                        updateCustomAnswer(field.id, selectedValues.filter((v: string) => v !== option));
                      }
                    }}
                  />
                  <Label className="font-normal text-sm">{option}</Label>
                </div>
              ))}
            </div>
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "checkbox":
        return (
          <div key={field.id} className={cn("flex flex-row items-start space-x-3 space-y-0", isFieldLocked && "opacity-70 pointer-events-none")}>
            <Checkbox
              checked={value || false}
              disabled={isFieldLocked}
              onCheckedChange={(checked) => !isFieldLocked && updateCustomAnswer(field.id, checked)}
            />
            <div className="space-y-1 leading-none">
              <FormLabel>
                {translated.label}
                {field.required && " *"}
              </FormLabel>
              {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
            </div>
          </div>
        );

      case "radio":
        const radioOptions = translated.options || field.options || [];
        return (
          <div key={field.id} className={cn("space-y-2", isFieldLocked && "opacity-70 pointer-events-none")}>
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <RadioGroup
              value={value || ""}
              onValueChange={(v) => !isFieldLocked && updateCustomAnswer(field.id, v)}
              className={optionGridClass}
              disabled={isFieldLocked}
            >
              {radioOptions.map((option) => (
                <div key={option} className="flex items-center space-x-2">
                  <RadioGroupItem value={option} id={`${field.id}-${option}`} disabled={isFieldLocked} />
                  <FormLabel htmlFor={`${field.id}-${option}`} className="font-normal">
                    {option}
                  </FormLabel>
                </div>
              ))}
            </RadioGroup>
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "date":
        return (
          <div key={field.id} className="space-y-2">
            <FormLabel>
              {translated.label}
              {field.required && " *"}
            </FormLabel>
            <Input
              type="date"
              value={value || ""}
              onChange={(e) => !isFieldLocked && updateCustomAnswer(field.id, e.target.value)}
              readOnly={isFieldLocked}
              className={cn(lockedInputClass)}
            />
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "file":
        return (
          <div key={field.id}>
            <FormFileUpload
              value={value as string | null}
              onChange={(url) => !isFieldLocked && updateCustomAnswer(field.id, url)}
              onUploadStateChange={(isUploading) => handleFileUploadStateChange(field.id, isUploading)}
              onUploadError={handleUploadError}
              label={translated.label}
              required={field.required}
              helpText={translated.helpText}
              acceptedFileTypes={field.acceptedFileTypes}
              maxFileSize={field.maxFileSize}
              storageBucket="application-files"
              storagePath="form-uploads"
              disabled={isFieldLocked}
            />
          </div>
        );

      case "signature":
        // Signature is NEVER locked - always allow signing
        return (
          <div key={field.id}>
            <SignaturePad
              value={value as string | undefined}
              onChange={(sig) => updateCustomAnswer(field.id, sig)}
              label={translated.label}
              required={field.required}
              helpText={translated.helpText}
            />
          </div>
        );

      default:
        return null;
    }
  };

  // Get background style from theme
  // Detect mobile devices - iOS Safari has rendering bugs with background-attachment: fixed
  const isMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  const getBackgroundStyle = () => {
    if (theme.backgroundImage) {
      return {
        backgroundImage: `url(${theme.backgroundImage})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        // Use scroll on mobile to prevent black screen when camera/photo picker is triggered
        backgroundAttachment: isMobile ? "scroll" : "fixed",
      };
    }
    if (theme.backgroundGradient) {
      return { background: theme.backgroundGradient };
    }
    if (theme.backgroundColor) {
      return { backgroundColor: theme.backgroundColor };
    }
    return {};
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !posting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="max-w-md w-full">
          <CardHeader className="text-center">
            <CardTitle className="text-destructive">Position Unavailable</CardTitle>
            <CardDescription>
              This job posting is no longer accepting applications or does not exist.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <div 
        className="min-h-screen flex items-center justify-center p-4"
        style={{
          ...getBackgroundStyle(),
          fontFamily: theme.fontFamily || "inherit",
        }}
      >
        <Card className="max-w-md w-full">
          <CardHeader className="text-center">
            <CheckCircle2 className="h-16 w-16 text-green-500 mx-auto mb-4" />
            <CardTitle>Application Received!</CardTitle>
            <CardDescription>
              {successMessage || "Thank you for applying. We will review your application and contact you if you're selected."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-center">
            <p className="text-sm font-medium">
              Follow us on Facebook for new job postings
              <span className="mt-0.5 block text-muted-foreground">
                Síguenos en Facebook para nuevos trabajos
              </span>
            </p>
            <Button
              asChild
              size="lg"
              className="w-full bg-facebook text-facebook-foreground hover:bg-facebook/90"
            >
              <a href={FRG_FACEBOOK_URL} rel="noopener noreferrer">
                <Facebook className="h-5 w-5" />
                Follow us on Facebook
              </a>
            </Button>
            <FacebookFollowRedirect />
          </CardContent>
        </Card>
      </div>
    );
  }

  const taskOrder = posting.project_task_orders;
  const hasTheme = theme.backgroundImage || theme.backgroundGradient || theme.backgroundColor;

  return (
    <>
      {codeChannel && posting && (
        <ContactCodeDialog
          open={!!codeChannel}
          onOpenChange={(o) => { if (!o) setCodeChannel(null); }}
          context={{ kind: "apply", posting_id: posting.id, posting_token: token, agency_token: searchParams.get("agency") || undefined }}
          contactType={codeChannel === "sms" ? "phone" : "email"}
          contact={codeChannel === "sms" ? form.getValues("phone") : form.getValues("email")}
          intro="This contact is already on file. Enter the code we sent to confirm it's you. / Este contacto ya está registrado. Ingresa el código que enviamos para confirmar que eres tú."
          onVerified={(proof_id) => { verificationRef.current = { proof_id }; logEvent("verification_passed"); void form.handleSubmit(onSubmit)(); }}
          onSkip={() => { verificationRef.current = { skip: true }; logEvent("verification_skipped"); void form.handleSubmit(onSubmit)(); }}
        />
      )}
      {phoneCodeOpen && posting && (
        <ContactCodeDialog
          open={phoneCodeOpen}
          onOpenChange={(o) => { if (!o) setPhoneCodeOpen(false); }}
          context={{ kind: "apply", posting_id: posting.id, posting_token: token, agency_token: searchParams.get("agency") || undefined }}
          contactType="phone"
          contact={form.getValues("phone")}
          intro={`Welcome back! We texted a code to ${maskedStepPhone}. / ¡Bienvenido de nuevo! Te enviamos un código al ${maskedStepPhone}.`}
          skipLabel="Continue without code / Continuar sin código"
          onVerified={(proof_id) => { void handlePhoneVerified(proof_id); }}
          onSkip={() => { logEvent("phone_code_skipped"); toFullFormWithPhone(); }}
          onSendFailed={(reason) => { logEvent("verification_send_failed", { stage: "phone_step", message: reason }); toast.info("We couldn't text a code — please continue with the form. / No pudimos enviar el código — continúa con la solicitud."); toFullFormWithPhone(); }}
        />
      )}
      <SEO 
        title={`Apply - ${taskOrder.title}`}
        description={taskOrder.job_description?.slice(0, 160) || "Submit your job application"}
        image={theme.backgroundImage}
      />
      <div 
        className={cn("min-h-screen py-8 px-4", !hasTheme && "bg-muted/30")}
        style={{
          ...getBackgroundStyle(),
          fontFamily: theme.fontFamily || "inherit",
        }}
      >
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Language Selector */}
        <div className="flex justify-end">
          <LanguageSelector
            currentLanguage={currentLanguage}
            onLanguageChange={changeLanguage}
            isTranslating={isTranslating}
          />
        </div>

        {/* Job Info Card */}
        <Card 
          className={cn(theme.backgroundImage && "backdrop-blur-sm")}
          style={theme.backgroundImage ? { 
            backgroundColor: `hsl(var(--background) / ${(theme.cardOpacity ?? 90) / 100})` 
          } : undefined}
        >
          <CardHeader>
            <CardTitle className="text-xl">{taskOrder.title}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {(() => {
              const publicPositions = (((posting as any).positions ?? []) as {
                advertised_pay_rate: number | null;
              }[]);
              const rates = publicPositions
                .map((p) => p.advertised_pay_rate)
                .filter((r): r is number => r != null);
              const payLabel = rates.length
                ? rates.every((r) => r === rates[0])
                  ? `$${rates[0]}/hr`
                  : `$${Math.min(...rates)}–$${Math.max(...rates)}/hr`
                : null;
              // Derive a short city/state chunk from the address (last two comma parts).
              const addr = taskOrder.location_address || "";
              const parts = addr.split(",").map((s) => s.trim()).filter(Boolean);
              const shortLoc = parts.length >= 2
                ? `${parts[parts.length - 2]}, ${parts[parts.length - 1].split(" ")[0]}`
                : addr;
              const openings = taskOrder.headcount_needed || 0;
              return (
                <div className="flex flex-wrap gap-2">
                  {payLabel && (
                    <Badge className="text-sm px-3 py-1.5 gap-1.5" variant="default">
                      <DollarSign className="h-4 w-4" /> {payLabel}
                    </Badge>
                  )}
                  {taskOrder.start_at && (
                    <Badge className="text-sm px-3 py-1.5 gap-1.5" variant="secondary">
                      <Calendar className="h-4 w-4" /> Starts {format(new Date(taskOrder.start_at), "MMM d")}
                    </Badge>
                  )}
                  {shortLoc && (
                    <Badge className="text-sm px-3 py-1.5 gap-1.5" variant="secondary">
                      <MapPin className="h-4 w-4" /> {shortLoc}
                    </Badge>
                  )}
                  {openings > 0 && (
                    <Badge className="text-sm px-3 py-1.5 gap-1.5" variant="secondary">
                      <Users className="h-4 w-4" /> {openings} opening{openings === 1 ? "" : "s"}
                    </Badge>
                  )}
                </div>
              );
            })()}

            {taskOrder.job_description && (
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                {renderMergeTags(taskOrder.job_description, {
                  project: (taskOrder as any).projects ?? null,
                  taskOrder,
                  positions: ((posting as any).positions ?? []) as any,
                })}
              </p>
            )}
            {taskOrder.location_address && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" />
                <span>{taskOrder.location_address}</span>
              </div>
            )}
            <PublicJobFactsPanel
              taskOrder={taskOrder as any}
              positions={((posting as any).positions ?? []) as any}
            />
          </CardContent>
        </Card>

        {/* Remembered device */}
        {showDeviceOffer && linkState !== "redeeming" && (
          <Card
            className={cn(theme.backgroundImage && "backdrop-blur-sm")}
            style={theme.backgroundImage ? {
              backgroundColor: `hsl(var(--background) / ${(theme.cardOpacity ?? 90) / 100})`
            } : undefined}
          >
            <CardHeader>
              <CardTitle className="text-lg">Apply as {deviceInfo!.label}? / ¿Aplicar como {deviceInfo!.label}?</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button type="button" size="lg" className="w-full h-12 text-base" disabled={deviceBusy} onClick={() => { void handleDeviceApply(); }}>
                {deviceBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : "Apply / Aplicar"}
              </Button>
              <button type="button" className="block w-full text-center text-sm text-muted-foreground underline underline-offset-2" disabled={deviceBusy} onClick={handleDeviceNotMe}>
                Not me / No soy yo
              </button>
            </CardContent>
          </Card>
        )}

        {expressPath === null && linkState === "redeeming" && (
          <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" /> Opening your link… / Abriendo tu enlace…
          </div>
        )}

        {/* Phone-first step */}
        {expressPath === null && !showDeviceOffer && linkState !== "redeeming" && (
          <Card
            className={cn(theme.backgroundImage && "backdrop-blur-sm")}
            style={theme.backgroundImage ? {
              backgroundColor: `hsl(var(--background) / ${(theme.cardOpacity ?? 90) / 100})`
            } : undefined}
          >
            <CardHeader>
              <CardTitle className="text-lg">Enter your mobile number / Ingresa tu número de celular</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {linkState === "invalid" && (
                <p className="text-sm text-muted-foreground">That link expired or was already used — enter your number below. / Ese enlace venció o ya se usó — ingresa tu número abajo.</p>
              )}
              <form onSubmit={(e) => { e.preventDefault(); void handlePhoneContinue(); }} className="space-y-3">
                <FormattedPhoneInput label="Mobile / Celular" value={stepPhone} onChange={setStepPhone} showIcon />
                <Button type="submit" size="lg" className="w-full h-12 text-base" disabled={expressChecking || stepPhone.replace(/\D/g, "").length < 10}>
                  {expressChecking ? <Loader2 className="h-5 w-5 animate-spin" /> : "Continue / Continuar"}
                </Button>
              </form>
              <button type="button" className="block w-full text-center text-sm text-muted-foreground underline underline-offset-2" onClick={() => setExpressPath("new")}>
                Start a new application / Empezar nueva solicitud
              </button>
              {/* Social prefill (hidden entirely unless a provider is enabled) */}
              <SocialPrefillButtons onProfile={handleSocialProfile} />
            </CardContent>
          </Card>
        )}


        {/* Application Form */}
        {expressPath !== null && (
        <Card 
          className={cn(theme.backgroundImage && "backdrop-blur-sm")}
          style={theme.backgroundImage ? { 
            backgroundColor: `hsl(var(--background) / ${(theme.cardOpacity ?? 90) / 100})` 
          } : undefined}
        >
          <CardHeader>
            <CardTitle>{isExpressMode ? "Confirm and Submit" : "Apply for this Position"}</CardTitle>
            <CardDescription>
              {isExpressMode
                ? "Welcome back — we already have your file. Just confirm your details and submit."
                : "Fill out the form below to submit your application"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit(onSubmit, (errors) => {
                  const firstKey = Object.keys(errors)[0];
                  const message = String((errors as any)?.[firstKey]?.message || "Please check this field");
                  logEvent("submit_blocked", {
                    stage: "core_field_invalid",
                    fieldId: firstKey,
                    message,
                  });
                  // Say what is wrong and take the applicant to it; the field itself is far above the Submit button.
                  toast.error(message, { description: CORE_FIELD_LABELS[firstKey] });
                  focusField(`core-${firstKey}`);
                })}
                className="space-y-6"
              >
                {/* Returning Applicant Welcome Banner */}
                {isReturningApplicant && foundApplicant && (
                  <Alert className="border-green-200 bg-green-50 dark:bg-green-950/30 dark:border-green-800">
                    <UserCheck className="h-4 w-4 text-green-600" />
                    <AlertTitle className="text-green-900 dark:text-green-100">
                      Welcome back, {foundApplicant.first_name}!
                    </AlertTitle>
                    <AlertDescription className="text-green-700 dark:text-green-300">
                      {customFieldsLocked 
                        ? "We've pre-filled all your information from your previous application. Just sign and submit!"
                        : "We've pre-filled your personal information from your previous application."
                      }
                      <Button 
                        type="button"
                        variant="link" 
                        className="p-0 h-auto text-green-700 dark:text-green-400 ml-2 underline"
                        onClick={handleClearAutoFill}
                      >
                        Use different information
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {/* Lookup Loading Indicator */}
                {isLookingUp && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Checking for existing application...</span>
                  </div>
                )}

                {/* Location requirement notice */}
                {formSettings.requireLocation && !hasLocation && (
                  <Alert variant="default" className="border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-800">
                    <Navigation className="h-4 w-4 text-blue-600" />
                    <AlertTitle className="text-blue-900 dark:text-blue-100">Location Required</AlertTitle>
                    <AlertDescription className="text-blue-700 dark:text-blue-300">
                      {isRequestingLocation 
                        ? "Requesting your location..."
                        : geoData.error 
                          ? `${geoData.error}. Please enable location access to submit this form.`
                          : "Please allow location access when prompted to submit this form."
                      }
                      {geoData.error && (
                        <Button 
                          type="button"
                          variant="link" 
                          className="p-0 h-auto text-blue-600 dark:text-blue-400 ml-2"
                          onClick={requestLocation}
                        >
                          Try again
                        </Button>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
                
                <IntakeConsentBlock
                  lang={intakeLang(currentLanguage)}
                  value={{ sms: smsConsent, photo: photoConsent }}
                  onChange={(v) => {
                    setSmsConsent(v.sms); if (v.sms) setSmsConsentError(null);
                    setPhotoConsent(v.photo); if (v.photo) setPhotoConsentError(null);
                  }}
                  errors={{ sms: smsConsentError, photo: photoConsentError }}
                  privacyUrl={formSettings.privacyPolicyUrl}
                  termsUrl={formSettings.termsOfServiceUrl}
                />
                {!isExpressMode && (
                  <GenderRadio
                    lang={intakeLang(currentLanguage)}
                    value={gender}
                    onChange={(g) => { setGender(g); setGenderError(null); }}
                    error={genderError}
                  />
                )}
                {/* Profile Picture - Core Field (skipped in express mode); locked until photo consent */}
                {!isExpressMode && coreFields.profilePicture && (
                  <ProfilePhotoCapture
                    lang={intakeLang(currentLanguage)}
                    value={form.watch("photo_url") || null}
                    onChange={(url) => { form.setValue("photo_url", url || ""); setPhotoError(null); }}
                    consented={photoConsent}
                    required={formSettings.requireProfilePhoto !== false}
                    error={photoError}
                    onUploadingChange={(b) => handleFileUploadStateChange("core_photo", b)}
                    onError={(m) => handleUploadError(m as any)}
                    disabled={coreFieldsLocked && !!foundApplicant?.photo_url}
                  />
                )}

                {/* Core Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {coreFields.firstName && (
                    <FormField
                      control={form.control}
                      name="first_name"
                      render={({ field }) => (
                        <FormItem data-field-id="core-first_name" className="scroll-mt-24">
                          <FormLabel>{getCoreLabel('firstName')} *</FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="John" 
                              autoComplete="given-name"
                              {...field} 
                              readOnly={lockedCore.first_name}
                              className={cn(lockedCore.first_name && "bg-muted cursor-not-allowed opacity-70")}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                  {coreFields.lastName && (
                    <FormField
                      control={form.control}
                      name="last_name"
                      render={({ field }) => (
                        <FormItem data-field-id="core-last_name" className="scroll-mt-24">
                          <FormLabel>{getCoreLabel('lastName')} *</FormLabel>
                          <FormControl>
                            <Input 
                              placeholder="Doe" 
                              autoComplete="family-name"
                              {...field} 
                              readOnly={lockedCore.last_name}
                              className={cn(lockedCore.last_name && "bg-muted cursor-not-allowed opacity-70")}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {coreFields.email && (
                    <FormField
                      control={form.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem data-field-id="core-email" className="scroll-mt-24">
                          <FormLabel>{getCoreLabel('email')} *</FormLabel>
                          <FormControl>
                            <div className="relative flex items-center">
                              <div className={cn(
                                "absolute left-0 flex items-center justify-center w-10 h-full bg-muted border border-r-0 rounded-l-md",
                                coreFieldsLocked && "opacity-70"
                              )}>
                                {isLookingUp ? (
                                  <Loader2 className="h-4 w-4 text-muted-foreground animate-spin" />
                                ) : (
                                  <Mail className="h-4 w-4 text-muted-foreground" />
                                )}
                              </div>
                              <Input 
                                type="email" 
                                placeholder="john@example.com" 
                                className={cn(
                                  "pl-12 rounded-l-none",
                                  coreFieldsLocked && !phoneProofMode && "bg-muted cursor-not-allowed opacity-70"
                                )}
                                {...field}
                                readOnly={coreFieldsLocked && !phoneProofMode}
                                onBlur={() => field.onBlur()}
                              />
                            </div>
                          </FormControl>
                          {(!coreFieldsLocked || phoneProofMode) && (() => {
                            const fix = suggestEmailFix(field.value || "");
                            return fix ? (
                              <button
                                type="button"
                                className="text-left text-sm text-primary underline underline-offset-2"
                                onClick={() => form.setValue("email", fix, { shouldValidate: true, shouldDirty: true })}
                              >
                                Did you mean {fix}? / ¿Quisiste decir {fix}?
                              </button>
                            ) : null;
                          })()}
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                  {coreFields.phone && (
                    <FormField
                      control={form.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem data-field-id="core-phone" className="scroll-mt-24">
                          <FormControl>
                            <FormattedPhoneInput
                              label="Phone *"
                              value={field.value}
                              onChange={field.onChange}
                              showIcon
                              disabled={lockedCore.phone}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>

                {coreFields.homeZip && (
                  <FormField
                    control={form.control}
                    name="home_zip"
                    render={({ field }) => (
                      <FormItem data-field-id="core-home_zip" className="scroll-mt-24">
                        <FormLabel>Home ZIP Code{formSettings.requireHomeZip ? " *" : ""}</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="12345" 
                            maxLength={10} 
                            inputMode="numeric"
                            autoComplete="postal-code"
                            className={cn(
                              "w-1/3 min-w-[120px]",
                              lockedCore.home_zip && "bg-muted cursor-not-allowed opacity-70"
                            )}
                            {...field}
                            readOnly={lockedCore.home_zip}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {/* Position select — only when the posting has more than one position (a single one is chosen automatically) */}
                {postingPositionList.length > 1 && (
                  <div className="space-y-2 pt-4 border-t scroll-mt-24" data-field-id="position">
                    <FormLabel>Position applying for *</FormLabel>
                    <Select
                      value={selectedPosition?.id ?? ""}
                      onValueChange={(id) => {
                        setPositionId(id);
                        setPositionApplyingFor(postingPositionList.find((p) => p.id === id)?.position_label ?? "");
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select a position" />
                      </SelectTrigger>
                      <SelectContent>
                        {postingPositionList.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.position_label}
                            {p.advertised_pay_rate != null ? ` — $${Number(p.advertised_pay_rate).toFixed(2)}/hr` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Custom Fields from Form Template — in express mode only required fields render */}
                {(() => {
                  const visibleFields = isExpressMode ? customFields.filter(f => f.required) : customFields;
                  if (visibleFields.length === 0) return null;
                  const visibleLayout = isExpressMode
                    ? visibleFields.map(f => ({ id: `row_${f.id}`, fieldIds: [f.id] }))
                    : customLayout;
                  return (
                    <div className="space-y-4 pt-4 border-t">
                      <h3 className="font-medium text-sm text-muted-foreground">
                        {isExpressMode ? "Required Questions" : "Additional Questions"}
                      </h3>
                      <div className="space-y-4">
                        {renderFieldsWithLayout(visibleFields, visibleLayout, renderCustomField, customFieldErrors)}
                      </div>
                    </div>
                  );
                })()}

<CertificationsFormSection entries={certEntries} onChange={setCertEntries} />

                {submitFailureMessage && (
                  <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                    {submitFailureMessage}
                    {submitFailureMessage === CONNECTION_SAVED_MESSAGE && (
                      <Button type="submit" variant="outline" className="mt-2" disabled={submitApplication.isPending || isAnyFileUploading}>Retry / Reintentar</Button>
                    )}
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={submitApplication.isPending || isAnyFileUploading}
                  style={{
                    backgroundColor: theme.buttonColor || undefined,
                    color: theme.buttonTextColor || undefined,
                  }}
                >
                  {isAnyFileUploading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Uploading files...
                    </>
                  ) : submitApplication.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    theme.buttonText || "Submit Application"
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>
        )}
      </div>
    </div>
    </>
  );
}
