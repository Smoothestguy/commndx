// Day crew / night crew on a site roster: one set of labels, order and counts for every list that splits by shift.
export type ShiftKey = "day" | "night";
export type CrewKey = ShiftKey | "unset";
export type CrewFilter = CrewKey | "all";
export type ShiftTimes = { key: ShiftKey; start: string; end: string };

export const CREW_LABEL: Record<CrewKey, string> = { unset: "Shift not set", day: "Day shift", night: "Night shift" };
export const CREW_SHORT: Record<CrewKey, string> = { unset: "Not set", day: "Day", night: "Night" };

/** The crew a roster entry belongs to; anything that is not day or night counts as not set. */
export const crewOf = (choice?: string | null): CrewKey => (choice === "day" || choice === "night" ? choice : "unset");
export const inCrew = (choice: string | null | undefined, filter: CrewFilter) => filter === "all" || crewOf(choice) === filter;

const mil = (t: string) => String(t).slice(0, 5).replace(":", "");
/** "Day 0700–1900" / "Night 1900–0700": the site's own shift times, military style. */
export const shiftLabel = (s: ShiftTimes) => `${s.key === "day" ? "Day" : "Night"} ${mil(s.start)}–${mil(s.end)}`;

export function crewCounts<T>(items: T[], choice: (x: T) => string | null | undefined): Record<CrewKey, number> {
  const n: Record<CrewKey, number> = { unset: 0, day: 0, night: 0 };
  for (const x of items) n[crewOf(choice(x))]++;
  return n;
}

/**
 * Roster groups in display order. "Shift not set" comes first until it is empty (then it is gone); Day always shows;
 * Night shows when the site has night shift times or someone is already on nights.
 */
export function crewGroups<T>(items: T[], choice: (x: T) => string | null | undefined, hasNight: boolean) {
  const by: Record<CrewKey, T[]> = { unset: [], day: [], night: [] };
  for (const x of items) by[crewOf(choice(x))].push(x);
  return (["unset", "day", "night"] as CrewKey[])
    .filter((k) => (k === "unset" ? by.unset.length > 0 : k === "night" ? hasNight || by.night.length > 0 : true))
    .map((key) => ({ key, label: CREW_LABEL[key], items: by[key] }));
}

/** Order inside a day list: day crew, night crew, then people with no shift. */
export const CREW_RANK: Record<CrewKey, number> = { day: 0, night: 1, unset: 2 };
