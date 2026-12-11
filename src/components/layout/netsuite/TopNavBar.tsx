import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { useLocation } from 'react-router-dom';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole } from "@/hooks/useUserRole";
import { cn } from "@/lib/utils";
import { Smartphone, Menu, User, LogOut, MessageCircle, MessageSquareText } from "lucide-react";
import { useTotalUnreadCount } from "@/integrations/supabase/hooks/useConversations";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { QuickCreateMenu } from "./QuickCreateMenu";
import { GlobalSearch } from "./GlobalSearch";
import { AdminNotificationBell } from "@/components/notifications/AdminNotificationBell";
import { SessionTimer } from "@/components/session/SessionTimer";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAIAssistant } from "@/contexts/AIAssistantContext";
import { useTheme } from "next-themes";
import { useDashboardConfig } from "@/hooks/useDashboardConfig";
import logo from "@/assets/logo.png";
import logoDark from "@/assets/logo-dark.png";

interface TopNavBarProps {
  onMobileMenuToggle?: () => void;
}

export function TopNavBar({ onMobileMenuToggle }: TopNavBarProps) {
  const { user, signOut } = useAuth();
  const { isAdmin, isManager, isUser } = useUserRole();
  const location = useLocation();
  const mobile = useIsMobile();
  const qc=useQueryClient();
  const fieldHome = isUser && location.pathname === '/';
  const { toggleOpen, messages } = useAIAssistant();
  const { resolvedTheme } = useTheme();
  const { activeTheme } = useDashboardConfig();
  const { data: unreadCount = 0 } = useTotalUnreadCount();
  
  // Check for unread messages (last message is from assistant)
  const hasUnread = messages.length > 0 && messages[messages.length - 1].role === "assistant";

  if(mobile&&location.pathname==='/')return <header className="h-20 flex items-center justify-between px-5"><Link to="/"><img src={logoDark} alt="Fairfield" className="w-24 h-9 object-contain"/></Link><div className="flex gap-2"><Button size="icon" variant="ghost" className="h-11 w-11" aria-label="Refresh Home" onClick={()=>void qc.invalidateQueries()}><RefreshCw className="h-5 w-5"/></Button><Button asChild size="icon" variant="ghost" className="h-11 w-11"><Link to={isAdmin||isManager?'/approvals':'/?mobile=signatures'} aria-label="Notifications"><Bell className="h-5 w-5"/></Link></Button></div></header>;
  return (
    <header className="tap-targets sticky top-0 z-50 h-12 bg-header border-b border-border">
      <div className="flex items-center justify-between h-full px-3">
        {/* Left Section: Mobile Menu + Logo + Navigation */}
        <div className="flex items-center gap-2">
          {/* Mobile hamburger menu */}
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden text-header-foreground hover:bg-black/10 dark:hover:bg-white/10 h-8 w-8"
            aria-label="Open navigation"
            onClick={onMobileMenuToggle}
          >
            <Menu className="h-4 w-4" />
          </Button>

          {/* Logo */}
          <Link to="/" className="flex items-center">
            <img
              src={resolvedTheme === "light" ? logoDark : logo}
              alt="Fairfield"
              className="h-6 w-auto object-contain"
            />
          </Link>

          {/* Sidebar collapse trigger - Desktop only */}
          <SidebarTrigger className="hidden lg:inline-flex text-header-foreground hover:bg-black/10 dark:hover:bg-white/10 h-8 w-8" />
        </div>

        {/* Right Section: Session + Actions + User */}
        <div className="flex items-center gap-1">
          {(!mobile || !isUser) && (isAdmin || isManager || isUser) && <Button asChild size="icon" variant="ghost" className="lg:hidden h-8 w-8 text-header-foreground" title="Field Mode"><Link to="/field" aria-label="Field Mode"><Smartphone className="h-4 w-4"/></Link></Button>}
          {/* Messages Icon - iPhone style */}
          <Link to="/messages">
            <Button
              variant="ghost"
              size="icon"
              className="relative text-header-foreground hover:bg-black/10 dark:hover:bg-white/10 h-8 w-8"
            >
              <MessageSquareText className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4 w-4 bg-destructive text-destructive-foreground text-[10px] rounded-full flex items-center justify-center animate-pulse font-medium">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Button>
          </Link>

          {/* AI Assistant Toggle (admins and managers) */}
          {(isAdmin || isManager) && <Button
            variant="ghost"
            size="icon"
            onClick={toggleOpen}
            title="AI Assistant"
            aria-label="AI Assistant"
            className="relative text-header-foreground hover:bg-black/10 dark:hover:bg-white/10 h-8 w-8"
          >
            <MessageCircle className="h-4 w-4" />
            {hasUnread && (
              <span className="absolute top-1 right-1 h-2 w-2 bg-green-500 rounded-full animate-pulse" />
            )}
          </Button>}

          {/* Divider */}
          <div className="h-5 w-px bg-black/20 dark:bg-white/20 mx-1 hidden sm:block" />

          {/* Session Timer */}
          <div className={fieldHome ? 'hidden' : 'hidden sm:block'}>
            <SessionTimer />
          </div>

          {/* Divider */}
          <div className="h-5 w-px bg-black/20 dark:bg-white/20 mx-1 hidden md:block" />

          {/* Global Search */}
          {!fieldHome && !mobile && <GlobalSearch />}

          {/* Quick Create Button */}
          {!fieldHome && !mobile && <QuickCreateMenu />}

          {/* Divider */}
          <div className="h-5 w-px bg-black/20 dark:bg-white/20 mx-1" />

          {/* Notifications */}
          {(isAdmin || isManager) && <AdminNotificationBell />}

          {/* Theme toggle */}
          <ThemeToggle />

          {/* User Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="text-header-foreground hover:bg-black/10 dark:hover:bg-white/10 h-8 w-8"
              >
                <User className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5">
                <p className="text-sm font-medium truncate">{user?.email}</p>
                <p className="text-xs text-muted-foreground">
                  {isAdmin ? "Administrator" : isManager ? "Manager" : "User"}
                </p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/settings">Settings</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link to="/activity-history">Activity History</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut} className="text-destructive">
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
