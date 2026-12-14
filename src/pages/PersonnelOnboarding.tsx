import { WaitScreen } from "@/components/link/WaitNotice";
import { WORKER_SMS_CONSENT_TEXT } from "@/components/portal/TextConsentCard";
import { BOOT_SIZES, SHIRT_SIZES } from "../../supabase/functions/_shared/assignmentConfirm";
import { readDevices } from "@/lib/linkGate";
import { useOnboardingDraft } from "@/hooks/useOnboardingDraft";
import { draftAnswers, draftSecrets, draftSignatures, filledOrSaved, savedTime, savedToUse } from "@/lib/onboardingDraft";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { runOnce, SUBMITTING_WORDS } from "@/lib/onboardingSubmit";
import { toast } from "sonner";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { SEO } from "@/components/SEO";
import { EmergencyContactForm } from "@/components/personnel/registration/EmergencyContactForm";
import { SSNInput } from "@/components/personnel/registration/SSNInput";
import { ITINInput } from "@/components/personnel/registration/ITINInput";
import { CategoryDocumentUpload } from "@/components/personnel/registration/CategoryDocumentUpload";
import { documentUsable } from "@/lib/idPhotoCheck";
import { AddressStep, checkAddress } from "@/components/personnel/onboarding/AddressStep";
import { ADDRESS_WORDS, addressKey, addressStepComplete, afterCheck, assembleStreet, needsAddressCheck, pointForSave, safeHomePoint, withSplitUnit, type HasUnit, type HomePoint } from "@/lib/onboardingAddress";
import { usePublicLang } from "@/lib/publicLang";
import { DirectDepositForm } from "@/components/personnel/onboarding/DirectDepositForm";
import { W9TaxForm } from "@/components/personnel/onboarding/W9TaxForm";
import { ContractorAgreementForm } from "@/components/personnel/onboarding/ContractorAgreementForm";
import { InvalidLinkScreen } from "@/components/personnel/onboarding/InvalidLinkScreen";
import { LinkGateScreen } from "@/components/link/LinkGateScreen";
import {
  useOnboardingToken,
  useCompleteOnboarding,
  type OnboardingFormData,
} from "@/integrations/supabase/hooks/usePersonnelOnboarding";
import type {
  EmergencyContact,
  RegistrationDocument,
  CitizenshipStatus,
  ImmigrationStatus,
} from "@/integrations/supabase/hooks/usePersonnelRegistrations";
import {
  ChevronLeft,
  ChevronRight,
  User,
  MapPin,
  Shield,
  Users,
  CheckCircle,
  Loader2,
  Info,
  AlertTriangle,
  CreditCard,
  FileText,
  FileSignature,
} from "lucide-react";
import { ContactVerificationStep, verificationResolved, type ContactVerificationValue } from "@/components/verification/ContactVerificationStep";
import { contactsNeedingCode } from "@/lib/contactVerification";
import { supabase as verificationClient } from "@/integrations/supabase/client";
import { useQuery as useChannelQuery } from "@tanstack/react-query";

const STEPS = [
  { id: 1, title: "Personal Info", icon: User },
  { id: 2, title: "Address", icon: MapPin },
  { id: 3, title: "Work Authorization", icon: Shield },
  { id: 4, title: "Direct Deposit", icon: CreditCard },
  { id: 5, title: "W-9 Tax Form", icon: FileText },
  { id: 6, title: "Contractor Agreement", icon: FileSignature },
  { id: 7, title: "Emergency Contacts", icon: Users },
  { id: 8, title: "Review & Submit", icon: CheckCircle },
];

const MIN_STEP = 1;
const MAX_STEP = STEPS.length;

