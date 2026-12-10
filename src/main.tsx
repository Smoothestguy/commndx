import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import { ErrorBoundary } from "./components/ErrorBoundary";
import "./index.css";

// /apply/<token> gets a slim shell (see PublicApplyApp); everything else loads the full app.
const isPublicApply = /^\/apply\/[^/]+\/?$/.test(window.location.pathname);
// Fetch the form's code in parallel with the slim shell instead of after it.
if (isPublicApply) void import("./pages/PublicApplicationForm");
const Root = lazy(() => (isPublicApply ? import("./PublicApplyApp") : import("./App.tsx")));

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <HelmetProvider>
      <Suspense fallback={null}>
        <Root />
      </Suspense>
    </HelmetProvider>
  </ErrorBoundary>
);
