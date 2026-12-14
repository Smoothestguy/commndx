import { useState, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Upload, X, Loader2, CheckCircle, AlertTriangle, XCircle, Shield } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { RegistrationDocument } from "@/integrations/supabase/hooks/usePersonnelRegistrations";
import { usePublicLang } from "@/lib/publicLang";
import {
  CHECK_WORDS, PHOTO_THRESHOLDS, aiProblems, decide, deviceProblems, measurePixels, problemText, storedCheck,
  type AiAnswer, type AiProblems, type Box, type CheckedType, type PhotoMetrics, type StoredCheck,
} from "@/lib/idPhotoCheck";

export interface VerificationResult {
  verified: boolean;
  documentType: 'ssn_card' | 'government_id' | 'other' | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  issues: string[];
  message: string;
  extracted_ssn_last4?: string;
  extracted_name?: string;
  ssn_matches?: boolean;
  readable?: AiAnswer["readable"];
  photo?: AiAnswer["photo"];
  /** The readability check saved with the document. */
  check?: StoredCheck;
}

interface CategoryDocumentUploadProps {
  documentType: RegistrationDocument["document_type"];
  label: string;
  helperText?: string;
  required?: boolean;
  existingDocument?: RegistrationDocument & { verification?: VerificationResult };
  onUpload: (doc: RegistrationDocument & { verification?: VerificationResult }) => void;
  onRemove: () => void;
  sessionId: string;
  /** For SSN card verification - pass the entered SSN for cross-checking */
  expectedSSN?: string;
}

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];
const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_PDF_FOR_CHECK = 6 * 1024 * 1024;

// Document types that require AI verification
const VERIFIABLE_DOCUMENT_TYPES = ['ssn_card', 'government_id'];

interface Failure { file: File; preview: string | null; problems: AiProblems; box: Box | null; answer: VerificationResult | null; failed: number; canContinue: boolean }

/** A small copy of the photo for the on-device checks and a medium JPEG for the automatic check. */
async function scalePhoto(file: File): Promise<{ metrics: PhotoMetrics; jpegBase64: string }> {
  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img); img.onerror = reject; img.src = url;
      });
    } finally { URL.revokeObjectURL(url); }
  }
  const draw = (longSide: number) => {
    const scale = Math.min(1, longSide / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return { canvas, ctx };
  };
  const small = draw(PHOTO_THRESHOLDS.analysisSize);
  const metrics = measurePixels(small.ctx.getImageData(0, 0, small.canvas.width, small.canvas.height).data, small.canvas.width, small.canvas.height);
  const jpegBase64 = draw(PHOTO_THRESHOLDS.aiImageSize).canvas.toDataURL("image/jpeg", 0.85).split(",")[1] ?? "";
  if ("close" in source) source.close();
  return { metrics, jpegBase64 };
}

const fileBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

