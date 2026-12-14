# Staffing Map rebuild — paused (owner, Dec 14 2026)

Unused and unverified. Nothing here is imported by the app, built or tested.
The live Event map and Staffing Map are the published versions.

To resume (only when the owner asks):
- `OpsMap.tsx` → `src/components/maps/`, `StaffingMap.tsx` → `src/components/staffing/`,
  `useStaffingMapData.ts` → `src/hooks/`, `staffingMap.ts` and `staffingMap.test.js` → `src/lib/`
- `StaffingMapView.tsx` replaces `src/pages/StaffingMapView.tsx`
- `EventOverview.tsx` replaces `src/components/project-hub/EventOverview.tsx` (re-apply its EventMap change only if the file has changed since)
- delete `src/components/staffing/PersonnelApplicantMap.tsx`
- the same state is commit 4cc2ebf8
Still to do then: build check, all tests, browser check of both maps, after-timings, geocode backfill.
