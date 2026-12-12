import { useRef, useState } from "react";
import { Camera, Loader2, Lock, ScanFace, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { uploadProfilePhoto } from "@/components/intake/ProfilePhotoCapture";
import { useSecureUrl } from "@/hooks/useSecureUrl";
import { FLOW_TEXT } from "@/lib/applyFlow";
import type { ApplyLang } from "@/lib/applyPage";

// Wording version stored with the consent. Change it whenever the consent text below changes.
// Legal note (comment only, no claim in the UI): a face image used to identify someone is a biometric
// identifier under Texas CUBI (Bus. & Com. Code 503.001) and Illinois BIPA (740 ILCS 14); both expect
// informed consent before capture, a retention limit and no sale. This card is that separate consent.
export { BIOMETRIC_CONSENT_VERSION } from "@/lib/applyFlow";

interface Props {
  lang: ApplyLang;
  consent: boolean;
  onConsent: (v: boolean) => void;
  value: string | null;
  onChange: (url: string | null) => void;
  /** The template requires the photo for this job. */
  required: boolean;
  error?: string | null;
  onUploadingChange?: (b: boolean) => void;
  onError?: (msg: string) => void;
  /** Pages that are not an apply link store the photo through their own service. */
  upload?: (file: File) => Promise<string>;
  /** A photo is already on file: ask for the consent only, with no capture buttons. */
  consentOnly?: boolean;
  /** Line shown instead of the default explanation (e.g. "We already have your photo…"). */
  note?: string;
  /** Line under the locked buttons, for pages that are not a job application. */
  lockedNote?: string;
}

/** Identity photo with its own, separate consent. Nothing can be captured until the box is checked. */
export function BiometricPhotoStep({ lang, consent, onConsent, value, onChange, required, error, onUploadingChange, onError, upload, consentOnly, note, lockedNote }: Props) {
  const t = FLOW_TEXT[lang];
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { url: savedPreview } = useSecureUrl("application-files", localPreview ? null : value);
  const preview = value ? localPreview || savedPreview : null;

  const handle = async (f?: File | null) => {
    if (!f || !consent) return;
    setBusy(true); setFailed(false); onUploadingChange?.(true);
    try { const uploaded = await (upload ?? uploadProfilePhoto)(f); setLocalPreview(URL.createObjectURL(f)); onChange(uploaded); }
    catch (e) { setFailed(true); onError?.(e instanceof Error ? e.message : "Upload failed"); }
    finally { setBusy(false); onUploadingChange?.(false); if (camRef.current) camRef.current.value = ""; if (fileRef.current) fileRef.current.value = ""; }
  };

  return (
    <section className="scroll-mt-24 space-y-3 rounded-lg border-2 border-primary/50 bg-primary/5 p-4" data-testid="biometric-card" data-field-id="biometric">
      <div className="flex items-start gap-2">
        <ScanFace aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div>
          <h2 className="font-semibold leading-snug">{t.identityTitle}{required && <span className="text-destructive"> *</span>}</h2>
          <p className="text-sm text-muted-foreground">{note ?? t.identityLine}</p>
        </div>
      </div>
      <div className="flex items-start gap-3 rounded-md border bg-background/70 p-3">
        <Checkbox id="biometric-consent" checked={consent} className="mt-0.5 h-6 w-6"
          onCheckedChange={(c) => { const on = c === true; onConsent(on); if (!on) { onChange(null); setLocalPreview(null); } }} />
        <div className="space-y-1.5">
          <Label htmlFor="biometric-consent" className="cursor-pointer text-sm leading-relaxed">{t.bioConsent}</Label>
          <a href="/legal/biometric" target="_blank" rel="noopener noreferrer" className="inline-block text-xs font-medium underline underline-offset-2">{t.bioNotice}</a>
        </div>
      </div>
      {!consentOnly && (<>
      <div className="flex items-center gap-4">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
          {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : consent ? <Camera aria-hidden className="h-6 w-6 text-muted-foreground" /> : <Lock aria-hidden className="h-6 w-6 text-muted-foreground" />}
        </div>
        <div className="flex flex-col gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={!consent || busy} onClick={() => camRef.current?.click()}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Camera className="mr-2 h-4 w-4" />}{busy ? t.uploading : value ? t.changePhoto : t.takePhoto}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="min-h-9" disabled={!consent || busy} onClick={() => fileRef.current?.click()}>
            <Upload className="mr-2 h-4 w-4" />{t.uploadPhoto}
          </Button>
        </div>
      </div>
      <input ref={camRef} type="file" accept="image/*" capture="user" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => handle(e.target.files?.[0])} data-testid="photo-camera-input" />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => handle(e.target.files?.[0])} data-testid="photo-file-input" />
      <p className="text-xs text-muted-foreground">{!consent ? lockedNote ?? (required ? t.bioRequired : `${t.bioOptional} ${t.bioLocked}`) : t.photoHelp}</p>
      </>)}
      {failed && <p role="alert" className="text-sm font-medium text-destructive">{t.uploadFailed}</p>}
      {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
    </section>
  );
}