const clampStep = (step: unknown) => {
  const numericStep = typeof step === "number" ? step : Number(step);
  if (!Number.isFinite(numericStep)) return MIN_STEP;
  return Math.min(MAX_STEP, Math.max(MIN_STEP, Math.trunc(numericStep)));
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const toSafeString = (value: unknown) => {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
};

const toSafeBoolean = (value: unknown) => value === true;

const toSafeArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const IMMIGRATION_STATUS_OPTIONS = [
  { value: "visa", label: "Visa" },
  { value: "work_permit", label: "Work Permit (EAD - Employment Authorization Document)" },
  { value: "green_card", label: "Green Card (Permanent Resident)" },
  { value: "other", label: "Other" },
];

const CITIZENSHIP_LABELS: Record<string, string> = {
  us_citizen: "U.S. Citizen",
  non_us_citizen: "Non-U.S. Citizen",
};

const IMMIGRATION_LABELS: Record<string, string> = {
  visa: "Visa",
  work_permit: "Work Permit (EAD)",
  green_card: "Green Card",
  other: "Other",
};

const TAX_CLASSIFICATION_LABELS: Record<string, string> = {
  individual: "Individual/sole proprietor",
  c_corporation: "C Corporation",
  s_corporation: "S Corporation",
  partnership: "Partnership",
  trust_estate: "Trust/estate",
  llc_c: "LLC (C Corp)",
  llc_s: "LLC (S Corp)",
  llc_p: "LLC (Partnership)",
};

// Extended form data to include new fields
interface ExtendedOnboardingFormData extends OnboardingFormData {
  /** Apartment question on the Address step; the unit is joined to the street line when the form is sent. */
  has_unit: HasUnit;
  unit: string;
  home_point: HomePoint | null;
  address_ok_key: string;
  itin: string;
  bank_name: string;
  bank_account_type: string;
  bank_routing_number: string;
  bank_account_number: string;
  direct_deposit_signature: string | null;
  tax_classification: string;
  tax_ein: string;
  tax_business_name: string;
  w9_signature: string | null;
  w9_certification: boolean;
  ica_signature: string | null;
}

const createDefaultFormData = (): ExtendedOnboardingFormData => ({
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  date_of_birth: "",
  photo_url: "",
  address: "",
  city: "",
  state: "",
  zip: "",
  has_unit: "",
  unit: "",
  home_point: null,
  address_ok_key: "",
  ssn_full: "",
  itin: "",
  citizenship_status: undefined,
  immigration_status: undefined,
  emergency_contacts: [],
  documents: [],
  bank_name: "",
  bank_account_type: "",
  bank_routing_number: "",
  bank_account_number: "",
  direct_deposit_signature: null,
  tax_classification: "",
  tax_ein: "",
  tax_business_name: "",
  w9_signature: null,
  w9_certification: false,
  ica_signature: null,
});

const normalizeFormData = (raw: unknown): ExtendedOnboardingFormData => {
  const defaults = createDefaultFormData();
  if (!isRecord(raw)) return defaults;

  const citizenship = raw.citizenship_status;
  const immigration = raw.immigration_status;

  // A street line saved with the unit at the end (older progress) is split back into street and unit.
  return withSplitUnit({
    ...defaults,
    has_unit: raw.has_unit === "yes" || raw.has_unit === "no" ? raw.has_unit : "",
    unit: toSafeString(raw.unit),
    home_point: safeHomePoint(raw.home_point),
    address_ok_key: toSafeString(raw.address_ok_key),
    first_name: toSafeString(raw.first_name),
    last_name: toSafeString(raw.last_name),
    email: toSafeString(raw.email),
    phone: toSafeString(raw.phone),
    date_of_birth: toSafeString(raw.date_of_birth),
    photo_url: toSafeString(raw.photo_url),
    address: toSafeString(raw.address),
    city: toSafeString(raw.city),
    state: toSafeString(raw.state),
    zip: toSafeString(raw.zip),
    ssn_full: toSafeString(raw.ssn_full),
    itin: toSafeString(raw.itin),
    citizenship_status:
      citizenship === "us_citizen" || citizenship === "non_us_citizen"
        ? citizenship
        : undefined,
    immigration_status:
      immigration === "visa" ||
      immigration === "work_permit" ||
      immigration === "green_card" ||
      immigration === "other"
        ? immigration
        : undefined,
    emergency_contacts: toSafeArray<EmergencyContact>(raw.emergency_contacts),
    documents: toSafeArray<RegistrationDocument>(raw.documents),
    bank_name: toSafeString(raw.bank_name),
    bank_account_type: toSafeString(raw.bank_account_type),
    bank_routing_number: toSafeString(raw.bank_routing_number),
    bank_account_number: toSafeString(raw.bank_account_number),
    direct_deposit_signature: typeof raw.direct_deposit_signature === "string" ? raw.direct_deposit_signature : null,
    tax_classification: toSafeString(raw.tax_classification),
    tax_ein: toSafeString(raw.tax_ein),
    tax_business_name: toSafeString(raw.tax_business_name),
    w9_signature: typeof raw.w9_signature === "string" ? raw.w9_signature : null,
    w9_certification: toSafeBoolean(raw.w9_certification),
    ica_signature: typeof raw.ica_signature === "string" ? raw.ica_signature : null,
  });
};

const PersonnelOnboarding = () => {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  
  const { data: validationResult, isLoading, error, refetch: reloadLink } = useOnboardingToken(token);
  const completeOnboarding = useCompleteOnboarding();
  // Existing links have no recorded channel and count as "email".
  const { data: linkChannel } = useChannelQuery({
    queryKey: ["onboarding-link-channel", token],
    queryFn: async () => {
      const { data } = await verificationClient.rpc("onboarding_link_channel", { p_token: token! });
      return (data === "sms" ? "sms" : "email") as "email" | "sms";
    },
    enabled: !!token, staleTime: Infinity, retry: 1,
  });
  const [contactProofs, setContactProofs] = useState<ContactVerificationValue>({ email: {}, phone: {} });

  // Generate a session ID for document uploads
  const sessionId = useMemo(
    () => `onboard-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    []
  );

  // --- sessionStorage persistence helpers ---
  const storageKey = `onboarding-progress-${token}`;
  // Shirt and boot size: kept beside the saved progress so a reload does not lose them.
  const [sizes, setSizes] = useState<{ shirt: string; boot: string }>(() => {
    try { const raw = sessionStorage.getItem(`onboarding-sizes-${token}`); const v = raw ? JSON.parse(raw) : null; return { shirt: typeof v?.shirt === "string" ? v.shirt : "", boot: typeof v?.boot === "string" ? v.boot : "" }; } catch { return { shirt: "", boot: "" }; }
  });
  const saveSizes = (next: { shirt: string; boot: string }) => { setSizes(next); try { sessionStorage.setItem(`onboarding-sizes-${token}`, JSON.stringify(next)); } catch { /* storage unavailable */ } };
  const restoredFromStorage = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startingOver = useRef(false);

  const SIGNATURE_FIELDS = ["direct_deposit_signature", "w9_signature", "ica_signature"] as const;

  const stripSignatures = (data: ExtendedOnboardingFormData) => {
    const copy = { ...data };
    for (const field of SIGNATURE_FIELDS) {
      (copy as any)[field] = null;
    }
    return copy;
  };

  // Try to restore saved progress from sessionStorage
  const restoreSavedProgress = useCallback((): {
    formData: ExtendedOnboardingFormData;
    currentStep: number;
    agreedToTerms: boolean;
  } | null => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return null;
      const saved = JSON.parse(raw);
      // Only restore if < 24 hours old
      if (saved.timestamp && Date.now() - saved.timestamp > 24 * 60 * 60 * 1000) {
        sessionStorage.removeItem(storageKey);
        return null;
      }
      return {
        formData: normalizeFormData(saved.formData),
        currentStep: clampStep(saved.currentStep),
        agreedToTerms: saved.agreedToTerms === true,
      };
    } catch (err) {
      try { sessionStorage.removeItem(storageKey); } catch {}
      console.warn("[Onboarding] Discarded invalid saved progress:", err);
      return null;
    }
  }, [storageKey]);

  // Restore from sessionStorage on initial render
  const savedProgress = useMemo(() => restoreSavedProgress(), [restoreSavedProgress]);

  const [currentStep, setCurrentStep] = useState(savedProgress?.currentStep ?? 1);
  const [agreedToTerms, setAgreedToTerms] = useState(savedProgress?.agreedToTerms ?? false);
  // Text consent: optional. Pre-checked only when this person already agreed (as an applicant or before).
  const [smsConsent, setSmsConsent] = useState<boolean | null>(null);
  const { data: smsOnFile } = useChannelQuery({
    queryKey: ["onboarding-sms-consent", token, validationResult?.personnel?.id],
    enabled: !!token && !!validationResult?.personnel?.id,
    staleTime: Infinity, retry: 1,
    queryFn: async () => {
      const { data } = await verificationClient.rpc("onboarding_sms_consent", { p_token: token!, p_personnel_id: validationResult!.personnel!.id, p_record: false });
      return (data as { on_file?: boolean } | null)?.on_file === true;
    },
  });
  const smsChecked = smsConsent ?? smsOnFile === true;

  // Cache validation data to prevent loss during React Query refetches
  const [cachedValidation, setCachedValidation] = useState<{
    token: NonNullable<typeof validationResult>["token"];
    personnel: NonNullable<typeof validationResult>["personnel"];
  } | null>(null);

  // Update cached data when validation result is available
  useEffect(() => {
    if (validationResult?.isValid && validationResult?.token && validationResult?.personnel) {
      setCachedValidation({
        token: validationResult.token,
        personnel: validationResult.personnel,
      });
    }
  }, [validationResult?.isValid, validationResult?.token, validationResult?.personnel]);

  // Initialize form data — restored sessionStorage data takes priority
  const [formData, setFormData] = useState<ExtendedOnboardingFormData>(() => {
    if (savedProgress?.formData) {
      restoredFromStorage.current = true;
      return normalizeFormData(savedProgress.formData);
    }
    return createDefaultFormData();
  });
  // A proof belongs to the exact contact verified; editing a contact clears it.
  useEffect(() => { setContactProofs((p) => ({ ...p, email: {} })); }, [formData.email]);
  useEffect(() => { setContactProofs((p) => ({ ...p, phone: {} })); }, [formData.phone]);

  // Show toast when progress was restored
  useEffect(() => {
    if (restoredFromStorage.current) {
      toast.info("Your saved progress has been restored.", { duration: 4000 });
    }
  }, []);

  // Debounced save to sessionStorage whenever formData, currentStep, or agreedToTerms change
  useEffect(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      if (startingOver.current) return;
      try {
        const payload = {
          formData: stripSignatures(formData),
          currentStep,
          agreedToTerms,
          timestamp: Date.now(),
        };
        const serialized = JSON.stringify(payload);
        sessionStorage.setItem(storageKey, serialized);
      } catch (err) {
        // Storage full, unavailable, or payload not serializable — silent fail
        // eslint-disable-next-line no-console
        console.warn("[Onboarding] Failed to persist draft:", err);
      }
    }, 500);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [formData, currentStep, agreedToTerms, storageKey]);

  // Sync form data when personnel data loads
  // If we restored from sessionStorage, only fill in empty fields (user-typed values take priority)
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (!validationResult?.personnel || initialized) return;
    const p = validationResult.personnel;
    const wasRestored = restoredFromStorage.current;
    setFormData((prev) => withSplitUnit({
      ...prev,
      first_name: (wasRestored && prev.first_name) ? prev.first_name : (p.first_name || prev.first_name),
      last_name: (wasRestored && prev.last_name) ? prev.last_name : (p.last_name || prev.last_name),
      email: (wasRestored && prev.email) ? prev.email : (p.email || prev.email),
      phone: (wasRestored && prev.phone) ? prev.phone : (p.phone || prev.phone),
      date_of_birth: (wasRestored && prev.date_of_birth) ? prev.date_of_birth : (p.date_of_birth || prev.date_of_birth),
      photo_url: (wasRestored && prev.photo_url) ? prev.photo_url : (p.photo_url || prev.photo_url),
      address: (wasRestored && prev.address) ? prev.address : (p.address || prev.address),
      city: (wasRestored && prev.city) ? prev.city : (p.city || prev.city),
      state: (wasRestored && prev.state) ? prev.state : (p.state || prev.state),
      zip: (wasRestored && prev.zip) ? prev.zip : (p.zip || prev.zip),
    }));
    setInitialized(true);
  }, [validationResult?.personnel, initialized]);

  // --- Progress saved on the server: continue on another phone or after a reload (needs the same phone code) ---
  const draft = useOnboardingDraft(token, !!validationResult?.isValid);
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => {
    if (!draft.loaded || draftReady || !initialized) return;
    const d = draft.draft;
    // Answers typed in this tab are at least as new as the server copy; on a new phone the server copy fills the form.
    if (d && !restoredFromStorage.current) {
      const a = isRecord(d.answers) ? d.answers : {};
      setFormData((prev) => normalizeFormData({ ...prev, ...a, date_of_birth: d.dob || prev.date_of_birth }));
      setCurrentStep(clampStep(d.step));
      setAgreedToTerms(a.agreedToTerms === true);
      if (isRecord(a.sizes)) saveSizes({ shirt: toSafeString(a.sizes.shirt), boot: toSafeString(a.sizes.boot) });
      if (typeof a.smsConsent === "boolean") setSmsConsent(a.smsConsent);
      toast.info("Your saved progress has been restored.", { duration: 4000 });
    }
    setDraftReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.loaded, draft.draft, draftReady, initialized]);
  const plainAnswers = () => draftAnswers(formData as unknown as Record<string, unknown>, { agreedToTerms, sizes, smsConsent });
  const saveDraft = draft.save;
  useEffect(() => {
    if (!draftReady || startingOver.current) return;
    const timer = setTimeout(() => { void saveDraft(clampStep(currentStep), plainAnswers()); }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftReady, formData, currentStep, agreedToTerms, sizes, smsConsent, saveDraft]);
  // A finished step sends its sensitive values (encrypted on the server) and its signature, so they are not redone.
  const saveStepNow = (step: number) => {
    if (!draftReady || startingOver.current) return;
    void saveDraft(clampStep(step), plainAnswers(), draftSecrets(formData as unknown as Record<string, unknown>), draftSignatures(formData as unknown as Record<string, unknown>));
  };
  const ssnOk = filledOrSaved(formData.ssn_full, formData.ssn_full?.length === 9, draft.saved.ssn);
  const itinOk = filledOrSaved(formData.itin, !!formData.itin && formData.itin.length === 9 && formData.itin.startsWith("9"), draft.saved.itin);
  const signedDd = !!formData.direct_deposit_signature || !!draft.signed.dd;
  const signedW9 = !!formData.w9_signature || !!draft.signed.w9;
  const signedIca = !!formData.ica_signature || !!draft.signed.ica;
  const startOver = async () => {
    startingOver.current = true;
    if (!(await draft.clear())) { startingOver.current = false; toast.error("We couldn't start over. Please try again."); return; }
    try { sessionStorage.removeItem(storageKey); sessionStorage.removeItem(`onboarding-sizes-${token}`); } catch { /* storage unavailable */ }
    window.location.reload();
  };

  const { lang } = usePublicLang(false);
  const [addressCheck, setAddressCheck] = useState<"idle" | "checking" | "unconfirmed">("idle");
  const addressIdentity = addressKey(formData);
  // A changed address clears the "couldn't confirm" notice.
  useEffect(() => { setAddressCheck((s) => (s === "unconfirmed" ? "idle" : s)); }, [addressIdentity]);
  /** The street line as it is saved and printed: street plus "Apt 4B" when there is a unit. */
  const streetLine = assembleStreet(formData.address, formData.has_unit, formData.unit);

  const updateField = (field: keyof ExtendedOnboardingFormData, value: string | boolean | CitizenshipStatus | ImmigrationStatus | undefined | null) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Helper to get document by type
  const getDocumentByType = (docType: RegistrationDocument["document_type"]) => {
    return toSafeArray<RegistrationDocument>(formData.documents).find((d) => d?.document_type === docType);
  };

  // Helper to add/update document
  const handleDocumentUpload = (doc: RegistrationDocument) => {
    setFormData((prev) => ({
      ...prev,
      documents: [...toSafeArray<RegistrationDocument>(prev.documents).filter((d) => d?.document_type !== doc.document_type), doc],
    }));
  };

  // Helper to remove document by type
  const handleDocumentRemove = (docType: RegistrationDocument["document_type"]) => {
    setFormData((prev) => ({
      ...prev,
      documents: toSafeArray<RegistrationDocument>(prev.documents).filter((d) => d?.document_type !== docType),
    }));
  };

  const progress = (clampStep(currentStep) / STEPS.length) * 100;
  const activeStep = STEPS[clampStep(currentStep) - 1] ?? STEPS[0];

  // Helper to check if a document passed AI verification (or wasn't verified)
  const isDocumentVerified = (docType: RegistrationDocument["document_type"]): boolean => {
    const doc = getDocumentByType(docType);
    if (!doc) return false;
    
    // Check if document has verification result
    const verification = (doc as any).verification;
    if (!verification) {
      // No verification performed (e.g., PDF files) - allow but note it
      return true;
    }
    
    // Verified, or kept after three unclear photos / when the check could not run (flagged for the office)
    return documentUsable(doc);
  };

  const canProceed = () => {
    switch (currentStep) {
      case 1:
        return (
          formData.first_name.trim() !== "" &&
          formData.last_name.trim() !== "" &&
          formData.email.trim() !== "" &&
          !!formData.phone && formData.phone.trim() !== "" &&
          !!formData.date_of_birth && formData.date_of_birth.trim() !== "" &&
          !!sizes.shirt && !!sizes.boot
        );
      case 2:
        // Street, city, state, ZIP and the apartment answer (Yes needs the unit)
        return addressStepComplete(formData);

      case 3: {
        // Citizenship status is always required
        if (!formData.citizenship_status) return false;

        // Citizenship-specific requirements
        if (formData.citizenship_status === "us_citizen") {
          // US Citizen: SSN + Government ID + SSN Card required
          const hasSSN = ssnOk;
          const hasGovtId = !!getDocumentByType("government_id");
          const hasSSNCard = !!getDocumentByType("ssn_card");
          return hasSSN && hasGovtId && isDocumentVerified("government_id") && hasSSNCard;
        } else {
          // Non-US citizen needs immigration status
          if (!formData.immigration_status) return false;

          // For visa, work_permit, green_card: SSN required
          // For other: ITIN required
          if (formData.immigration_status === "other") {
            const hasITIN = itinOk;
            // Work authorization document is optional
            return hasITIN;
          } else {
            // Visa, Work Permit, Green Card all need SSN
            const hasSSN = ssnOk;
            if (!hasSSN) return false;

            switch (formData.immigration_status) {
              case "visa":
                return !!getDocumentByType("visa");
              case "work_permit":
                return !!getDocumentByType("work_permit") && !!getDocumentByType("ssn_card");
              case "green_card":
                return (
                  !!getDocumentByType("green_card_front") &&
                  !!getDocumentByType("green_card_back") &&
                  !!getDocumentByType("ssn_card")
                );
              default:
                return false;
            }
          }
        }
      }
      case 4: {
        // Direct Deposit: bank info and signature required
        return (
          formData.bank_name.trim() !== "" &&
          formData.bank_account_type !== "" &&
          filledOrSaved(formData.bank_routing_number, formData.bank_routing_number.length === 9, draft.saved.routing) &&
          filledOrSaved(formData.bank_account_number, formData.bank_account_number.length >= 4, draft.saved.account) &&
          signedDd
        );
      }
      case 5: {
        // W-9: classification, certification, and signature required
        const needsEIN = formData.tax_classification && !["individual"].includes(formData.tax_classification);
        const hasEIN = !needsEIN || filledOrSaved(formData.tax_ein, !!formData.tax_ein && formData.tax_ein.length >= 9, draft.saved.ein);
        return (
          formData.tax_classification !== "" &&
          formData.w9_certification &&
          signedW9 &&
          hasEIN
        );
      }
      case 6: {
        // ICA: signature required
        return signedIca;
      }
      case 7:
        return (
          toSafeArray<EmergencyContact>(formData.emergency_contacts).length > 0 &&
          toSafeArray<EmergencyContact>(formData.emergency_contacts).every(
            (c) =>
              toSafeString(c.name).trim() !== "" &&
              toSafeString(c.relationship).trim() !== "" &&
              toSafeString(c.phone).trim() !== ""
          )
        );
      case 8:
        return agreedToTerms;
      default:
        return true;
    }
  };

  const goNext = () => {
    saveStepNow(currentStep + 1);
    setCurrentStep((prev) => clampStep(prev + 1));
  };
  const handleNext = async () => {
    if (!(currentStep < STEPS.length && canProceed()) || addressCheck === "checking") return;
    // Address step: one free check per address. No match asks the worker to look again; an error or a slow answer moves on.
    if (currentStep === 2 && token && needsAddressCheck(formData)) {
      const key = addressKey(formData);
      setAddressCheck("checking");
      const result = await checkAddress(token, formData);
      if (result?.match === false) { setAddressCheck("unconfirmed"); return; }
      setAddressCheck("idle");
      setFormData((prev) => (addressKey(prev) === key ? afterCheck(prev, result) : prev));
    }
    goNext();
  };
  const confirmAddressAnyway = () => {
    setFormData((prev) => afterCheck(prev, null));
    setAddressCheck("idle");
    goNext();
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((prev) => clampStep(prev - 1));
    }
  };

  // One tap, one submit: the flag is set before the first await, so a second tap during the saves below does nothing.
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const handleSubmit = () => runOnce(submittingRef, setSubmitting, submitOnboarding);

  const submitOnboarding = async () => {
    // Use cached validation data if current query data is unavailable (handles refetch states)
    const tokenData = validationResult?.token || cachedValidation?.token;
    const personnelData = validationResult?.personnel || cachedValidation?.personnel;

    // Validate session is still active
    if (!tokenData || !personnelData) {
      if (isLoading) {
        toast.error("Please wait while we verify your session...");
      } else {
        toast.error("Unable to verify your session. Please refresh the page and try again.");
      }
      return;
    }

    // Check if token is actually expired (not just query state)
    if (tokenData.expires_at) {
      const expiresAt = new Date(tokenData.expires_at);
      if (expiresAt < new Date()) {
        toast.error("Your onboarding link has expired. Please request a new one.");
        return;
      }
    }

    if (!canProceed()) {
      toast.error("Please complete all required fields before submitting.");
      return;
    }
    if (!sizes.shirt || !sizes.boot) {
      setCurrentStep(1);
      toast.error("Please choose your shirt size and boot size.");
      return;
    }

    // Guard against sessionStorage restore stripping signatures:
    // re-validate every required signature and bounce the user back to re-sign.
    const missingSignatureStep = (() => {
      if (!signedDd) return 4;
      if (!signedW9) return 5;
      if (!signedIca) return 6;
      return null;
    })();
    if (missingSignatureStep !== null) {
      const label =
        missingSignatureStep === 4 ? "Direct Deposit"
        : missingSignatureStep === 5 ? "W-9"
        : "Independent Contractor Agreement";
      toast.error(
        `Your ${label} signature was cleared when this page reloaded. Please re-sign to continue.`
      );
      setCurrentStep(missingSignatureStep);
      return;
    }

    const need = contactsNeedingCode(linkChannel ?? "email", { email: personnelData.email, phone: personnelData.phone }, { email: formData.email, phone: formData.phone });
    if (!verificationResolved(need, contactProofs)) {
      toast.error("Confirm your email/phone with the code, or tap “I can't get the code”. / Confirma tu correo/teléfono o toca “No recibo el código”.");
      return;
    }

    try {
      // Records verified contacts only; failures here never block onboarding.
      try {
        await verificationClient.rpc("record_onboarding_contact_verification", {
          p_token: tokenData.token, p_email: formData.email, p_phone: formData.phone || null,
          p_email_proof: contactProofs.email.proof ?? null, p_phone_proof: contactProofs.phone.proof ?? null,
        } as never);
      } catch (verificationError) {
        console.error("[Onboarding] Contact verification record failed (non-blocking):", verificationError);
      }
      // Text consent is recorded while the link is still valid; a failure never blocks onboarding.
      if (smsChecked) {
        try {
          await verificationClient.rpc("onboarding_sms_consent", { p_token: tokenData.token, p_personnel_id: personnelData.id, p_record: true, p_devices: readDevices() });
        } catch (consentError) {
          console.error("[Onboarding] Text consent record failed (non-blocking):", consentError);
        }
      }
      // Sizes are saved while the link is still valid; staff order shirts and water shoes from them.
      const sized = await verificationClient.rpc("onboarding_set_sizes", { p_token: tokenData.token, p_devices: readDevices(), p_shirt: sizes.shirt, p_boot: sizes.boot } as never);
      if (sized.error || !(sized.data as { ok?: boolean } | null)?.ok) {
        console.error("[Onboarding] Sizes not saved:", sized.error?.code ?? (sized.data as { error?: string } | null)?.error);
        toast.error("We couldn't save your sizes. Please try again.");
        return;
      }
      await completeOnboarding.mutateAsync({
        token: tokenData.token,
        personnelId: personnelData.id,
        formData: { ...formData, address: streetLine } as OnboardingFormData,
        homePoint: pointForSave(formData),
        // Pass extended fields separately
        bankName: formData.bank_name,
        bankAccountType: formData.bank_account_type,
        bankRoutingNumber: formData.bank_routing_number,
        bankAccountNumber: formData.bank_account_number,
        directDepositSignature: formData.direct_deposit_signature,
        taxClassification: formData.tax_classification,
        taxEin: formData.tax_ein,
        taxBusinessName: formData.tax_business_name,
        w9Signature: formData.w9_signature,
        w9Certification: formData.w9_certification,
        icaSignature: formData.ica_signature,
        itin: formData.itin,
        useSaved: savedToUse(formData as unknown as Record<string, unknown>, draft.saved, draft.signed),
      });
      
      // Clear saved progress on successful submit
      try { sessionStorage.removeItem(storageKey); } catch {}
      
      // Redirect to personalized thank you page
      navigate(`/onboarding-complete/${token}`, { replace: true });
    } catch (error) {
      console.error("[Onboarding] Submit error:", error);
      // The mutation's onError handler shows a toast, but add fallback
      if (error instanceof Error && !error.message.includes("toast")) {
        toast.error("Failed to complete onboarding. Please try again.");
      }
    }
  };

  // Token expiration warning
  useEffect(() => {
    if (!validationResult?.token?.expires_at) return;
    
    const expiresAt = new Date(validationResult.token.expires_at);
    const warningTime = 30 * 60 * 1000; // 30 minutes before expiry
    const now = new Date();
    
    const timeUntilExpiry = expiresAt.getTime() - now.getTime();
    const timeUntilWarning = timeUntilExpiry - warningTime;
    
    // Already expired or within warning window
    if (timeUntilExpiry <= 0) {
      toast.error("Your onboarding link has expired. Please request a new one.");
      return;
    }
    
    if (timeUntilWarning <= 0) {
      const minutesLeft = Math.ceil(timeUntilExpiry / 60000);
      toast.warning(`Your session will expire in ${minutesLeft} minutes. Please complete and submit the form soon.`);
      return;
    }
    
    const timer = setTimeout(() => {
      const minutesLeft = Math.ceil(warningTime / 60000);
      toast.warning(`Your session will expire in about ${minutesLeft} minutes. Please complete and submit the form soon.`);
    }, timeUntilWarning);
    
    return () => clearTimeout(timer);
  }, [validationResult?.token?.expires_at]);

  // Loading state
  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <SEO title="Loading..." description="Loading onboarding form" />
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <Loader2 className="h-12 w-12 animate-spin mx-auto mb-4 text-primary" />
            <p className="text-muted-foreground">Validating your onboarding link...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <SEO title="Error" description="An error occurred" />
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <div className="rounded-full bg-destructive/10 p-4 w-fit mx-auto mb-4">
              <AlertTriangle className="h-12 w-12 text-destructive" />
            </div>
            <h2 className="text-xl font-bold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-6">
              We couldn't load your onboarding form. Please try again or contact support.
            </p>
            <Button onClick={() => window.location.reload()} variant="outline">
              Try Again
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Opened too many times in an hour: a short notice only.
  if (validationResult?.waitMinutes) return <WaitScreen minutes={validationResult.waitMinutes} />;

  // A live link opened on a device that has not entered the code yet: nothing about the person is loaded.
  if (validationResult?.locked && token) {
    return (
      <LinkGateScreen kind="onboarding" token={token} lock={validationResult.locked}
        title={{ en: "Finish your onboarding", es: "Completa tu registro" }} onVerified={() => { void reloadLink(); }} />
    );
  }

  // Invalid/expired/used token - use dedicated screen with request new link
  if (!validationResult?.isValid) {
    return (
      <InvalidLinkScreen 
        isExpired={validationResult?.isExpired} 
        isUsed={validationResult?.isUsed} 
      />
    );
  }

  const getStepDescription = () => {
    switch (currentStep) {
      case 1: return "Verify your personal information";
      case 2: return "Provide your current address";
      case 3: return "Share your work authorization details and upload documents";
      case 4: return "Set up your direct deposit for payments";
      case 5: return "Complete your W-9 tax form for tax reporting";
      case 6: return "Review and sign the Independent Contractor Agreement";
      case 7: return "Add at least one emergency contact";
      case 8: return "Review your information and submit";
      default: return "";
    }
  };

  // What is already saved for this step, so the worker knows an empty box or signature pad is fine.
  const savedNotes: string[] = [];
  if (currentStep === 3 && draft.saved.ssn && !formData.ssn_full) savedNotes.push(`Your Social Security Number ending in ${draft.saved.ssn} is saved. Leave it empty to keep it, or type it again to change it.`);
  if (currentStep === 3 && draft.saved.itin && !formData.itin) savedNotes.push(`Your ITIN ending in ${draft.saved.itin} is saved. Leave it empty to keep it, or type it again to change it.`);
  if (currentStep === 4 && draft.saved.routing && !formData.bank_routing_number) savedNotes.push(`Your routing number ending in ${draft.saved.routing} is saved. Leave it empty to keep it, or type it again to change it.`);
  if (currentStep === 4 && draft.saved.account && !formData.bank_account_number) savedNotes.push(`Your account number ending in ${draft.saved.account} is saved. Leave it empty to keep it, or type it again to change it.`);
  if (currentStep === 5 && draft.saved.ein && !formData.tax_ein) savedNotes.push(`Your EIN ending in ${draft.saved.ein} is saved. Leave it empty to keep it, or type it again to change it.`);
  const signedAt = currentStep === 4 && !formData.direct_deposit_signature ? draft.signed.dd : currentStep === 5 && !formData.w9_signature ? draft.signed.w9 : currentStep === 6 && !formData.ica_signature ? draft.signed.ica : undefined;
  if (signedAt) savedNotes.push(`Your signature is already saved (${savedTime(signedAt)}). Sign again only if you want to replace it.`);

  // Main form
  return (
    <div className="min-h-screen bg-background py-8 px-4">
      <SEO
        title="Complete Your Onboarding"
        description="Complete your personnel onboarding documentation"
      />

      <div className="max-w-2xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold mb-2">Complete Your Onboarding</h1>
          <p className="text-muted-foreground">
            Welcome, {validationResult.personnel?.first_name}! Please complete the form below.
          </p>
        </div>

        {/* Progress */}
        <div className="mb-8">
          <div className="flex justify-between mb-2 overflow-x-auto">
            {STEPS.map((step) => {
              const Icon = step.icon;
              const isActive = step.id === currentStep;
              const isComplete = step.id < currentStep;

              return (
                <div
                  key={step.id}
                  className={`flex flex-col items-center min-w-[60px] ${
                    isActive
                      ? "text-primary"
                      : isComplete
                        ? "text-success"
                        : "text-muted-foreground"
                  }`}
                >
                  <div
                    className={`rounded-full p-2 mb-1 ${
                      isActive
                        ? "bg-primary text-primary-foreground"
                        : isComplete
                          ? "bg-success text-success-foreground"
                          : "bg-muted"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="text-xs hidden sm:block text-center">{step.title}</span>
                </div>
              );
            })}
          </div>
          <Progress value={progress} className="h-2" />
          <div className="mt-2 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground" data-testid="draft-status">
            <span aria-live="polite" data-testid="draft-saved">
              {draft.failed ? "Couldn't save just now. We'll keep trying." : draft.savedAt ? `Saved ${savedTime(draft.savedAt)}` : "Your answers are saved as you go."}
            </span>
            <AlertDialog>
              <AlertDialogTrigger asChild><Button type="button" variant="ghost" size="sm" className="h-11 px-2 underline">Start over</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Start over?</AlertDialogTitle>
                  <AlertDialogDescription>This erases the answers and signatures saved for this onboarding. You will fill it in again from the start.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => { void startOver(); }}>Start over</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        {/* Form Card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {(() => {
                const Icon = activeStep.icon;
                return <Icon className="h-5 w-5" />;
              })()}
              Step {clampStep(currentStep)}: {activeStep.title}
            </CardTitle>
            <CardDescription>{getStepDescription()}</CardDescription>
          </CardHeader>
          <CardContent>
            {savedNotes.length > 0 && (
              <ul className="mb-4 space-y-1 rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm" data-testid="saved-notes">
                {savedNotes.map((n) => <li key={n}>{n}</li>)}
              </ul>
            )}
            {/* Step 1: Personal Info */}
            {currentStep === 1 && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="first_name">First Name *</Label>
                    <Input
                      id="first_name"
                      value={formData.first_name}
                      onChange={(e) => updateField("first_name", e.target.value)}
                      placeholder="John"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="last_name">Last Name *</Label>
                    <Input
                      id="last_name"
                      value={formData.last_name}
                      onChange={(e) => updateField("last_name", e.target.value)}
                      placeholder="Doe"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email *</Label>
                  <Input
                    id="email"
                    type="email"
                    value={formData.email}
                    onChange={(e) => updateField("email", e.target.value)}
                    placeholder="john.doe@example.com"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => updateField("phone", e.target.value)}
                      placeholder="(555) 123-4567"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="date_of_birth">Date of Birth</Label>
                    <Input
                      id="date_of_birth"
                      type="date"
                      value={formData.date_of_birth}
                      onChange={(e) => updateField("date_of_birth", e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-4 border-t pt-4" data-testid="onboarding-sizes">
                  <div className="space-y-2">
                    <Label id="shirt-size-label">Shirt size *</Label>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="shirt-size-label">
                      {SHIRT_SIZES.map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={sizes.shirt === s} onClick={() => saveSizes({ ...sizes, shirt: s })}
                          className={`h-11 min-w-12 rounded-md border px-3 text-sm font-medium ${sizes.shirt === s ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background"}`}>{s}</button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="boot_size">Boot / shoe size (US) *</Label>
                    <select id="boot_size" className="h-11 w-full max-w-40 rounded-md border border-input bg-background px-3 text-base" value={sizes.boot} onChange={(e) => saveSizes({ ...sizes, boot: e.target.value })}>
                      <option value="">Select a size</option>
                      {BOOT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <p className="text-xs text-muted-foreground">Used for boots and water shoes on flood assignments.</p>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Address */}
            {currentStep === 2 && (
              <AddressStep<ExtendedOnboardingFormData>
                form={formData}
                onChange={setFormData}
                unconfirmed={addressCheck === "unconfirmed"}
                onEdit={() => setAddressCheck("idle")}
                onContinue={confirmAddressAnyway}
              />
            )}

            {/* Step 3: Work Authorization */}
            {currentStep === 3 && (
              <div className="space-y-6">
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    This information is required for employment verification. All documents will be securely stored.
                  </AlertDescription>
                </Alert>

                {/* Citizenship Status - FIRST */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
                    Citizenship Status
                  </h3>
                  
                  <div className="space-y-2">
                    <Label>Are you a U.S. Citizen? *</Label>
                    <RadioGroup
                      value={formData.citizenship_status || ""}
                      onValueChange={(value) => {
                        updateField("citizenship_status", value as CitizenshipStatus);
                        if (value === "us_citizen") {
                          updateField("immigration_status", undefined);
                          updateField("itin", "");
                        } else {
                          updateField("ssn_full", "");
                        }
                      }}
                      className="flex gap-4"
                    >
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="us_citizen" id="us_citizen" />
                        <Label htmlFor="us_citizen" className="cursor-pointer">Yes</Label>
                      </div>
                      <div className="flex items-center space-x-2">
                        <RadioGroupItem value="non_us_citizen" id="non_us_citizen" />
                        <Label htmlFor="non_us_citizen" className="cursor-pointer">No</Label>
                      </div>
                    </RadioGroup>
                  </div>
                </div>

                {/* US Citizen: SSN + Government ID */}
                {formData.citizenship_status === "us_citizen" && (
                  <div className="space-y-4 p-4 bg-muted/50 rounded-lg border">
                    <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
                      Identification
                    </h3>
                    
                    <div className="space-y-2">
                      <Label htmlFor="ssn_full">Social Security Number *</Label>
                      <SSNInput
                        value={formData.ssn_full || ""}
                        onChange={(value) => updateField("ssn_full", value)}
                        required
                      />
                      <p className="text-xs text-muted-foreground">
                        Required for employment verification
                      </p>
                    </div>

                    <CategoryDocumentUpload
                      documentType="ssn_card"
                      label="Social Security Card *"
                      helperText="Upload a clear photo of your Social Security card"
                      required
                      expectedSSN={formData.ssn_full}
                      existingDocument={getDocumentByType("ssn_card")}
                      onUpload={handleDocumentUpload}
                      onRemove={() => handleDocumentRemove("ssn_card")}
                      sessionId={sessionId}
                    />

                    <CategoryDocumentUpload
                      documentType="government_id"
                      label="Government ID (Driver's License or Passport) *"
                      helperText="Upload a clear image of your ID"
                      required
                      existingDocument={getDocumentByType("government_id")}
                      onUpload={handleDocumentUpload}
                      onRemove={() => handleDocumentRemove("government_id")}
                      sessionId={sessionId}
                    />
                  </div>
                )}

                {/* Non-US Citizen: Immigration Status selection */}
                {formData.citizenship_status === "non_us_citizen" && (
                  <div className="space-y-4 p-4 bg-muted/50 rounded-lg border">
                    <div className="space-y-2">
                      <Label>Immigration Status *</Label>
                      <RadioGroup
                        value={formData.immigration_status || ""}
                        onValueChange={(value) => {
                          updateField("immigration_status", value as ImmigrationStatus);
                          // Clear SSN/ITIN when switching status
                          if (value === "other") {
                            updateField("ssn_full", "");
                          } else {
                            updateField("itin", "");
                          }
                        }}
                        className="grid gap-2"
                      >
                        {IMMIGRATION_STATUS_OPTIONS.map((option) => (
                          <div key={option.value} className="flex items-center space-x-2">
                            <RadioGroupItem value={option.value} id={option.value} />
                            <Label htmlFor={option.value} className="cursor-pointer">{option.label}</Label>
                          </div>
                        ))}
                      </RadioGroup>
                    </div>

                    {/* Visa: SSN + Visa Document */}
                    {formData.immigration_status === "visa" && (
                      <div className="space-y-4 pt-4 border-t">
                        <div className="space-y-2">
                          <Label htmlFor="ssn_full">Social Security Number *</Label>
                          <SSNInput
                            value={formData.ssn_full || ""}
                            onChange={(value) => updateField("ssn_full", value)}
                            required
                          />
                        </div>
                        <CategoryDocumentUpload
                          documentType="visa"
                          label="Visa Document *"
                          helperText="Upload your visa stamp or I-94"
                          required
                          existingDocument={getDocumentByType("visa")}
                          onUpload={handleDocumentUpload}
                          onRemove={() => handleDocumentRemove("visa")}
                          sessionId={sessionId}
                        />
                      </div>
                    )}

                    {/* Work Permit: SSN + EAD */}
                    {formData.immigration_status === "work_permit" && (
                      <div className="space-y-4 pt-4 border-t">
                        <div className="space-y-2">
                          <Label htmlFor="ssn_full">Social Security Number *</Label>
                          <SSNInput
                            value={formData.ssn_full || ""}
                            onChange={(value) => updateField("ssn_full", value)}
                            required
                          />
                        </div>
                        <CategoryDocumentUpload
                          documentType="ssn_card"
                          label="Social Security Card *"
                          helperText="Upload a clear photo of your Social Security card"
                          required
                          expectedSSN={formData.ssn_full}
                          existingDocument={getDocumentByType("ssn_card")}
                          onUpload={handleDocumentUpload}
                          onRemove={() => handleDocumentRemove("ssn_card")}
                          sessionId={sessionId}
                        />
                        <CategoryDocumentUpload
                          documentType="work_permit"
                          label="Employment Authorization Document (EAD) *"
                          helperText="Upload your EAD card"
                          required
                          existingDocument={getDocumentByType("work_permit")}
                          onUpload={handleDocumentUpload}
                          onRemove={() => handleDocumentRemove("work_permit")}
                          sessionId={sessionId}
                        />
                      </div>
                    )}

                    {/* Green Card: SSN + Front & Back */}
                    {formData.immigration_status === "green_card" && (
                      <div className="space-y-4 pt-4 border-t">
                        <div className="space-y-2">
                          <Label htmlFor="ssn_full">Social Security Number *</Label>
                          <SSNInput
                            value={formData.ssn_full || ""}
                            onChange={(value) => updateField("ssn_full", value)}
                            required
                          />
                        </div>
                        <CategoryDocumentUpload
                          documentType="ssn_card"
                          label="Social Security Card *"
                          helperText="Upload a clear photo of your Social Security card"
                          required
                          expectedSSN={formData.ssn_full}
                          existingDocument={getDocumentByType("ssn_card")}
                          onUpload={handleDocumentUpload}
                          onRemove={() => handleDocumentRemove("ssn_card")}
                          sessionId={sessionId}
                        />
                        <div className="grid sm:grid-cols-2 gap-4">
                          <CategoryDocumentUpload
                            documentType="green_card_front"
                            label="Green Card (Front) *"
                            helperText="Upload the front of your Green Card"
                            required
                            existingDocument={getDocumentByType("green_card_front")}
                            onUpload={handleDocumentUpload}
                            onRemove={() => handleDocumentRemove("green_card_front")}
                            sessionId={sessionId}
                          />
                          <CategoryDocumentUpload
                            documentType="green_card_back"
                            label="Green Card (Back) *"
                            helperText="Upload the back of your Green Card"
                            required
                            existingDocument={getDocumentByType("green_card_back")}
                            onUpload={handleDocumentUpload}
                            onRemove={() => handleDocumentRemove("green_card_back")}
                            sessionId={sessionId}
                          />
                        </div>
                      </div>
                    )}

                    {/* Other: ITIN + Work Authorization Document */}
                    {formData.immigration_status === "other" && (
                      <div className="space-y-4 pt-4 border-t">
                        <div className="space-y-2">
                          <Label htmlFor="itin">Individual Taxpayer Identification Number (ITIN) *</Label>
                          <ITINInput
                            value={formData.itin || ""}
                            onChange={(value) => updateField("itin", value)}
                            required
                          />
                          <p className="text-xs text-muted-foreground">
                            ITIN must be 9 digits and start with 9
                          </p>
                        </div>
                        <CategoryDocumentUpload
                          documentType="other"
                          label="Work Authorization Document *"
                          helperText="Upload your work authorization documentation"
                          required
                          existingDocument={getDocumentByType("other")}
                          onUpload={handleDocumentUpload}
                          onRemove={() => handleDocumentRemove("other")}
                          sessionId={sessionId}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Step 4: Direct Deposit */}
            {currentStep === 4 && (
              <DirectDepositForm
                data={{
                  bank_name: formData.bank_name,
                  bank_account_type: formData.bank_account_type,
                  bank_routing_number: formData.bank_routing_number,
                  bank_account_number: formData.bank_account_number,
                  direct_deposit_signature: formData.direct_deposit_signature,
                }}
                onChange={(field, value) => updateField(field as keyof ExtendedOnboardingFormData, value)}
                personnelName={`${formData.first_name} ${formData.last_name}`}
              />
            )}

            {/* Step 5: W-9 Tax Form */}
            {currentStep === 5 && (
              <W9TaxForm
                data={{
                  tax_classification: formData.tax_classification,
                  tax_ein: formData.tax_ein,
                  tax_business_name: formData.tax_business_name,
                  w9_signature: formData.w9_signature,
                  w9_certification: formData.w9_certification,
                }}
                onChange={(field, value) => updateField(field as keyof ExtendedOnboardingFormData, value)}
                personnelData={{
                  first_name: formData.first_name,
                  last_name: formData.last_name,
                  address: streetLine,
                  city: formData.city || "",
                  state: formData.state || "",
                  zip: formData.zip || "",
                  ssn_full: formData.ssn_full || "",
                }}
              />
            )}

            {/* Step 6: Contractor Agreement */}
            {currentStep === 6 && (
              <ContractorAgreementForm
                data={{
                  ica_signature: formData.ica_signature,
                }}
                onChange={(field, value) => updateField(field as keyof ExtendedOnboardingFormData, value)}
                personnelData={{
                  first_name: formData.first_name,
                  last_name: formData.last_name,
                  address: streetLine,
                  city: formData.city || "",
                  state: formData.state || "",
                  zip: formData.zip || "",
                }}
              />
            )}

            {/* Step 7: Emergency Contacts */}
            {currentStep === 7 && (
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Please provide at least one emergency contact.
                </p>
                <EmergencyContactForm
                  contacts={toSafeArray<EmergencyContact>(formData.emergency_contacts)}
                  onChange={(contacts) =>
                    setFormData((prev) => ({ ...prev, emergency_contacts: contacts }))
                  }
                />
              </div>
            )}

            {/* Step 8: Review */}
            {currentStep === 8 && (
              <div className="space-y-6">
                {token && (validationResult?.personnel || cachedValidation?.personnel) && (() => {
                  const pd = (validationResult?.personnel || cachedValidation?.personnel)!;
                  return (
                    <ContactVerificationStep
                      key={`${formData.email}|${formData.phone}`}
                      context={{ kind: "onboarding", token, devices: readDevices() }}
                      step={8}
                      email={formData.email}
                      phone={formData.phone || ""}
                      need={contactsNeedingCode(linkChannel ?? "email", { email: pd.email, phone: pd.phone }, { email: formData.email, phone: formData.phone })}
                      value={contactProofs}
                      onChange={setContactProofs}
                    />
                  );
                })()}
                <div className="space-y-4">
                  <h3 className="font-medium">Personal Information</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">Name:</span>
                    <span>{formData.first_name} {formData.last_name}</span>
                    <span className="text-muted-foreground">Email:</span>
                    <span>{formData.email}</span>
                    <span className="text-muted-foreground">Phone:</span>
                    <span>{formData.phone || "Not provided"}</span>
                    <span className="text-muted-foreground">Date of Birth:</span>
                    <span>{formData.date_of_birth || "Not provided"}</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">Address</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">Street:</span>
                    <span>{streetLine || "Not provided"}</span>
                    <span className="text-muted-foreground">City, State ZIP:</span>
                    <span>
                      {[formData.city, formData.state, formData.zip].filter(Boolean).join(", ") || "Not provided"}
                    </span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">Work Authorization</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">SSN:</span>
                    <span>***-**-{formData.ssn_full?.slice(-4) || draft.saved.ssn || "****"}</span>
                    <span className="text-muted-foreground">Citizenship:</span>
                    <span>{formData.citizenship_status ? CITIZENSHIP_LABELS[formData.citizenship_status] : "Not provided"}</span>
                    {formData.immigration_status && (
                      <>
                        <span className="text-muted-foreground">Immigration Status:</span>
                        <span>{IMMIGRATION_LABELS[formData.immigration_status]}</span>
                      </>
                    )}
                    <span className="text-muted-foreground">Documents:</span>
                    <span>{toSafeArray<RegistrationDocument>(formData.documents).length} uploaded</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">Direct Deposit</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">Bank:</span>
                    <span>{formData.bank_name}</span>
                    <span className="text-muted-foreground">Account Type:</span>
                    <span className="capitalize">{formData.bank_account_type}</span>
                    <span className="text-muted-foreground">Routing Number:</span>
                    <span>****{formData.bank_routing_number.slice(-4) || draft.saved.routing || ""}</span>
                    <span className="text-muted-foreground">Account Number:</span>
                    <span>****{formData.bank_account_number.slice(-4) || draft.saved.account || ""}</span>
                    <span className="text-muted-foreground">Signed:</span>
                    <span>{signedDd ? "Yes" : "No"}</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">W-9 Tax Information</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">Tax Classification:</span>
                    <span>{TAX_CLASSIFICATION_LABELS[formData.tax_classification] || "Not provided"}</span>
                    {formData.tax_business_name && (
                      <>
                        <span className="text-muted-foreground">Business Name:</span>
                        <span>{formData.tax_business_name}</span>
                      </>
                    )}
                    <span className="text-muted-foreground">Certified:</span>
                    <span>{formData.w9_certification ? "Yes" : "No"}</span>
                    <span className="text-muted-foreground">Signed:</span>
                    <span>{signedW9 ? "Yes" : "No"}</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">Independent Contractor Agreement</h3>
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <span className="text-muted-foreground">Signed:</span>
                    <span>{signedIca ? "Yes" : "No"}</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <h3 className="font-medium">Emergency Contacts</h3>
                  {toSafeArray<EmergencyContact>(formData.emergency_contacts).map((contact, idx) => (
                    <div key={idx} className="text-sm p-3 bg-muted rounded-lg">
                      <p className="font-medium">{contact.name} ({contact.relationship})</p>
                      <p className="text-muted-foreground">{contact.phone}</p>
                      {contact.is_primary && (
                        <span className="text-xs text-primary">Primary Contact</span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="border-t pt-4">
                  <div className="flex items-start space-x-2">
                    <Checkbox
                      id="terms"
                      checked={agreedToTerms}
                      onCheckedChange={(checked) => setAgreedToTerms(checked === true)}
                    />
                    <Label htmlFor="terms" className="text-sm leading-normal cursor-pointer">
                      I certify that the information provided is accurate and complete. I understand
                      that any false statements may be grounds for termination.
                    </Label>
                  </div>
                  <div className="mt-4 flex items-start space-x-2">
                    <Checkbox
                      id="sms-consent"
                      checked={smsChecked}
                      onCheckedChange={(checked) => setSmsConsent(checked === true)}
                    />
                    <Label htmlFor="sms-consent" className="text-sm leading-normal cursor-pointer">
                      {WORKER_SMS_CONSENT_TEXT}
                      <span className="block text-xs text-muted-foreground">
                        {smsOnFile ? "You already agreed to texts when you applied. Uncheck to stop them. / Ya aceptaste mensajes al aplicar." : "Optional. / Opcional."}
                      </span>
                    </Label>
                  </div>
                </div>
              </div>
            )}

            {/* Navigation */}
            <div className="flex justify-between mt-6 pt-4 border-t">
              <Button
                variant="outline"
                onClick={handleBack}
                disabled={currentStep === 1}
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Back
              </Button>

              {currentStep < STEPS.length ? (
                <Button onClick={handleNext} disabled={!canProceed() || addressCheck === "checking"}>
                  {addressCheck === "checking" && <Loader2 className="h-4 w-4 mr-1 animate-spin" aria-label={ADDRESS_WORDS.checking[lang]} />}
                  Next
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              ) : (
                <Button
                  onClick={handleSubmit}
                  disabled={!canProceed() || submitting || completeOnboarding.isPending}
                >
                  {submitting || completeOnboarding.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      {SUBMITTING_WORDS[lang === "es" ? "es" : "en"]}
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-4 w-4 mr-1" />
                      Complete Onboarding
                    </>
                  )}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default PersonnelOnboarding;
