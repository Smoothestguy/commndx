import { browserId } from "@/lib/browserId";
import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense, type ComponentProps, type ComponentType } from "react";
import { renderMergeTags } from "@/lib/mergeTags";
import { useParams, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { CheckCircle2, Loader2, Mail, Navigation, Facebook, History, UserPlus } from "lucide-react";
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
import { useJobPostingByToken, useSubmitApplication } from "@/integrations/supabase/hooks/usePublicApply";
import { uploadPrivateFile } from '@/utils/privateUpload';
import { supabase } from "@/integrations/supabase/client";
import { toast as baseToast } from "sonner";
import { FormField as FormFieldType, FormTheme, FormRow, CoreFieldsConfig, DEFAULT_CORE_FIELDS, FormSettings } from "@/integrations/supabase/hooks/useApplicationFormTemplates";
import { AddressField, AddressValue } from "@/components/form-builder/AddressField";
import { FormattedPhoneInput } from "@/components/form-builder/FormattedPhoneInput";
import { useGeolocation } from "@/hooks/useGeolocation";
import { cn } from "@/lib/utils";
import { useApplicantLookup, FoundApplicantData, LookupResult } from "@/hooks/useApplicantLookup";
import { suggestEmailFix } from "@/lib/emailTypo";
import { cleanName, normalizeEmail, normalizePhone, normalizeZip } from "@/lib/applyNormalize";
import { captureAttribution } from "@/lib/applySource";
import { SEO } from "@/components/SEO";
import { ApplyBackground, ApplyBandSpacer } from "@/components/apply/ApplyBackground";
import { ApplyConsents } from "@/components/apply/ApplyConsents";
import { ApplyHistory } from "@/components/apply/ApplyHistory";
import { PROFILE_TEXT, cleanProfilePatch, missingRequired, type Gap, type GapKey, type ProfilePatch } from "@/lib/profileGaps";
import { ApplyLanguageToggle } from "@/components/apply/ApplyLanguageToggle";
import { BIOMETRIC_CONSENT_VERSION } from "@/lib/applyFlow";

/** Later-step pieces load on demand so the first screen (job card + entry choice) paints sooner. */
function onDemand<T extends ComponentType<any>>(load: () => Promise<T>) {
  const Lazy = lazy(() => load().then((c) => ({ default: c })));
  return (props: ComponentProps<T>) => <Suspense fallback={null}><Lazy {...(props as any)} /></Suspense>;
}
const SignaturePad = onDemand(() => import("@/components/form-builder/SignaturePad").then((m) => m.SignaturePad));
const FormFileUpload = onDemand(() => import("@/components/form-builder/FormFileUpload").then((m) => m.FormFileUpload));
const ContactCodeDialog = onDemand(() => import("@/components/verification/ContactCodeDialog").then((m) => m.ContactCodeDialog));
const FinishProfileCard = onDemand(() => import("@/components/profile/FinishProfileCard").then((m) => m.FinishProfileCard));
const ApplyHelp = onDemand(() => import("@/components/assistant/ApplyHelp").then((m) => m.ApplyHelp));
const BiometricPhotoStep = onDemand(() => import("@/components/apply/BiometricPhotoStep").then((m) => m.BiometricPhotoStep));
import { ChipGroup } from "@/components/apply/ChipGroup";
import { usePublicLang, adoptPublicLang } from "@/lib/publicLang";
import { LinkGate } from "@/components/link/LinkGate";
import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { jobTextsForSpanish, usePublicTranslations } from "@/lib/applyTranslate";
import { readDevices, type LinkKind, type LinkLock } from "@/lib/linkGate";
import { FIELD_EN, FIELD_ES, FLOW_TEXT, STANDARD_IDS, isStartDate, optionLabel, standardQuestion, type FlowText, type HistoryRow } from "@/lib/applyFlow";
import { ApplyBrandHeader, ApplyJobOverview, ApplyTrustFooter } from "@/components/apply/ApplyJobOverview";
import { APPLY_SHARE_IMAGE, cleanJobText, shareDescription, type ApplyLang } from "@/lib/applyPage";
import { SocialPrefillButtons, SocialProfile } from "@/components/staffing/SocialPrefillButtons";
import { CertificationsFormSection, saveCertifications, type CertEntry } from "@/components/staffing/CertificationsFormSection";
import { clearStoredDevice, readStoredDevice, writeStoredDevice, type StoredDevice } from "@/lib/applyDevice";
import { InviteUsedError, VerificationRequiredError } from "@/integrations/supabase/hooks/usePublicApply";
import { isSubmitNetworkError, readApplicationDraft } from '@/lib/applicationSubmit';


// Messages appear at the top of the screen here: on phones the main action sits in a bar at the bottom,
// and a message on top of it would block the next tap.
const TOP = { position: "top-center" as const };
const toast = {
  error: (m: string) => baseToast.error(m, TOP),
  info: (m: string) => baseToast.info(m, TOP),
  success: (m: string) => baseToast.success(m, TOP),
};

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

// Text-consent wording version: from 2026-12 the one-tap box covers Terms + text messages only (the face
// photo has its own consent card and version).
const SMS_CONSENT_VERSION = "sms-v4-2026-12-terms-sms";

// Core fields. Values are cleaned up first (formatting, +1, ZIP+4, stray spaces, common email typos) and only
// rejected when still unusable. Email is optional; messages follow the selected language.
const makeSchema = (t: FlowText, requireZip: boolean) => z.object({
  first_name: z.string().transform(cleanName).pipe(z.string().min(1, t.errFirst)),
  last_name: z.string().transform(cleanName).pipe(z.string().min(1, t.errLast)),
  email: z.string().optional().transform((v) => normalizeEmail(v ?? "")).pipe(z.union([z.literal(""), z.string().email(t.errEmail)])),
  phone: z.string().transform(normalizePhone).pipe(z.string().regex(/^\d{10}$/, t.errPhone)),
  // Optional ZIP never blocks: anything without five digits is simply left empty.
  home_zip: requireZip
    ? z.string().optional().transform((v) => normalizeZip(v)).pipe(z.string().min(1, t.errZip))
    : z.string().optional().transform((v) => normalizeZip(v)),
  photo_url: z.string().optional(),
});
type ApplyValues = { first_name: string; last_name: string; email: string; phone: string; home_zip?: string; photo_url?: string };

const FRG_FACEBOOK_URL = "https://www.facebook.com/profile.php?id=100090326967604";
const REDIRECT_SECONDS = 4;

/**
 * Rendered only on the post-submit success screen. Counts down, then sends the
 * applicant to FRG's Facebook page. The explicit button beside it stays usable
 * for anyone whose browser blocks the automatic navigation.
 */
function FacebookFollowRedirect({ label }: { label: (seconds: number) => string }) {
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
    <p className="text-xs text-muted-foreground">{label(secondsLeft)}</p>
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
  // Personal invite link (fairfieldrg.com/i/<code> lands here as ?ic=<code>): minted for one person and the one
  // phone it was texted to. A link can be forwarded, so by itself it shows only the job and "Continue as
  // •••-1234"; the person's details load after the code sent to that phone is entered on this device.
  const inviteCode = (() => { const c = searchParams.get("ic"); return c && /^[A-Za-z0-9]{8}$/.test(c) ? c : null; })();
  const [inviteState, setInviteState] = useState<null | "locked" | "valid" | "used" | "expired" | "invalid" | "limited" | "closed">(null);
  const [inviteApplication, setInviteApplication] = useState<HistoryRow | null>(null);
  // Someone else's personal invite that was shared with this visitor (?si=): a blank form, counted as a referral.
  const sharedInvite = (() => { const c = searchParams.get("si"); return c && /^[A-Za-z0-9]{8}$/.test(c) ? c : null; })();
  // The code step in front of anything personal a link could load.
  const [gate, setGate] = useState<null | { kind: LinkKind; token: string; lock: LinkLock }>(null);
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
  const [savedDraft] = useState(() => { if (inviteCode) return null; const d = readApplicationDraft(draftKey); return d?.expressPath ? d : null; });
  // ?src= / ?ref= are read once and kept for the whole form session (personal invite links set their own source).
  const [attribution] = useState(() => (token ? captureAttribution(token, searchParams) : {}));

  const [smsConsent, setSmsConsent] = useState(false);
  const [smsConsentError, setSmsConsentError] = useState<string | null>(null);
  // Biometric (face photo) consent: separate from the one-tap box and stored with its own timestamp.
  const [bioConsent, setBioConsent] = useState(false);
  const [gender, setGender] = useState<"male" | "female" | null>(null);
  const [sexError, setSexError] = useState<string | null>(null);
  // Language for every string on the page: the person's own choice, else the link, else the phone's language.
  const { lang, setLang: changeLang } = usePublicLang();
  const t = FLOW_TEXT[lang];
  // New applicants: three short steps. Returning: phone → code → one confirm screen.
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [returningStep, setReturningStep] = useState(false);
  const [notFoundNotice, setNotFoundNotice] = useState(false);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  // Returning applicants: what their profile is still missing (from the server) and what they filled in here.
  const [profileGaps, setProfileGaps] = useState<Gap[]>([]);
  const [profilePatch, setProfilePatch] = useState<ProfilePatch>({});
  const [profileInvalid, setProfileInvalid] = useState<GapKey[]>([]);
  const formCardRef = useRef<HTMLDivElement>(null);
  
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
  const [linkState, setLinkState] = useState<"idle" | "redeeming" | "invalid">(linkToken || inviteCode ? "redeeming" : "idle");
  const [positionApplyingFor, setPositionApplyingFor] = useState<string>("");
  const [positionId, setPositionId] = useState<string>("");
  const isExpressMode = expressPath === "returning";

  const { data: posting, isLoading, error } = useJobPostingByToken(token || "");
  const submitApplication = useSubmitApplication();
  
  // Geolocation — only prompt on mount when the template actually requires it.
  // Otherwise we ask silently at submit time with a short timeout (non-blocking).
  const { geoData, isRequesting: isRequestingLocation, requestLocation, hasLocation } =
    useGeolocation(!!formSettings.requireLocation);


  // Standard questions and the company's own forms have built-in Spanish; only other staff-written
  // questions (and a custom thank-you message) need the translation service.
  const untranslatedFields = customFields.filter((f) => !STANDARD_IDS.has(f.id) && !FIELD_ES[f.id]);
  // Their Spanish, like the job's own text, is translated once on the server and stored (applyTranslate.ts).
  const jobFallback = useMemo(() => {
    const to = posting?.project_task_orders as any;
    return to?.job_description ? cleanJobText(renderMergeTags(to.job_description, { project: to.projects ?? null, taskOrder: to, positions: ((posting as any)?.positions ?? []) as any })) : null;
  }, [posting]);
  const staffTexts = useMemo(() => [
    ...(posting?.project_task_orders ? jobTextsForSpanish(posting.project_task_orders as any, (((posting as any).positions ?? []) as any[]), jobFallback) : []),
    ...untranslatedFields.flatMap((f) => [f.label, f.placeholder, f.helpText, ...(f.options ?? [])]).filter((x): x is string => !!x),
    ...(successMessage ? [successMessage] : []),
  ], [posting, jobFallback, untranslatedFields, successMessage]);
  const { tx } = usePublicTranslations(token, lang, staffTexts);
  const fieldText = (field: FormFieldType) => {
    const own = { label: field.label, placeholder: field.placeholder, helpText: field.helpText, options: field.options };
    if (lang === "es") {
      const es = FIELD_ES[field.id];
      if (es) return { label: es.label, placeholder: es.placeholder, helpText: es.helpText, options: field.options?.map((o) => es.options?.[o] ?? o) };
      return { label: tx(field.label), placeholder: field.placeholder ? tx(field.placeholder) : field.placeholder, helpText: field.helpText ? tx(field.helpText) : field.helpText, options: field.options?.map((o) => tx(o)) };
    }
    return FIELD_EN[field.id] ? { ...own, label: FIELD_EN[field.id].label } : own;
  };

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

  const activeSchema = useMemo(() => makeSchema(t, !!formSettings.requireHomeZip), [t, formSettings.requireHomeZip]);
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

  const [inviteApplied, setInviteApplied] = useState(false);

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
    setHistory(null);
    setProfileGaps([]); setProfilePatch({}); setProfileInvalid([]);
    setExpressPath("new");
    setStep(1);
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
      toast.error(t.errPhone);
      return;
    }
    form.setValue("phone", digits);
    logEvent("phone_step_submitted");
    setExpressChecking(true);
    try {
      const { data, error } = await supabase.rpc("check_returning_contact", { _contact: digits, _device: browserId() });
      if (error) throw error;
      if (data === true) {
        logEvent("phone_returning_found");
        setPhoneCodeOpen(true);
      } else {
        // Not on file: say so and continue as new with the number already filled in.
        setNotFoundNotice(true);
        setExpressPath("new");
      }
    } catch (err: any) {
      logEvent("express_check_error", { message: err?.message || String(err) });
      setExpressPath("new");
    } finally {
      setExpressChecking(false);
    }
  }, [stepPhone, form, logEvent, t]);

  // Shared by code verification, remembered device and texted links: all end with a fresh phone proof.
  const applyPhoneProof = useCallback(async (proof_id: string) => {
    verificationRef.current = { proof_id };
    const digits = form.getValues("phone");
    const result = await lookupApplicant(undefined, digits, proof_id, token);
    if (result?.applicant) {
      // Verified: the language on their profile becomes the default unless they already chose one here.
      adoptPublicLang(result.language);
      handleAutoFill(result);
      setProfileGaps((result.gaps ?? []) as Gap[]); setProfilePatch({}); setProfileInvalid([]);
      form.setValue("phone", digits);
      setPhoneProofMode(true);
      setExpressPath("returning");
      // "Your applications": only ever requested with the verified code proof; the server refuses anything else.
      supabase.rpc("applicant_application_history" as any, { p_proof: proof_id, p_phone: digits }).then(({ data, error }) => {
        setHistory(error || !Array.isArray(data) ? [] : (data as HistoryRow[]));
      });
    } else {
      setNotFoundNotice(true);
      setExpressPath("new");
    }
  }, [form, lookupApplicant, handleAutoFill, token]);

  const handlePhoneVerified = useCallback(async (proof_id: string) => {
    logEvent("phone_code_verified");
    await applyPhoneProof(proof_id);
  }, [applyPhoneProof, logEvent]);

  const showDeviceOffer = !!deviceInfo && !inviteToken && !linkToken && !inviteCode && !savedDraft && expressPath === null;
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

  // ?t= texted link: after the code step it is redeemed once; known numbers go to Express, others to the full form.
  const linkStarted = useRef(false);
  const redeemLink = useCallback(async () => {
    if (!linkToken || !token) return;
    try {
      const { data, error } = await supabase.functions.invoke("redeem-apply-link", { body: { token: linkToken, posting_token: token, devices: readDevices() } });
      if (!error && data?.locked) {
        logEvent("sms_link_locked");
        setGate({ kind: "apply_link", token: linkToken, lock: { locked: true, channel: data.channel ?? null, hint: data.hint ?? null } });
        setLinkState("idle");
        return;
      }
      if (error || !data?.valid || !data?.proof_id || !data?.phone) {
        logEvent("sms_link_invalid", { message: error?.message });
        setLinkState("invalid");
        return;
      }
      logEvent("sms_link_redeemed");
      form.setValue("phone", data.phone);
      setStepPhone(data.phone);
      const { data: known, error: kErr } = await supabase.rpc("check_returning_contact", { _contact: data.phone, _device: browserId() });
      if (!kErr && known === true) await applyPhoneProof(data.proof_id);
      else setExpressPath("new");
      setLinkState("idle");
    } catch (err: any) {
      logEvent("sms_link_invalid", { message: err?.message || String(err) });
      setLinkState("invalid");
    }
  }, [linkToken, token, form, applyPhoneProof, logEvent]);
  useEffect(() => {
    if (!linkToken || !token || !posting?.id || linkStarted.current) return;
    if (savedDraft) { setLinkState("idle"); return; }
    linkStarted.current = true;
    void redeemLink();
  }, [linkToken, token, posting?.id, savedDraft, redeemLink]);

  // Personal invite link. One call tells what it is still good for. Without the code step on this device the
  // answer is only "locked" plus the masked last 4; after it, a fresh phone proof, and the page continues
  // exactly like the texted-code flow (same profile, same history, same "Finish your profile").
  const inviteStarted = useRef(false);
  const openInvite = useCallback(async () => {
    if (!inviteCode || !token) return;
    try {
      const { data, error } = await supabase.functions.invoke("invite-link", { body: { action: "open", code: inviteCode, devices: readDevices() } });
      const state = error ? "invalid" : String(data?.state ?? "invalid");
      // The language the text was written in (not the person's profile) is the default for this link.
      adoptPublicLang(data?.language);
      const here = data?.posting_token === token;
      if (state === "locked" && here) {
        logEvent("invite_link_locked");
        setGate({ kind: "invite", token: inviteCode, lock: { locked: true, channel: data.channel ?? null, hint: data.hint ?? null } });
        setInviteState("locked");
      } else if (state === "valid" && here && data?.proof_id && data?.phone) {
        // A link for another posting never prefills this one.
        logEvent("invite_link_opened");
        form.setValue("phone", data.phone);
        setStepPhone(data.phone);
        if (data.position_id) setPositionId(data.position_id);
        setInviteState("valid");
        await applyPhoneProof(data.proof_id);
      } else if (state === "used" && here) {
        logEvent("invite_link_used");
        setInviteApplication((data?.application as HistoryRow | null) ?? null);
        setInviteState("used");
      } else {
        logEvent("invite_link_invalid", { message: state });
        setInviteState(state === "expired" || state === "limited" || state === "closed" ? state : "invalid");
      }
    } catch (err: any) {
      logEvent("invite_link_invalid", { message: err?.message || String(err) });
      setInviteState("invalid");
    } finally {
      setLinkState("idle");
    }
  }, [inviteCode, token, form, applyPhoneProof, logEvent]);
  useEffect(() => {
    if (!inviteCode || !token || !posting?.id || inviteStarted.current) return;
    inviteStarted.current = true;
    void openInvite();
  }, [inviteCode, token, posting?.id, openInvite]);

  // Older workforce invite link (?inv=): same rule. Nothing is prefilled until the code step; then it continues
  // like any returning applicant.
  const quickStarted = useRef(false);
  const openQuickInvite = useCallback(async () => {
    if (!inviteToken) return;
    try {
      const { data, error } = await supabase.functions.invoke("link-verify", { body: { action: "unlock", kind: "quick", token: inviteToken, devices: readDevices() } });
      if (!error && data?.state === "locked") {
        setGate({ kind: "quick", token: inviteToken, lock: { locked: true, channel: data.channel ?? null, hint: data.hint ?? null } });
        supabase.rpc("mark_workforce_invite_opened", { _token: inviteToken }).then(() => {}, () => {});
      } else if (!error && data?.state === "valid" && data?.proof_id && data?.phone) {
        form.setValue("phone", data.phone);
        setStepPhone(data.phone);
        setInviteApplied(true);
        await applyPhoneProof(data.proof_id);
      }
    } catch { /* the normal new / returning choice stays available */ }
  }, [inviteToken, form, applyPhoneProof]);
  useEffect(() => {
    if (!inviteToken || !posting?.id || quickStarted.current) return;
    quickStarted.current = true;
    void openQuickInvite();
  }, [inviteToken, posting?.id, openQuickInvite]);

  // The code was accepted on this device: load what the link was locked for.
  const handleGateVerified = useCallback(() => {
    const g = gate;
    setGate(null);
    if (!g) return;
    logEvent("link_code_verified", { message: g.kind });
    setLinkState("redeeming");
    if (g.kind === "invite") void openInvite();
    else if (g.kind === "apply_link") void redeemLink();
    else void openQuickInvite().finally(() => setLinkState("idle"));
  }, [gate, openInvite, redeemLink, openQuickInvite, logEvent]);

  // "Not you?": drop the link and everything it filled in, and start at the normal new / returning choice.
  const handleNotMe = useCallback(() => {
    logEvent("invite_link_not_me");
    try { sessionStorage.removeItem(draftKey); } catch { /* unavailable storage */ }
    // An invite passed along to someone else counts as a referral; the new person sees a blank form.
    window.location.replace(inviteCode ? `/apply/${token}?si=${inviteCode}` : `/apply/${token}`);
  }, [draftKey, token, inviteCode, logEvent]);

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
            const { data } = await supabase.rpc("check_returning_contact", { _contact: profile.email, _device: browserId() });
            setExpressPath(data === true ? "returning" : "new");
          } catch {
            setExpressPath((p) => p ?? "new");
          }
        } else {
          setExpressPath((p) => p ?? "new");
        }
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
        fail(field, t.errRequired(fieldText(field).label));
        continue;
      }

      if (field.type === "file") {
        const isEmptyObject = typeof value === "object" && Object.keys(value).length === 0;
        const isValidUrl = typeof value === "string" && value.startsWith("http");
        if (isEmptyObject || !isValidUrl) {
          fail(field, t.errUpload(fieldText(field).label));
          continue;
        }
      }

      if (field.type === "address" && typeof value === "object") {
        const addr = value as AddressValue;
        if (!addr.street || !addr.city || !addr.state || !addr.zip) {
          fail(field, t.errAddress(fieldText(field).label));
          continue;
        }
      }

      if (field.type === "multiselect" && Array.isArray(value) && value.length === 0) {
        fail(field, t.errRequired(fieldText(field).label));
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
    setStep(savedDraft.step === 2 || savedDraft.step === 3 ? savedDraft.step : 1);
    setPositionApplyingFor(savedDraft.positionApplyingFor || '');
    setSmsConsent(!!savedDraft.smsConsent);
    setBioConsent(!!savedDraft.bioConsent);
    setGender(savedDraft.gender || null);
    setCertEntries(savedDraft.certEntries || []);
  }, [savedDraft, form]);

  useEffect(() => {
    const save = () => {
      if (submitted || expressPath === null) return;
      try { sessionStorage.setItem(draftKey, JSON.stringify({ savedAt: Date.now(), values: form.getValues(), customAnswers, expressPath, step, positionApplyingFor, smsConsent, bioConsent, gender, certEntries })); }
      catch { /* Storage can be unavailable; in-memory form remains intact. */ }
    };
    save();
    const subscription = form.watch(save);
    return () => subscription.unsubscribe();
  }, [draftKey, form, customAnswers, expressPath, step, positionApplyingFor, smsConsent, bioConsent, gender, certEntries, submitted]);

  // One submit at a time: a second tap while intake/certs are still saving used to
  // re-submit and rotate the intake receipt, so the first tap's consents were rejected.
  const submitLockRef = useRef(false);
  const onSubmit = async (data: ApplyValues) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    try { await onSubmitInner(data); } finally { submitLockRef.current = false; }
  };

  const onSubmitInner = async (data: ApplyValues) => {
    if (!posting) return;

    // Clear previous errors
    setPhotoError(null);
    setSmsConsentError(null);
    setSubmitFailureMessage(null);
    setCustomFieldErrors({});

    // Returning applicants: required profile items (photo for this job, biometric consent, Terms) come from
    // the "Finish your profile" card. ZIP and email are regular fields on this screen.
    if (isExpressMode) {
      const missing = missingRequired(profileGaps, profilePatch, ["zip", "email"]);
      setProfileInvalid(missing);
      if (missing.length) {
        logEvent("submit_blocked", { stage: "profile_required", fieldId: missing[0] });
        toast.error(PROFILE_TEXT[lang].errRequired);
        focusField("finish-profile");
        return;
      }
    }

    // Position select required when the posting has positions
    if (postingPositionList.length > 0 && !selectedPosition) {
      logEvent("submit_blocked", { stage: "position_required" });
      toast.error(t.errPosition);
      if (!isExpressMode) setStep(2);
      setTimeout(() => focusField("position"), 0);
      return;
    }

    // Identity photo (skipped for returning applicants). It is only ever kept with the biometric consent.
    const photoUrl = !isExpressMode && bioConsent ? data.photo_url || "" : "";
    const smsOk = isExpressMode ? smsConsent || !!profilePatch.sms_consent : smsConsent;
    const requiresPhoto = !isExpressMode && coreFields.profilePicture && (formSettings.requireProfilePhoto !== false);
    if (requiresPhoto && !photoUrl) {
      const message = bioConsent ? t.errPhotoRequired : t.bioRequired;
      setPhotoError(message);
      logEvent("submit_blocked", { stage: "photo_required" });
      toast.error(message);
      focusField("biometric");
      return;
    }

    // Sex is required for new applicants (returning people are asked on the profile card when it is missing).
    if (!isExpressMode && !gender) {
      setSexError(t.errSex);
      logEvent("submit_blocked", { stage: "sex_required", fieldId: "sex" });
      toast.error(t.errSex);
      focusField("apply-sex");
      return;
    }

    // One tap: Terms + text messages (new applicants). Returning applicants use the profile card instead,
    // where Terms is required and text messages are optional.
    if (!isExpressMode && !smsConsent) {
      setSmsConsentError(t.errConsent);
      logEvent("submit_blocked", { stage: "intake_consents_required", fieldId: "consents" });
      toast.error(t.errConsent);
      focusField("intake-consents");
      return;
    }

    // Validate required location
    if (formSettings.requireLocation && !hasLocation) {
      logEvent("submit_blocked", {
        stage: "location_required",
        message: geoData.error || "No location captured",
      });
      toast.error(t.errLocation);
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

      // Saved with the application: Terms acceptance, the availability chips (they also refresh the person's
      // availability status) and, for returning applicants, whatever they completed on the profile card.
      const answerText = (id: string) => (typeof customAnswers[id] === "string" && customAnswers[id] ? (customAnswers[id] as string) : undefined);
      const profileUpdate = cleanProfilePatch({
        available_start: answerText("available_start"), days_per_week: answerText("days_per_week"), shift_pref: answerText("shift_pref"), work_auth: answerText("work_auth"),
        ...(isExpressMode ? profilePatch : { terms: smsConsent }),
        language: lang,
      });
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
          photo_url: photoUrl || undefined,
        },
        answers: {
          ...customAnswers,
          // Exact position (id) plus its label for older screens and exports.
          ...(selectedPosition ? { position_id: selectedPosition.id, position_applying_for: selectedPosition.position_label } : {}),
        },
        attribution: inviteToken || inviteState === "valid" ? { ref: attribution.ref } : attribution,
        inviteCode: inviteState === "valid" && inviteCode ? inviteCode : undefined,
        sharedInviteCode: sharedInvite ?? undefined,
        geo: geoToSend,
        clientSubmittedAt: new Date().toISOString(),
        userAgent: navigator.userAgent,
        smsConsent: smsOk,
        smsConsentPhone: smsOk ? data.phone : undefined,
        smsConsentTextVersion: smsOk ? SMS_CONSENT_VERSION : undefined,
        verification: verificationRef.current,
        profileUpdate,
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
            photo_url: photoUrl || null,
            sms_consent: smsOk,
            sms_version: SMS_CONSENT_VERSION,
            // The face photo is stored only with its own consent, recorded separately from the one-tap box.
            biometric_consent: !!photoUrl && bioConsent,
            biometric_version: BIOMETRIC_CONSENT_VERSION,
            language: lang, },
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
      toast.success(t.successToast);
      setSubmitted(true);
      try { sessionStorage.removeItem(draftKey); } catch { /* unavailable storage */ }
    } catch (err: any) {
      if (err instanceof VerificationRequiredError) {
        verificationRef.current = undefined;
        logEvent("verification_required", { stage: err.channel });
        setCodeChannel(err.channel);
        return;
      }
      if (err instanceof InviteUsedError) {
        // The link was already used for an application (for example in another tab).
        logEvent("invite_link_used");
        setInviteApplication(null);
        setInviteState("used");
        return;
      }
      console.error("[Form] Application submission error:", err);

      let friendly: string = t.failGeneric;
      if (isSubmitNetworkError(err) || err?.code === "PGRST301") friendly = t.failConnection;
      else if (err?.message === "DUPLICATE_APPLICATION" || err?.code === "23505") friendly = t.failDuplicate;
      else if (err?.message?.includes("row-level security")) friendly = t.failBlocked;

      logEvent("submit_error", {
        stage: isExpressMode ? "express" : "full",
        errorCode: err?.code ? String(err.code) : undefined,
        message: err?.message || String(err),
      });
      setSubmitFailureMessage(friendly);
    }
  };


  // A field flagged by Continue is re-checked as the applicant fixes it, so its message clears right away.
  useEffect(() => {
    const sub = form.watch((_values, { name }) => { if (name && form.getFieldState(name).error) void form.trigger(name); });
    return () => sub.unsubscribe();
  }, [form]);

  const scrollToForm = () => setTimeout(() => formCardRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 0);
  const CORE_KEYS = ["first_name", "last_name", "phone", "email", "home_zip"] as const;
  /** A core field is wrong: say what, and take the applicant to it (step 1). */
  const reportCoreError = () => {
    const firstKey = CORE_KEYS.find((k) => form.getFieldState(k).error);
    if (!firstKey) return;
    const message = String(form.getFieldState(firstKey).error?.message || "");
    logEvent("submit_blocked", { stage: "core_field_invalid", fieldId: firstKey, message });
    toast.error(message);
    if (!isExpressMode) setStep(1);
    setTimeout(() => focusField(`core-${firstKey}`), 0);
  };
  const onInvalid = () => reportCoreError();
  const startNew = () => { setExpressPath("new"); setStep(1); scrollToForm(); };
  const goBack = () => { setStep((s) => (s === 3 ? 2 : 1)); scrollToForm(); };
  const goNext = async () => {
    if (step === 1) {
      if (!(await form.trigger([...CORE_KEYS]))) { reportCoreError(); return; }
      setStep(2); scrollToForm();
    } else if (step === 2) {
      if (postingPositionList.length > 0 && !selectedPosition) {
        logEvent("submit_blocked", { stage: "position_required" });
        toast.error(t.errPosition);
        focusField("position");
        return;
      }
      if (!validateCustomFields()) return;
      setStep(3); scrollToForm();
    }
  };

  const updateCustomAnswer = (fieldId: string, value: any) => {
    setCustomAnswers(prev => ({ ...prev, [fieldId]: value }));
  };

  const renderCustomField = (field: FormFieldType) => {
    const value = customAnswers[field.id];
    const translated = fieldText(field);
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
              aria-label={translated.label}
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
                aria-label={translated.label}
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
              aria-label={translated.label}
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
              aria-label={translated.label}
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
                <SelectValue placeholder={t.selectOne} />
              </SelectTrigger>
              <SelectContent>
                {(field.options ?? []).map((option, oi) => (
                  <SelectItem key={option} value={option}>
                    {translated.options?.[oi] ?? option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {translated.helpText && <p className="text-xs text-muted-foreground">{translated.helpText}</p>}
          </div>
        );

      case "multiselect":
        const selectedValues = Array.isArray(value) ? value : [];
        const multiselectOptions = field.options || [];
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
                  <Label className="font-normal text-sm">{translated.options?.[multiselectOptions.indexOf(option)] ?? option}</Label>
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
        const radioOptions = field.options || [];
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
                    {translated.options?.[radioOptions.indexOf(option)] ?? option}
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
              aria-label={translated.label}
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

  // Template background (when staff set one) replaces the company photo; otherwise the hero is used.
  // The apply flow is always dark over the photo (`dark` on the shell), whatever theme the browser remembers.
  const cardClass = "border-white/10 bg-background/95 shadow-xl";

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !posting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-destructive">{t.unavailableTitle}</CardTitle>
            <CardDescription>{t.unavailable}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const languageToggle = <ApplyLanguageToggle lang={lang} onChange={changeLang} />;

  if (submitted) {
    return (
      <div className="dark relative min-h-[100dvh] bg-[#0e1418] text-foreground [&_.text-destructive]:text-red-400" data-testid="apply-shell" style={{ fontFamily: theme.fontFamily || "inherit" }}>
        <ApplyBackground customUrl={theme.backgroundImage} />
        <main className="relative z-10 mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-4">
          <AutoSpanish />
          <ApplyBrandHeader lang={lang} languageSelector={languageToggle} />
          <ApplyBandSpacer />
          <Card className={cardClass}>
            <CardHeader className="text-center">
              <CheckCircle2 className="mx-auto mb-4 h-16 w-16 text-green-500" />
              <h1 className="text-2xl font-semibold leading-tight tracking-tight">{t.successTitle}</h1>
              <CardDescription>{successMessage ? tx(successMessage) : t.successDefault}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-center">
              <p className="text-sm font-medium">{t.follow}</p>
              <Button asChild size="lg" className="w-full bg-facebook text-facebook-foreground hover:bg-facebook/90">
                <a href={FRG_FACEBOOK_URL} rel="noopener noreferrer">
                  <Facebook className="h-5 w-5" />
                  {t.followBtn}
                </a>
              </Button>
              <FacebookFollowRedirect label={t.redirecting} />
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  const taskOrder = posting.project_task_orders;
  const positions = ((posting as any).positions ?? []) as any[];
  const entryOpen = expressPath === null && !showDeviceOffer && linkState !== "redeeming" && inviteState !== "used" && !gate;
  const inviteNotice = inviteState === "expired" ? t.inviteExpired : inviteState === "limited" ? t.inviteLimited : inviteState === "invalid" || inviteState === "closed" ? t.inviteInvalid : null;
  const showEntry = entryOpen && !returningStep;
  const showReturningPhone = entryOpen && returningStep;
  const showYou = isExpressMode || step === 1;
  const showJob = isExpressMode || step === 2;
  const showIdentity = isExpressMode || step === 3;
  const photoRequired = formSettings.requireProfilePhoto !== false;
  const busy = submitApplication.isPending || isAnyFileUploading;
  const primaryLabel = isAnyFileUploading ? t.uploadingFiles : submitApplication.isPending ? t.submitting
    : isExpressMode ? t.reapply : step < 3 ? t.cont : (lang === "en" && theme.buttonText) || t.submit;
  const visibleFields = isExpressMode ? customFields.filter((f) => f.required) : customFields;
  const standardFields = visibleFields.filter((f) => STANDARD_IDS.has(f.id));
  const otherFields = visibleFields.filter((f) => !STANDARD_IDS.has(f.id));
  const todayIso = new Date().toISOString().slice(0, 10);
  const stickyBar = showReturningPhone || expressPath !== null;

  const renderStandard = (field: FormFieldType) => {
    const q = standardQuestion(field.id);
    const raw = customAnswers[field.id];
    const value = field.id === "available_start" && isStartDate(raw) ? "Later" : typeof raw === "string" ? raw : "";
    const fieldError = customFieldErrors[field.id];
    return (
      <div key={field.id} data-field-id={field.id} className={cn("scroll-mt-24 space-y-2", fieldError && "rounded-lg border-2 border-destructive bg-destructive/5 p-3")}>
        <ChipGroup
          label={`${q?.[lang] ?? field.label}${field.required ? " *" : ""}`}
          options={(field.options ?? []).map((o) => ({ value: o, label: optionLabel(q, o, lang) }))}
          value={value}
          compact={field.id === "days_per_week"}
          disabled={lockedAnswerIds.has(field.id)}
          onChange={(v) => updateCustomAnswer(field.id, v)}
        />
        {field.id === "available_start" && value === "Later" && (
          <div className="space-y-1">
            <Label htmlFor="apply-start-date" className="text-sm">{t.laterDate} <span className="text-muted-foreground">({t.optional})</span></Label>
            <Input id="apply-start-date" type="date" min={todayIso} className="w-48" value={isStartDate(raw) ? raw : ""} onChange={(e) => updateCustomAnswer(field.id, e.target.value || "Later")} />
          </div>
        )}
        {fieldError && <p role="alert" className="text-sm font-medium text-destructive">{fieldError}</p>}
      </div>
    );
  };

  return (
    <>
      {codeChannel && posting && (
        <ContactCodeDialog
          open={!!codeChannel}
          onOpenChange={(o) => { if (!o) setCodeChannel(null); }}
          context={{ kind: "apply", posting_id: posting.id, posting_token: token, agency_token: searchParams.get("agency") || undefined }}
          contactType={codeChannel === "sms" ? "phone" : "email"}
          contact={codeChannel === "sms" ? form.getValues("phone") : form.getValues("email")}
          lang={lang}
          intro={t.codeOnFile}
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
          lang={lang}
          intro={t.codeWelcome(maskedStepPhone)}
          skipLabel={t.codeSkipNew}
          onVerified={(proof_id) => { void handlePhoneVerified(proof_id); }}
          onSkip={() => { logEvent("phone_code_skipped"); toFullFormWithPhone(); }}
          onSendFailed={(reason) => { logEvent("verification_send_failed", { stage: "phone_step", message: reason }); toast.info(t.codeCouldntText); toFullFormWithPhone(); }}
        />
      )}
      <SEO
        title={`${lang === "es" ? "Aplica" : "Apply"} - ${tx(taskOrder.title)}`}
        description={shareDescription(taskOrder as any, positions as any).slice(0, 200)}
        image={APPLY_SHARE_IMAGE}
      />
      <div className="dark relative min-h-[100dvh] bg-[#0e1418] text-foreground [&_.text-destructive]:text-red-400" data-testid="apply-shell" style={{ fontFamily: theme.fontFamily || "inherit" }}>
        <ApplyBackground customUrl={theme.backgroundImage} />
        <ApplyHelp lang={lang} raised={!!stickyBar} />
        <main className={cn("relative z-10 mx-auto max-w-2xl space-y-5 px-4 py-6", stickyBar && "pb-28 sm:pb-8")}>
          <ApplyBrandHeader lang={lang} languageSelector={languageToggle} />
          <ApplyBandSpacer />

          {/* The job: each fact once, positions with pay, the work, what we provide, requirements. Folds once the applicant starts. */}
          <ApplyJobOverview
            taskOrder={taskOrder as any}
            positions={positions as any}
            lang={lang}
            compact={expressPath !== null || returningStep}
            fallbackDescription={jobFallback}
            tx={tx}
            className={cardClass}
          />

          {/* Entry choice: first thing under the job */}
          {showEntry && (
            <section aria-label={t.entryNew} className="grid gap-3 sm:grid-cols-2" data-testid="apply-entry">
              {linkState === "invalid" && <p className="rounded-lg bg-black/55 px-3 py-2 text-sm text-white sm:col-span-2">{t.linkInvalid}</p>}
              {inviteNotice && <p role="status" className="rounded-lg bg-background/95 px-4 py-3 text-sm text-foreground sm:col-span-2" data-testid="invite-notice">{inviteNotice}</p>}
              <button type="button" onClick={startNew} data-testid="entry-new"
                className="flex min-h-20 flex-col items-start justify-center gap-1 rounded-xl bg-primary px-5 py-4 text-left text-black shadow-lg transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.99]">
                <span className="flex items-center gap-2 text-lg font-bold"><UserPlus aria-hidden className="h-5 w-5" />{t.entryNew}</span>
                <span className="text-sm font-medium">{t.entryNewSub}</span>
              </button>
              <button type="button" onClick={() => setReturningStep(true)} data-testid="entry-returning"
                className="flex min-h-20 flex-col items-start justify-center gap-1 rounded-xl border-2 border-white/40 bg-background/95 px-5 py-4 text-left text-foreground shadow-lg transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.99]">
                <span className="flex items-center gap-2 text-lg font-bold"><History aria-hidden className="h-5 w-5" />{t.entryReturning}</span>
                <span className="text-sm text-muted-foreground">{t.entryReturningSub}</span>
              </button>
              <div className="sm:col-span-2"><SocialPrefillButtons onProfile={handleSocialProfile} /></div>
            </section>
          )}

          {/* A personal link, before the code: the job above, and one button. Nothing about the person. */}
          {gate && expressPath === null && linkState !== "redeeming" && (
            <Card className={cardClass} data-testid="apply-link-gate">
              <CardContent className="pt-6">
                <LinkGate kind={gate.kind} token={gate.token} lang={lang} lock={gate.lock} onVerified={handleGateVerified} onNotMe={handleNotMe} notMeLabel={t.gateNotMe} />
              </CardContent>
            </Card>
          )}

          {/* Personal invite link that was already used: the application and its status, nothing to fill in. */}
          {inviteState === "used" && expressPath === null && (
            <Card className={cardClass} data-testid="invite-used">
              <CardHeader className="pb-3">
                <h2 className="text-xl font-semibold leading-tight tracking-tight">{t.inviteUsedTitle}</h2>
                <CardDescription>{t.inviteUsedSub}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {inviteApplication && <ApplyHistory rows={[inviteApplication]} lang={lang} />}
                <button type="button" className="min-h-11 text-sm text-muted-foreground underline underline-offset-2" onClick={handleNotMe} data-testid="invite-not-me">{t.inviteNotMe}</button>
              </CardContent>
            </Card>
          )}

          {/* Remembered device */}
          {showDeviceOffer && linkState !== "redeeming" && (
            <Card className={cardClass}>
              <CardHeader><h2 className="text-lg font-semibold leading-tight tracking-tight">{t.deviceTitle(deviceInfo!.label)}</h2></CardHeader>
              <CardContent className="space-y-3">
                <Button type="button" size="lg" className="h-12 w-full text-base font-semibold text-black" disabled={deviceBusy} onClick={() => { void handleDeviceApply(); }}>
                  {deviceBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : t.deviceApply}
                </Button>
                <button type="button" className="mx-auto block min-h-11 text-center text-sm text-muted-foreground underline underline-offset-2" disabled={deviceBusy} onClick={handleDeviceNotMe}>
                  {t.deviceNotMe}
                </button>
              </CardContent>
            </Card>
          )}

          {expressPath === null && linkState === "redeeming" && (
            <div className="flex items-center justify-center gap-2 py-6 text-white">
              <Loader2 className="h-5 w-5 animate-spin" /> {t.openingLink}
            </div>
          )}

          {/* Returning: phone, then a texted code */}
          {showReturningPhone && (
            <Card className={cardClass}>
              <CardHeader className="pb-3">
                <h2 className="text-lg font-semibold leading-tight tracking-tight">{t.phoneTitle}</h2>
                <CardDescription>{t.phoneHelp}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form id="apply-phone-step" onSubmit={(e) => { e.preventDefault(); void handlePhoneContinue(); }} className="space-y-3">
                  <FormattedPhoneInput id="apply-phone" label={t.mobile} value={stepPhone} onChange={setStepPhone} showIcon large />
                  <div className="hidden gap-3 sm:flex">
                    <Button type="button" variant="outline" size="lg" className="h-12" onClick={() => setReturningStep(false)}>{t.back}</Button>
                    <Button type="submit" size="lg" className="h-12 flex-1 text-base font-semibold text-black" disabled={expressChecking || stepPhone.replace(/\D/g, "").length < 10}>
                      {expressChecking ? <Loader2 className="h-5 w-5 animate-spin" /> : t.cont}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Application: three short steps for new applicants, one confirm screen for returning ones */}
          {expressPath !== null && (
            <Card className={cardClass} ref={formCardRef}>
              <CardHeader className="pb-3">
                {isExpressMode ? (
                  <>
                    <h2 className="text-xl font-semibold leading-tight tracking-tight">{t.confirmTitle}</h2>
                    <CardDescription>{foundApplicant?.first_name ? t.confirmSub(foundApplicant.first_name) : t.confirmSubNoName}</CardDescription>
                    {inviteState === "valid" && (
                      <p className="flex flex-wrap items-center gap-x-2 pt-1 text-sm text-muted-foreground" data-testid="invite-identity">
                        <span className="tabular-nums">•••-{(form.getValues("phone") || "").replace(/\D/g, "").slice(-4)}</span>
                        <span aria-hidden>·</span>
                        <button type="button" className="min-h-9 underline underline-offset-2" onClick={handleNotMe} data-testid="invite-not-me">{t.inviteNotMe}</button>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground" data-testid="apply-step">{t.stepOf(step)}</p>
                    <h2 className="text-xl font-semibold leading-tight tracking-tight">{[t.stepYou, t.stepJob, t.stepIdentity][step - 1]}</h2>
                    <div aria-hidden className="flex gap-1.5 pt-1">
                      {[1, 2, 3].map((n) => <span key={n} className={cn("h-1.5 flex-1 rounded-full", n <= step ? "bg-primary" : "bg-muted")} />)}
                    </div>
                  </>
                )}
              </CardHeader>
              <CardContent>
                <Form {...form}>
                  <form
                    id="apply-form"
                    noValidate
                    onSubmit={(e) => {
                      // Enter in a field on steps 1–2 moves forward; only the last step sends.
                      if (!isExpressMode && step < 3) { e.preventDefault(); void goNext(); return; }
                      return form.handleSubmit(onSubmit, onInvalid)(e);
                    }}
                    className="space-y-5"
                  >
                    {notFoundNotice && !isExpressMode && step === 1 && (
                      <Alert data-testid="apply-not-found"><UserPlus className="h-4 w-4" /><AlertDescription>{t.notFound}</AlertDescription></Alert>
                    )}
                    {isExpressMode && history && <ApplyHistory rows={history} lang={lang} />}
                    {isExpressMode && inviteState !== "valid" && (
                      <button type="button" className="min-h-9 text-sm text-muted-foreground underline underline-offset-2" onClick={handleClearAutoFill}>{t.useDifferent}</button>
                    )}
                    {isExpressMode && profileGaps.length > 0 && (
                      <FinishProfileCard gaps={profileGaps} lang={lang} value={profilePatch} invalid={profileInvalid}
                        onChange={(p) => { setProfilePatch(p); if (profileInvalid.length) setProfileInvalid([]); }}
                        hide={["zip", "email"]} hideQuestions={visibleFields.map((f) => f.id).filter((id) => STANDARD_IDS.has(id))}
                        onUploadingChange={(b) => handleFileUploadStateChange("core_photo", b)} />
                    )}

                    {showYou && (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          {coreFields.firstName && (
                            <FormField control={form.control} name="first_name" render={({ field }) => (
                              <FormItem data-field-id="core-first_name" className="scroll-mt-24">
                                <FormLabel>{t.firstName} *</FormLabel>
                                <FormControl><Input autoComplete="given-name" {...field} readOnly={lockedCore.first_name} className={cn("h-11", lockedCore.first_name && "cursor-not-allowed bg-muted opacity-70")} /></FormControl>
                                <FormMessage />
                              </FormItem>
                            )} />
                          )}
                          {coreFields.lastName && (
                            <FormField control={form.control} name="last_name" render={({ field }) => (
                              <FormItem data-field-id="core-last_name" className="scroll-mt-24">
                                <FormLabel>{t.lastName} *</FormLabel>
                                <FormControl><Input autoComplete="family-name" {...field} readOnly={lockedCore.last_name} className={cn("h-11", lockedCore.last_name && "cursor-not-allowed bg-muted opacity-70")} /></FormControl>
                                <FormMessage />
                              </FormItem>
                            )} />
                          )}
                        </div>
                        {coreFields.phone && (
                          <FormField control={form.control} name="phone" render={({ field }) => (
                            <FormItem data-field-id="core-phone" className="scroll-mt-24">
                              <FormControl><FormattedPhoneInput label={`${t.mobile} *`} value={field.value} onChange={field.onChange} showIcon disabled={lockedCore.phone} /></FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />
                        )}
                        {coreFields.email && (
                          <FormField control={form.control} name="email" render={({ field }) => (
                            <FormItem data-field-id="core-email" className="scroll-mt-24">
                              <FormLabel>{t.email}</FormLabel>
                              <FormControl>
                                <Input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" {...field}
                                  readOnly={coreFieldsLocked && !phoneProofMode}
                                  className={cn("h-11", coreFieldsLocked && !phoneProofMode && "cursor-not-allowed bg-muted opacity-70")} />
                              </FormControl>
                              <p className="text-xs text-muted-foreground">{t.emailHelp}</p>
                              {(!coreFieldsLocked || phoneProofMode) && (() => {
                                const fix = suggestEmailFix(field.value || "");
                                return fix ? (
                                  <button type="button" className="min-h-9 text-left text-sm text-primary underline underline-offset-2" onClick={() => form.setValue("email", fix, { shouldValidate: true, shouldDirty: true })}>
                                    {t.didYouMean(fix)}
                                  </button>
                                ) : null;
                              })()}
                              <FormMessage />
                            </FormItem>
                          )} />
                        )}
                        {coreFields.homeZip && (
                          <FormField control={form.control} name="home_zip" render={({ field }) => (
                            <FormItem data-field-id="core-home_zip" className="scroll-mt-24">
                              <FormLabel>{t.zip}{formSettings.requireHomeZip ? " *" : ""}</FormLabel>
                              <FormControl>
                                <Input maxLength={10} inputMode="numeric" autoComplete="postal-code" {...field} readOnly={lockedCore.home_zip}
                                  className={cn("h-11 w-40", lockedCore.home_zip && "cursor-not-allowed bg-muted opacity-70")} />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />
                        )}
                      </div>
                    )}

                    {showJob && (
                      <div className={cn("space-y-5", isExpressMode && (postingPositionList.length > 1 || visibleFields.length > 0) && "border-t pt-4")}>
                        {/* Position: only when the posting has more than one (a single one is chosen automatically) */}
                        {postingPositionList.length > 1 && (
                          <div className="scroll-mt-24 space-y-2" data-field-id="position">
                            <Label htmlFor="apply-position">{t.position} *</Label>
                            <Select value={selectedPosition?.id ?? ""} onValueChange={(id) => { setPositionId(id); setPositionApplyingFor(postingPositionList.find((p) => p.id === id)?.position_label ?? ""); }}>
                              <SelectTrigger id="apply-position" className="h-11"><SelectValue placeholder={t.positionPick} /></SelectTrigger>
                              <SelectContent>
                                {postingPositionList.map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {tx(p.position_label)}{p.advertised_pay_rate != null ? ` — $${Number(p.advertised_pay_rate).toFixed(2)}${t.perHour}` : ""}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        {standardFields.map(renderStandard)}
                        {otherFields.length > 0 && (
                          <div className="space-y-4">
                            {isExpressMode && <h3 className="text-sm font-medium text-muted-foreground">{t.requiredQuestions}</h3>}
                            {renderFieldsWithLayout(otherFields, otherFields.map((f) => ({ id: `row_${f.id}`, fieldIds: [f.id] })), renderCustomField, customFieldErrors)}
                          </div>
                        )}
                        {!isExpressMode && <CertificationsFormSection entries={certEntries} onChange={setCertEntries} text={t} />}
                      </div>
                    )}

                    {showIdentity && (
                      <div className={cn("space-y-5", isExpressMode && "border-t pt-4")}>
                        {formSettings.requireLocation && !hasLocation && (
                          <Alert className="border-blue-800 bg-blue-950/40">
                            <Navigation className="h-4 w-4 text-blue-300" />
                            <AlertTitle className="text-blue-100">{t.locationTitle}</AlertTitle>
                            <AlertDescription className="text-blue-200">
                              {isRequestingLocation ? t.locationAsking : geoData.error ? t.locationError(geoData.error) : t.locationAllow}
                              {geoData.error && <Button type="button" variant="link" className="ml-2 h-auto p-0 text-blue-200 underline" onClick={requestLocation}>{t.retry}</Button>}
                            </AlertDescription>
                          </Alert>
                        )}
                        {/* Identity photo: its own consent, never bundled with the one-tap box. Skipped for returning applicants. */}
                        {!isExpressMode && coreFields.profilePicture && (
                          <BiometricPhotoStep
                            lang={lang}
                            consent={bioConsent}
                            onConsent={(v) => { setBioConsent(v); setPhotoError(null); }}
                            value={form.watch("photo_url") || null}
                            onChange={(url) => { form.setValue("photo_url", url || ""); setPhotoError(null); }}
                            required={photoRequired}
                            error={photoError}
                            onUploadingChange={(b) => handleFileUploadStateChange("core_photo", b)}
                            onError={(m) => handleUploadError(m)}
                          />
                        )}
                        {!isExpressMode && (
                          <div data-field-id="apply-sex" className="scroll-mt-24">
                            <ChipGroup label={`${t.gender} *`} value={gender ?? ""} onChange={(g) => { setGender(g === "male" || g === "female" ? g : null); setSexError(null); }}
                              options={[{ value: "male", label: t.male }, { value: "female", label: t.female }]} />
                            {sexError && <p role="alert" className="mt-1 text-sm font-medium text-destructive">{sexError}</p>}
                          </div>
                        )}
                        {!isExpressMode && <ApplyConsents lang={lang} checked={smsConsent} onChange={(v) => { setSmsConsent(v); if (v) setSmsConsentError(null); }} error={smsConsentError}
                          termsUrl={formSettings.termsOfServiceUrl} privacyUrl={formSettings.privacyPolicyUrl} />}
                        {submitFailureMessage && (
                          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{submitFailureMessage}</div>
                        )}
                      </div>
                    )}

                    <div className="hidden gap-3 sm:flex">
                      {!isExpressMode && step > 1 && <Button type="button" variant="outline" size="lg" className="h-12" onClick={goBack}>{t.back}</Button>}
                      <Button type="submit" size="lg" className="h-12 flex-1 text-base font-semibold text-black" disabled={busy}
                        style={{ backgroundColor: theme.buttonColor || undefined, color: theme.buttonTextColor || undefined }}>
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{primaryLabel}
                      </Button>
                    </div>
                  </form>
                </Form>
              </CardContent>
            </Card>
          )}
          <ApplyTrustFooter lang={lang} />
        </main>

        {/* Phones: the main action is always reachable at the bottom of the screen. */}
        {stickyBar && (
          <div className="fixed inset-x-0 bottom-0 z-40 flex gap-3 border-t bg-background/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden" data-testid="apply-sticky">
            {showReturningPhone ? (
              <>
                <Button type="button" variant="outline" size="lg" className="h-14" onClick={() => setReturningStep(false)}>{t.back}</Button>
                <Button type="button" size="lg" className="h-14 flex-1 text-lg font-semibold text-black" disabled={expressChecking} data-testid="apply-sticky-continue"
                  onClick={() => {
                    if (stepPhone.replace(/\D/g, "").length < 10) {
                      const field = document.getElementById("apply-phone");
                      field?.scrollIntoView({ block: "center", behavior: "smooth" });
                      field?.focus({ preventScroll: true });
                    } else void handlePhoneContinue();
                  }}>
                  {expressChecking ? <Loader2 className="h-5 w-5 animate-spin" /> : t.cont}
                </Button>
              </>
            ) : (
              <>
                {!isExpressMode && step > 1 && <Button type="button" variant="outline" size="lg" className="h-14" onClick={goBack}>{t.back}</Button>}
                <Button type="submit" form="apply-form" size="lg" className="h-14 flex-1 text-lg font-semibold text-black" disabled={busy} data-testid="apply-sticky-continue">
                  {busy && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}{primaryLabel}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
