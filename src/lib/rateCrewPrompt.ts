/** App-wide "Rate this crew" prompt. `auto` requests stay silent when nobody is left to rate. */
export type RateCrewRequest = { projectId: string; projectName?: string | null; personnelIds?: string[]; auto?: boolean };

let listener: ((r: RateCrewRequest) => void) | null = null;

export function requestRateCrew(r: RateCrewRequest) {
  if (r.projectId) listener?.(r);
}
export function subscribeRateCrew(fn: (r: RateCrewRequest) => void) {
  listener = fn;
  return () => { if (listener === fn) listener = null; };
}
