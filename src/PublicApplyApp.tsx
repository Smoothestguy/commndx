// Slim shell for the public apply page only. Applicants on a phone should not download the staff app
// (auth, navigation, PDF tools) just to enter a phone number; any other path reloads into the full app.
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "@/components/ThemeProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { jobPostingByTokenQuery } from "@/integrations/supabase/hooks/usePublicApply";

const PublicApplicationForm = lazy(() => import("./pages/PublicApplicationForm"));
const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } } });

// Start loading the job while the form's code is still downloading, so the page fills in sooner on a phone.
const earlyToken = window.location.pathname.match(/^\/apply\/([^/]+)/)?.[1];
if (earlyToken) void queryClient.prefetchQuery(jobPostingByTokenQuery(decodeURIComponent(earlyToken)));

function LeaveToFullApp() {
  useEffect(() => { window.location.reload(); }, []);
  return null;
}

export default function PublicApplyApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <Suspense fallback={<div className="min-h-screen bg-background" />}>
              <Routes>
                <Route path="/apply/:token" element={<PublicApplicationForm />} />
                <Route path="*" element={<LeaveToFullApp />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
