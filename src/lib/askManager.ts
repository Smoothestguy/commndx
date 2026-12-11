import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { HireCancelledError } from "@/lib/hireMatch";

/** Shown whenever staff without an admin or manager role reach a decision action. */
export const ASK_MANAGER = "Ask a manager — only admins and managers can approve, reject, move people, send invites or share onboarding links.";

/** Stops the action quietly for callers (they treat it like a cancel); the person has already been told why. */
export class AskManagerError extends HireCancelledError {
  constructor() { super(); this.name = "AskManagerError"; this.message = ASK_MANAGER; }
}

/** Tells the person and stops. The database refuses these writes as well; this only makes the refusal readable. */
export function refuseAskManager(): never {
  toast.error(ASK_MANAGER);
  throw new AskManagerError();
}

/** Decisions (approve, reject, move, invite, onboarding links) are for admins and managers. Checked against the live role, before any write. */
export async function requireDecider(): Promise<void> {
  const { data: session } = await supabase.auth.getSession();
  const uid = session.session?.user?.id;
  if (!uid) refuseAskManager();
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", uid).in("role", ["admin", "manager"]).limit(1);
  if (error) throw error;
  if (!data?.length) refuseAskManager();
}

/** A decision write that changed no row was refused by the database rules (they answer with "nothing changed", not an error). */
export function requireSaved(rows: unknown[] | null | undefined): void {
  if (!rows?.length) refuseAskManager();
}

/** Server refusals for these actions (403 from a function, 42501 from the database) read as the same plain sentence. */
export function isRoleRefusal(e: unknown): boolean {
  const err = e as { code?: string; status?: number; context?: { status?: number }; message?: string } | null;
  return err?.code === "42501" || err?.status === 403 || err?.context?.status === 403 || /forbidden|not authorized|not allowed|ask a manager/i.test(String(err?.message ?? ""));
}