export const CategoryDocumentUpload = ({
  documentType,
  label,
  helperText,
  required,
  existingDocument,
  onUpload,
  onRemove,
  sessionId,
  expectedSSN,
}: CategoryDocumentUploadProps) => {
  const { lang } = usePublicLang(false);
  const [uploading, setUploading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const checked = VERIFIABLE_DOCUMENT_TYPES.includes(documentType ?? "");

  useEffect(() => () => { if (failure?.preview) URL.revokeObjectURL(failure.preview); }, [failure]);

  // Failed photos for this document, kept for this visit (per link) so leaving the step or reloading does not reset the count.
  const failedKey = `photo-check:${typeof window === "undefined" ? "" : window.location.pathname}:${documentType}`;
  const readFailed = () => { try { return Number(sessionStorage.getItem(failedKey)) || 0; } catch { return 0; } };
  const writeFailed = (n: number) => { try { sessionStorage.setItem(failedKey, String(n)); } catch { /* storage blocked */ } };

  /** The automatic check. Null when it could not answer in time: the worker is never held up by it. */
  const verifyDocument = async (file: File, jpegBase64?: string): Promise<VerificationResult | null> => {
    try {
      const isImage = file.type.startsWith("image/");
      if (!isImage && file.size > MAX_PDF_FOR_CHECK) return null;
      const imageBase64 = isImage ? jpegBase64 || await fileBase64(file) : await fileBase64(file);
      const digits = (expectedSSN ?? "").replace(/\D/g, "");
      const call = supabase.functions.invoke('verify-document', {
        body: {
          imageBase64,
          imageType: isImage ? (jpegBase64 ? "image/jpeg" : file.type) : file.type,
          expectedDocumentType: documentType,
          // Only the last four digits are needed for the cross-check (SSN card only)
          expectedSSN: documentType === 'ssn_card' && digits.length >= 4 ? digits.slice(-4) : undefined,
        },
      }).then((response) => {
        if (response.error || !response.data || typeof (response.data as VerificationResult).verified !== "boolean") return null;
        return response.data as VerificationResult;
      });
      const giveUp = new Promise<null>((resolve) => setTimeout(() => resolve(null), PHOTO_THRESHOLDS.aiTimeoutMs));
      return await Promise.race([call, giveUp]);
    } catch (error) {
      console.error('Error verifying document:', error instanceof Error ? error.message : 'unknown');
      return null;
    }
  };

  const uploadFile = async (file: File) => {
    const fileExt = file.name.split(".").pop();
    const fileName = `${sessionId}/${documentType}-${Date.now()}.${fileExt}`;
    const filePath = `pending/${fileName}`;

    const { error } = await supabase.storage
      .from("personnel-documents")
      .upload(filePath, file);

    if (error) {
      toast.error(`Failed to upload ${file.name}`);
      console.error("Upload error:", error);
      return null;
    }

    return {
      name: file.name,
      path: filePath,
      type: file.type,
      uploaded_at: new Date().toISOString(),
      document_type: documentType,
      label: label,
    } as RegistrationDocument;
  };

  /** Stores the file and hands it to the form together with its check. */
  const save = async (file: File, answer: VerificationResult | null, check: StoredCheck | null) => {
    setUploading(true);
    try {
      const result = await uploadFile(file);
      if (!result) return;
      if (!check) { onUpload(result); toast.success(`${label} uploaded successfully`); return; }
      const verification: VerificationResult = { ...(answer ?? { verified: false, documentType: 'unknown', confidence: 'low', issues: [], message: '' }), check };
      onUpload({ ...result, verification });
      setFailure(null);
      if (check.status === "not_checked") toast.success(`${label} uploaded (verification unavailable)`);
      else if (check.status === "passed" && answer?.verified) toast.success(answer.message || `${label} verified successfully`);
      else toast.success(`${label} uploaded successfully`);
    } finally {
      setUploading(false);
    }
  };

  const handleFile = useCallback(
    async (file: File) => {
      if (!ALLOWED_TYPES.includes(file.type)) {
        toast.error("Invalid file type. Please upload JPG, PNG, WebP, or PDF.");
        return;
      }
      if (file.size > MAX_SIZE) {
        toast.error("File too large. Maximum size is 10MB.");
        return;
      }
      if (!checked) { await save(file, null, null); return; }

      const type = documentType as CheckedType;
      const failed = readFailed();
      const fail = (problems: AiProblems, box: Box | null, answer: VerificationResult | null) => {
        writeFailed(failed + 1);
        setFailure({
          file, problems, box, answer, failed: failed + 1,
          preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : null,
          canContinue: decide(problems.reasons, failed) === "retake_or_continue",
        });
      };
      setFailure(null);
      setVerifying(true);
      try {
        // 1. On the device: dark, glare, blur. PDFs skip this.
        const scaled = file.type.startsWith("image/") ? await scalePhoto(file).catch(() => null) : null;
        const device = deviceProblems(scaled?.metrics ?? null);
        if (device.length) { fail({ reasons: device, unreadable: [], seen: null }, scaled?.metrics.glare ?? null, null); return; }
        // 2. The automatic check: right document, fields readable.
        const answer = await verifyDocument(file, scaled?.jpegBase64);
        if (!answer) { setVerifying(false); await save(file, null, storedCheck("not_checked", failed)); return; }
        const found = aiProblems(answer, type);
        if (found.reasons.length) { fail(found, null, answer); return; }
        setVerifying(false);
        await save(file, answer, storedCheck("passed", failed, undefined, answer.confidence));
      } finally {
        setVerifying(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [documentType, label, onUpload, sessionId, expectedSSN, checked]
  );

  const openPicker = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ALLOWED_TYPES.join(",");
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) handleFile(file);
    };
    input.click();
  };

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragActive(false);

      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        handleFile(e.dataTransfer.files[0]);
      }
    },
    [handleFile]
  );

  const handleRemove = async () => {
    if (existingDocument) {
      await supabase.storage
        .from("personnel-documents")
        .remove([existingDocument.path]);
      onRemove();
      toast.success("Document removed");
    }
  };

  const getVerificationIcon = (verification?: VerificationResult) => {
    if (!verification) return null;
    if (verification.check && verification.check.status !== "passed") return <AlertTriangle className="h-5 w-5 text-warning" />;

    if (verification.verified && verification.confidence === 'high') {
      return <CheckCircle className="h-5 w-5 text-success" />;
    } else if (verification.verified && verification.confidence === 'medium') {
      return <AlertTriangle className="h-5 w-5 text-warning" />;
    } else if (!verification.verified) {
      return <XCircle className="h-5 w-5 text-destructive" />;
    }
    return <Shield className="h-5 w-5 text-muted-foreground" />;
  };

  const getVerificationBorderClass = (verification?: VerificationResult) => {
    if (!verification) return "border-success/50 bg-success/5";
    if (verification.check && verification.check.status !== "passed") return "border-warning/50 bg-warning/5";

    if (verification.verified && verification.confidence === 'high') {
      return "border-success/50 bg-success/5";
    } else if (verification.verified && verification.confidence === 'medium') {
      return "border-warning/50 bg-warning/5";
    } else if (!verification.verified) {
      return "border-destructive/50 bg-destructive/5";
    }
    return "border-muted bg-muted/5";
  };

  if (existingDocument) {
    const verification = (existingDocument as any).verification as VerificationResult | undefined;
    const flagged = verification?.check && verification.check.status !== "passed" ? verification.check.status : null;

    return (
      <Card className={getVerificationBorderClass(verification)}>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {getVerificationIcon(verification) || <CheckCircle className="h-5 w-5 text-success" />}
              <div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-muted-foreground">
                  {existingDocument.name}
                </p>
                {flagged && (
                  <p className="mt-1 text-xs text-warning" data-no-translate data-testid="photo-check-flag">
                    {(flagged === "unclear" ? CHECK_WORDS.unclear : CHECK_WORDS.notChecked)[lang]}
                  </p>
                )}
                {verification && !flagged && (
                  <div className="mt-1">
                    {verification.verified ? (
                      <span className={`text-xs ${verification.confidence === 'high' ? 'text-success' : 'text-warning'}`}>
                        ✓ Verified ({verification.confidence} confidence)
                      </span>
                    ) : (
                      <span className="text-xs text-destructive">
                        ✗ {verification.message}
                      </span>
                    )}
                    {verification.issues && verification.issues.length > 0 && (
                      <div className="mt-1">
                        {verification.issues.map((issue, idx) => (
                          <p key={idx} className="text-xs text-muted-foreground">• {issue}</p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={handleRemove}
              className="text-destructive hover:text-destructive"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (failure && !uploading && !verifying) {
    const type = documentType as CheckedType;
    return (
      <div className="rounded-lg border-2 border-destructive/50 bg-destructive/5 p-4 space-y-3 text-center" role="alert" data-no-translate data-testid="photo-check-failed">
        <p className="text-sm font-medium">{label} {required && <span className="text-destructive">*</span>}</p>
        {failure.preview && (
          <div className="relative mx-auto w-fit">
            <img src={failure.preview} alt="" className="max-h-48 rounded-md" />
            {failure.box && (
              <div
                aria-hidden
                data-testid="photo-check-glare"
                className="absolute rounded-md border-2 border-destructive bg-destructive/10"
                style={{ left: `${failure.box.x * 100}%`, top: `${failure.box.y * 100}%`, width: `${failure.box.w * 100}%`, height: `${failure.box.h * 100}%` }}
              >
                <span className="absolute -top-5 left-0 rounded bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">{CHECK_WORDS.glareArea[lang]}</span>
              </div>
            )}
          </div>
        )}
        <div className="space-y-1">
          {failure.problems.reasons.map((r) => (
            <p key={r} className="text-sm text-destructive">{problemText(r, lang, type, failure.problems)}</p>
          ))}
        </div>
        {failure.canContinue && <p className="text-xs text-muted-foreground">{CHECK_WORDS.mayContinue[lang]}</p>}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button type="button" size="sm" onClick={openPicker}>{CHECK_WORDS.retake[lang]}</Button>
          {failure.canContinue && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => save(failure.file, failure.answer, storedCheck("unclear", failure.failed, failure.problems, failure.answer?.confidence))}
            >
              {CHECK_WORDS.useAnyway[lang]}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onDrop={handleDrop}
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragActive(false);
      }}
      className={`border-2 border-dashed rounded-lg p-4 text-center transition-colors ${
        dragActive
          ? "border-primary bg-primary/5"
          : "border-muted-foreground/25 hover:border-primary/50"
      }`}
    >
      {uploading || verifying ? (
        <div className="flex items-center justify-center gap-2">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          <span className="text-sm text-muted-foreground">
            {verifying ? "AI is verifying document..." : "Uploading..."}
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2">
            <Upload className="h-5 w-5 text-muted-foreground" />
            <span className="text-sm font-medium">
              {label} {required && <span className="text-destructive">*</span>}
            </span>
          </div>
          {helperText && (
            <p className="text-xs text-muted-foreground">{helperText}</p>
          )}
          {VERIFIABLE_DOCUMENT_TYPES.includes(documentType) && (
            <p className="text-xs text-primary flex items-center justify-center gap-1">
              <Shield className="h-3 w-3" />
              AI verification enabled
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openPicker}
          >
            Select File
          </Button>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, WebP, or PDF (max 10MB)
          </p>
        </div>
      )}
    </div>
  );
};
