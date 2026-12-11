import { lazy } from "react";
import { useParams } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { PhoneApplications } from "@/components/staffing/PhoneApplications";

// The full recruiting screens download every application; phones never load their code or their data.
const DesktopApplications = lazy(() => import("@/pages/StaffingApplications"));
const DesktopPostingEntries = lazy(() => import("@/pages/JobPostingEntries"));

/** /staffing/applications: light paged list on a phone, the recruiting center on wider screens. */
export function ApplicantsEntry() {
  return useIsMobile() ? <PhoneApplications /> : <DesktopApplications />;
}

/** /staffing/applications/posting/:postingId: on a phone, the light list filtered to that posting. */
export function PostingEntry() {
  const { postingId } = useParams<{ postingId: string }>();
  return useIsMobile() ? <PhoneApplications postingId={postingId} /> : <DesktopPostingEntries />;
}
