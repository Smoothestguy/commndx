import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { DEFAULT_PREFS, activeChips, effectiveSort, readPrefs, savePrefs, serverFilters, type ApplicantListPrefs } from "@/lib/applicantSortFilter";

/** The applicants list's sort and filters, remembered for this signed-in user on this device (phone and desktop lists share it). */
export function useApplicantSortFilter(siteSelected: boolean) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [prefs, setPrefs] = useState<ApplicantListPrefs>(() => readPrefs(userId));
  useEffect(() => { setPrefs(readPrefs(userId)); }, [userId]);
  const update = useCallback((next: ApplicantListPrefs) => { setPrefs(next); savePrefs(userId, next); }, [userId]);
  const reset = useCallback(() => update(DEFAULT_PREFS), [update]);
  const sort = effectiveSort(prefs.sort, siteSelected);
  // A stable value while the choices stay the same, so the list is not asked for again on every render.
  const filterKey = JSON.stringify(serverFilters(prefs.filters));
  const options = useMemo(() => ({ filters: JSON.parse(filterKey) as Record<string, unknown>, sort }), [filterKey, sort]);
  const chips = useMemo(() => activeChips(prefs, siteSelected), [prefs, siteSelected]);
  return { prefs, update, reset, options, chips };
}
