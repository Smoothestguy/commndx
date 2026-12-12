import { RouteSkeleton } from "../RouteSkeleton";
import { ReactNode, useState, Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { TopNavBar } from "./TopNavBar";
import { TabsBar } from "../TabsBar";
import { RightPanel } from "./RightPanel";
import { MobileNavDrawer } from "../MobileNavDrawer";
import { BottomNav } from "../BottomNav";
import { BackgroundMediaLayer } from "../BackgroundMediaLayer";
import { AppSidebar } from "../AppSidebar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { DashboardDraftProvider } from "@/contexts/DashboardDraftContext";
import { useBackgroundMedia } from "../useBackgroundMedia";
import { useIsMobile } from "@/hooks/use-mobile";
import { useDashboardConfig } from "@/hooks/useDashboardConfig";
import { MessageBannerProvider } from "@/contexts/MessageBannerContext";
import { MessageBanner } from "@/components/messaging/MessageBanner";
import { useIncomingMessageListener } from "@/hooks/useIncomingMessageListener";
import { WorkspaceNavigationProvider } from '@/hooks/useAppTabs';
import { WorkspaceHeader } from '../WorkspaceHeader';
import { WorkspaceNavigationEffects } from '../WorkspaceNavigationEffects';

function IncomingMessageListenerMount() {
  useIncomingMessageListener();
  return null;
}

interface NetSuiteLayoutProps {
  children?: ReactNode;
}

export function NetSuiteLayout({ children }: NetSuiteLayoutProps) {
  const { shouldShowBackground } = useBackgroundMedia();
  const { activeTheme } = useDashboardConfig();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(true);
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const phoneHome = isMobile && pathname === '/';

  return (
    <WorkspaceNavigationProvider><SidebarProvider defaultOpen>
      <WorkspaceNavigationEffects />
      <DashboardDraftProvider>
        <MessageBannerProvider>
          <IncomingMessageListenerMount />
          <MessageBanner />
          <div className={cn("app-workspace min-h-screen flex flex-col w-full bg-background overflow-x-clip max-w-full",phoneHome&&"phone-surface")}>
            {!phoneHome&&<BackgroundMediaLayer />}

            <TopNavBar onMobileMenuToggle={() => setMobileMenuOpen(true)} />

            <MobileNavDrawer open={mobileMenuOpen} onOpenChange={setMobileMenuOpen} />

            <div className="flex flex-1 relative z-[1] w-full">
              {!isMobile && <AppSidebar />}

              <main
                className={cn(
                  "flex-1 flex flex-col overflow-x-clip min-w-0", // clip, not hidden: hidden makes <main> a scroll box and breaks sticky table headers
                  isMobile ? "min-h-[calc(100vh-7.5rem)]" : "min-h-[calc(100vh-3.5rem)]",
                  shouldShowBackground && "bg-transparent",
                )}
              >
                {!isMobile && <div className="bg-background"><TabsBar /></div>}
                <WorkspaceHeader />
                <Suspense fallback={<RouteSkeleton />}>{children ?? <Outlet />}</Suspense>
              </main>

              {!isMobile && (
                <RightPanel
                  collapsed={rightPanelCollapsed}
                  onToggleCollapse={() => setRightPanelCollapsed(!rightPanelCollapsed)}
                  backgroundColor={activeTheme?.rightSidebarBackground}
                  textColor={activeTheme?.rightSidebarTextColor}
                />
              )}
            </div>

            {isMobile && <BottomNav onMoreClick={() => setMobileMenuOpen(true)} />}
          </div>
        </MessageBannerProvider>
      </DashboardDraftProvider>
    </SidebarProvider></WorkspaceNavigationProvider>
  );
}

