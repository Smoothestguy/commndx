import { PageLayout } from "@/components/layout/PageLayout";
import { StaffingMap } from "@/components/staffing/StaffingMap";
import { useUserRole } from "@/hooks/useUserRole";

export default function StaffingMapView() {
  const { isAdmin, isManager } = useUserRole();
  return (
    <PageLayout title="Personnel & Applicant Map" description="Job sites, crews on site now, and where personnel and applicants live">
      <StaffingMap canManage={isAdmin || isManager} />
    </PageLayout>
  );
}
