import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { readDevices } from "@/lib/linkGate";
import { changedOnly, type DraftSaved, type DraftSecretKey, type DraftSignatureKey, type DraftSigned } from "@/lib/onboardingDraft";

export interface OnboardingDraft { step: number; answers: Record<string, unknown>; dob: string | null; saved: DraftSaved; signed: DraftSigned; saved_at: string }

/**
 * Onboarding progress kept on the server for this link. Loading and saving both need the phone-code device key, so a
 * forwarded link sees nothing. Sensitive values go up for encryption and only their last four digits come back.
 */
export function useOnboardingDraft(token: string | undefined, enabled: boolean) {
  const q = useQuery({
    queryKey: ["onboarding-draft", token], enabled: enabled && !!token, staleTime: Infinity, gcTime: 0, retry: 1, refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("onboarding_draft_get", { p_token: token, p_devices: readDevices() });
      if (error) throw error;
      return (data ?? null) as OnboardingDraft | null;
    },
  });
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saved, setSaved] = useState<DraftSaved>({});
  const [signed, setSigned] = useState<DraftSigned>({});
  const [failed, setFailed] = useState(false);
  const sentSecrets = useRef<Partial<Record<DraftSecretKey, string>>>({});
  const sentSignatures = useRef<Partial<Record<DraftSignatureKey, string>>>({});
  const lastPlain = useRef("");
  const queue = useRef<Promise<void>>(Promise.resolve());
  const stopped = useRef(false);

  useEffect(() => {
    if (!q.data) return;
    setSavedAt(q.data.saved_at); setSaved(q.data.saved ?? {}); setSigned(q.data.signed ?? {});
  }, [q.data]);

  /** Saves the plain answers; `secrets` and `signatures` are sent only when they changed since the last save. */
  const save = useCallback((step: number, answers: Record<string, unknown>, secrets: Partial<Record<DraftSecretKey, string>> = {}, signatures: Partial<Record<DraftSignatureKey, string>> = {}) => {
    if (!token || stopped.current) return queue.current;
    const secret = changedOnly(secrets, sentSecrets.current), sigs = changedOnly(signatures, sentSignatures.current);
    const plain = JSON.stringify([step, answers]);
    if (plain === lastPlain.current && !Object.keys(secret).length && !Object.keys(sigs).length) return queue.current;
    queue.current = queue.current.then(async () => {
      if (stopped.current) return;
      try {
        const { data, error } = await (supabase as any).rpc("onboarding_draft_save", { p_token: token, p_devices: readDevices(), p_step: step, p_answers: answers, p_secret: secret, p_signatures: sigs });
        const r = data as { ok?: boolean; saved_at?: string } | null;
        if (error || !r?.ok) { setFailed(true); return; }
        lastPlain.current = plain; Object.assign(sentSecrets.current, secret); Object.assign(sentSignatures.current, sigs);
        setFailed(false); setSavedAt(r.saved_at ?? new Date().toISOString());
        const last4: DraftSaved = {};
        for (const k of Object.keys(secret) as DraftSecretKey[]) if (k !== "dob") last4[k] = String(secret[k]).replace(/\D/g, "").slice(-4);
        if (Object.keys(last4).length) setSaved((p) => ({ ...p, ...last4 }));
        if (Object.keys(sigs).length) setSigned((p) => ({ ...p, ...Object.fromEntries(Object.keys(sigs).map((k) => [k, r.saved_at ?? new Date().toISOString()])) }));
      } catch { setFailed(true); }
    });
    return queue.current;
  }, [token]);

  /** Start over: removes the saved progress and stops further saves from this page. */
  const clear = useCallback(async () => {
    stopped.current = true;
    await queue.current.catch(() => {});
    const { data, error } = await (supabase as any).rpc("onboarding_draft_clear", { p_token: token, p_devices: readDevices() });
    if (error || !(data as { ok?: boolean } | null)?.ok) { stopped.current = false; return false; }
    return true;
  }, [token]);

  return { loaded: !enabled ? false : q.isFetched, draft: q.data ?? null, savedAt, saved, signed, failed, save, clear };
}
