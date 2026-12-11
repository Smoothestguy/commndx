import { Link } from "react-router-dom";
import { CheckCheck, ChevronRight, Clock, LogOut, MapPin, MessageSquare, Search, Settings, Tent, User, Users } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { badgeCount } from "@/lib/phoneApplications";

export const PHONE_MENU = [
  { label: "Locations", Icon: MapPin, to: "/locations" },
  { label: "Approvals", Icon: CheckCheck, to: "/approvals" },
  { label: "Time", Icon: Clock, to: "/time-tracking" },
  { label: "Workforce", Icon: Users, to: "/personnel" },
  { label: "Messages", Icon: MessageSquare, to: "/messages" },
  { label: "Event Manager", Icon: Tent, to: "/events" },
  { label: "Settings", Icon: Settings, to: "/settings" },
  { label: "Account", Icon: User, to: "/settings" },
] as const;

/** Manager phone menu: every section in one bottom sheet. */
export function PhoneMenuSheet({ open, onOpenChange, approvals, onSearch }: { open: boolean; onOpenChange: (open: boolean) => void; approvals?: number; onSearch: () => void }) {
  const { signOut } = useAuth();
  const close = () => onOpenChange(false);
  const row = "flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-sm active:bg-secondary";
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl pb-8">
        <SheetHeader><SheetTitle className="text-left">Menu</SheetTitle></SheetHeader>
        <nav aria-label="Menu" className="mt-2 divide-y">
          <button type="button" className={row} onClick={() => { close(); onSearch(); }}><Search className="h-4 w-4 text-muted-foreground" /><span className="flex-1 text-left">Search</span><ChevronRight className="h-4 w-4 text-muted-foreground" /></button>
          {PHONE_MENU.map((m) => (
            <Link key={m.label} to={m.to} onClick={close} className={row}>
              <m.Icon className="h-4 w-4 text-muted-foreground" /><span className="flex-1">{m.label}</span>
              {m.label === "Approvals" && !!approvals && <span className="rounded-full bg-destructive px-2 text-xs text-destructive-foreground">{badgeCount(approvals)}</span>}
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
          <Button variant="ghost" className={`${row} h-auto justify-start font-normal`} onClick={() => { close(); void signOut(); }}><LogOut className="h-4 w-4 text-muted-foreground" />Sign out</Button>
        </nav>
      </SheetContent>
    </Sheet>
  );
}
