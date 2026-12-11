import { LangSwitcher, usePublicLang } from "@/lib/publicLang";
import { AutoSpanish } from "@/lib/i18n/autoSpanish";
import { ReactNode, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { 
  Home, 
  Clock, 
  Briefcase, 
  Receipt, 
  Bell, 
  Settings, 
  LogOut,
  Menu,
  FileText,
  FolderOpen,
  Timer,
  Package,
  Landmark,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useCurrentPersonnel, usePersonnelNotifications } from "@/integrations/supabase/hooks/usePortal";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { PersonnelAvatar } from "@/components/personnel/PersonnelAvatar";
import { useIsMobile, useIsWideTablet } from "@/hooks/use-mobile";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";

const navItems = [
  { href: "/portal", label: "Dashboard", icon: Home },
  { href: "/portal/time-clock", label: "Time Clock", icon: Timer },
  { href: "/portal/hours", label: "My Hours", icon: Clock },
  { href: "/portal/projects", label: "My Projects", icon: Briefcase },
  { href: "/portal/assets", label: "My Assets", icon: Package },
  { href: "/portal/documents", label: "My Documents", icon: FolderOpen },
  { href: "/portal/reimbursements", label: "Reimbursements", icon: Receipt },
  { href: "/portal/tax-forms", label: "Tax Forms", icon: FileText },
  { href: "/portal/banking", label: "Banking", icon: Landmark },
  { href: "/portal/notifications", label: "Notifications", icon: Bell },
  { href: "/portal/settings", label: "Settings", icon: Settings },
];

interface PortalLayoutProps {
  children: ReactNode;
}

export function PortalLayout({ children }: PortalLayoutProps) {
  // The worker's language choice applies to the whole portal (page language attribute included).
  usePublicLang();
  const { signOut } = useAuth();
  const location = useLocation();
  const { data: personnel } = useCurrentPersonnel();
  const { data: notifications } = usePersonnelNotifications(personnel?.id);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const isMobile = useIsMobile();
  const isWideTablet = useIsWideTablet();
  
  const unreadCount = notifications?.filter(n => !n.is_read).length || 0;

  // On tablet, default to collapsed sidebar for more content space
  const isCollapsed = isWideTablet ? sidebarCollapsed : false;
  const sidebarWidth = isCollapsed ? "w-16" : "w-64";
  const mainMargin = isCollapsed ? "md:ml-16" : "md:ml-64";

  const NavContent = ({ collapsed = false }: { collapsed?: boolean }) => (
    <div className="flex flex-col h-full">
      <div className={cn("p-4 border-b", collapsed && "px-2")}>
        <div className={cn("flex items-center gap-3", collapsed && "justify-center")}>
          {personnel && (
            <PersonnelAvatar
              photoUrl={personnel.photo_url}
              firstName={personnel.first_name}
              lastName={personnel.last_name}
              size={collapsed ? "sm" : "md"}
            />
          )}
          {!collapsed && (
            <div className="min-w-0">
              <h2 className="font-semibold text-lg truncate">Personnel Portal</h2>
              {personnel && (
                <p className="text-sm text-muted-foreground truncate">
                  {personnel.first_name} {personnel.last_name}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      
      <nav className={cn("flex-1 p-4 space-y-1", collapsed && "px-2")}>
        <TooltipProvider delayDuration={0}>
          {navItems.map((item) => {
            const isActive = location.pathname === item.href;
            const Icon = item.icon;
            
            const linkContent = (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-md text-sm font-medium transition-colors min-h-[44px]",
                  collapsed ? "justify-center px-2 py-3" : "px-3 py-2",
                  isActive 
                    ? "bg-primary text-primary-foreground" 
                    : "hover:bg-muted"
                )}
              >
                <Icon className="h-5 w-5 flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate">{item.label}</span>
                    {item.href === "/portal/notifications" && unreadCount > 0 && (
                      <span className="ml-auto bg-destructive text-destructive-foreground text-xs px-2 py-0.5 rounded-full">
                        {unreadCount}
                      </span>
                    )}
                  </>
                )}
                {collapsed && item.href === "/portal/notifications" && unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-destructive text-destructive-foreground text-xs w-5 h-5 flex items-center justify-center rounded-full">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </Link>
            );

            if (collapsed) {
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger asChild>
                    <div className="relative">{linkContent}</div>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="font-medium">
                    {item.label}
                  </TooltipContent>
                </Tooltip>
              );
            }

            return linkContent;
          })}
        </TooltipProvider>
      </nav>
      
      <div className={cn("p-4 border-t", collapsed && "px-2")}>
        {!collapsed && <LangSwitcher inline className="mb-2" />}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button 
                variant="ghost" 
                size="icon"
                className="w-full min-h-[44px]"
                onClick={signOut}
              >
                <LogOut className="h-5 w-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">Sign Out</TooltipContent>
          </Tooltip>
        ) : (
          <Button 
            variant="ghost" 
            className="w-full justify-start gap-3 min-h-[44px]"
            onClick={signOut}
          >
            <LogOut className="h-5 w-5" />
            Sign Out
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <TooltipProvider>
      <AutoSpanish />
      <div className="min-h-screen bg-background">
        {/* Desktop/Tablet Sidebar */}
        {!isMobile && (
          <aside className={cn(
            "fixed inset-y-0 left-0 flex flex-col border-r bg-card transition-all duration-300 z-30",
            sidebarWidth
          )}>
            <NavContent collapsed={isCollapsed} />
            
            {/* Collapse toggle for tablets */}
            {isWideTablet && (
              <Button
                variant="ghost"
                size="icon"
                className="absolute -right-3 top-20 h-6 w-6 rounded-full border bg-card shadow-md"
                onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3 w-3" />
                ) : (
                  <ChevronLeft className="h-3 w-3" />
                )}
              </Button>
            )}
          </aside>
        )}
        
        {/* Mobile Header */}
        {isMobile && (
          <header className="sticky top-0 z-50 flex items-center justify-between p-4 border-b bg-card">
            <h2 className="font-semibold">Personnel Portal</h2>
            <LangSwitcher inline className="ml-auto mr-2" />
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="min-h-[44px] min-w-[44px]">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-72">
                <NavContent />
              </SheetContent>
            </Sheet>
          </header>
        )}
        
        {/* Main Content */}
        <main className={cn(
          "min-h-screen transition-all duration-300",
          !isMobile && mainMargin
        )}>
          <div className="p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
