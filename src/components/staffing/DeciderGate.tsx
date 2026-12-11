import type { ReactNode } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useUserRole } from "@/hooks/useUserRole";
import { ASK_MANAGER } from "@/lib/askManager";

/**
 * Wraps a dialog that sends invites or shares onboarding links. Admins and managers get the dialog;
 * anyone else who reaches it (a stale button, a deep link) gets one clear sentence instead. The server refuses these actions too.
 */
export function DeciderGate({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  const { isAdmin, isManager, loading } = useUserRole();
  if (loading || isAdmin || isManager) return <>{children}</>;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="ask-manager-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Ask a manager</AlertDialogTitle>
          <AlertDialogDescription>{ASK_MANAGER}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => onOpenChange(false)}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
