import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FinishProfileCard } from "@/components/profile/FinishProfileCard";
import type { ApplyLang } from "@/lib/applyPage";
import { PROFILE_TEXT, cleanProfilePatch, missingRequired, patchHasAnswers, type GapKey, type ProfilePatch } from "@/lib/profileGaps";
import { fetchProfileGaps, profilePhotoUploader, saveProfileGaps, type ProfileAuth } from "@/lib/profileUpdateApi";

interface Props {
  auth: ProfileAuth;
  /** Cache key part: the token, or the signed-in user's id. */
  cacheKey: string;
  lang: ApplyLang;
  /** Portal: "Not now" hides the card for this session only; it returns until the profile is complete. */
  dismissKey?: string;
  className?: string;
  onLoaded?: (info: { first_name: string; open: number }) => void;
}

/** Self-saving "Finish your profile" card for pages where the person is already identified by a link or a session. */
export function FinishProfilePanel({ auth, cacheKey, lang, dismissKey, className, onLoaded }: Props) {
  const t = PROFILE_TEXT[lang];
  const qc = useQueryClient();
  const key = ["profile-gaps", cacheKey];
  const [patch, setPatch] = useState<ProfilePatch>({});
  const [invalid, setInvalid] = useState<GapKey[]>([]);
  const [uploading, setUploading] = useState(false);
  const [savedOnce, setSavedOnce] = useState(false);
  const [dismissed, setDismissed] = useState(() => { try { return !!dismissKey && sessionStorage.getItem(dismissKey) === "1"; } catch { return false; } });
  const q = useQuery({
    queryKey: key, retry: false, staleTime: 60_000,
    queryFn: async () => { const r = await fetchProfileGaps(auth); onLoaded?.({ first_name: r.first_name, open: r.gaps.length }); return r; },
  });
  const save = useMutation({
    mutationFn: () => saveProfileGaps(auth, cleanProfilePatch({ ...patch, language: lang })),
    onSuccess: (r) => {
      const failed = (r.errors ?? []).filter((e): e is GapKey => e === "email" || e === "zip");
      setInvalid(failed);
      setSavedOnce(failed.length === 0);
      setPatch((p) => (failed.includes("email") ? { email: p.email } : {}));
      qc.setQueryData(key, (old: typeof q.data) => (old ? { ...old, gaps: r.gaps } : old));
    },
  });
  if (q.isLoading || q.isError || !q.data) return null;
  const gaps = q.data.gaps;
  if (!gaps.length) {
    return savedOnce ? <p role="status" className={`flex items-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 p-3 text-sm font-medium ${className ?? ""}`} data-testid="finish-profile-done"><CheckCircle2 className="h-4 w-4 shrink-0" />{t.allDone}</p> : null;
  }
  if (dismissed) return null;
  const submit = () => {
    const missing = missingRequired(gaps, patch);
    setInvalid(missing);
    setSavedOnce(false);
    if (missing.length) return;
    save.mutate();
  };
  return (
    <div className={`space-y-3 ${className ?? ""}`} data-testid="finish-profile-panel">
      <FinishProfileCard gaps={gaps} lang={lang} value={patch} onChange={(p) => { setPatch(p); setSavedOnce(false); }} invalid={invalid} upload={profilePhotoUploader(auth)} onUploadingChange={setUploading} />
      {invalid.length > 0 && !invalid.every((k) => k === "email" || k === "zip") && <p role="alert" className="text-sm font-medium text-destructive">{t.errRequired}</p>}
      {save.isError && <p role="alert" className="text-sm font-medium text-destructive">{t.errSave}</p>}
      {savedOnce && <p role="status" className="text-sm font-medium text-emerald-500" data-testid="finish-profile-saved">{t.saved}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="lg" className="h-12 flex-1 text-base font-semibold" disabled={save.isPending || uploading || !patchHasAnswers(patch)} onClick={submit} data-testid="finish-profile-save">
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{save.isPending ? t.saving : t.save}
        </Button>
        {dismissKey && (
          <Button type="button" size="lg" variant="ghost" className="h-12" onClick={() => { try { sessionStorage.setItem(dismissKey, "1"); } catch { /* storage unavailable */ } setDismissed(true); }} data-testid="finish-profile-later">{t.later}</Button>
        )}
      </div>
    </div>
  );
}
