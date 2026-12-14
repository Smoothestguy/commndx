import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, Clock, Coffee, ExternalLink, Loader2, MapPin, MessageSquare, RefreshCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OpsMap, type OpsMapSite } from "@/components/maps/OpsMap";
import { PersonnelAvatar } from "@/components/personnel/PersonnelAvatar";
import { RatingStars } from "@/components/workforce/RatingDialog";
import { WorkforceInviteDialog } from "@/components/workforce/WorkforceInviteDialog";
import { TextSelectedDialog } from "@/components/workforce/TextSelectedDialog";
import { useCapabilityCategories, useWorkforcePool } from "@/integrations/supabase/hooks/useWorkforce";
import { useMapOnSite, useMapPeople, useMapSites } from "@/hooks/useStaffingMapData";
import { usePersonKinds } from "@/lib/personKind";
import { availabilityView } from "@/lib/availability";
import { formatApplicantLocation } from "@/lib/applicantLocation";
import { useApplicantLocations } from "@/hooks/useZipLookup";
import { locationHref } from "@/lib/navigationState";
import { cn } from "@/lib/utils";
import {
  ALL_LAYERS, CLUSTER, KIND_COLOR, LAYER_LABEL, RADIUS_CHOICES, nearbyWorkers, onSiteNow, peopleFeatures, pointOf, positionCounts, projectScope, staleness,
  type LayerKey, type Layers, type MapApplicant, type MapPerson, type MapSite, type NearbyRow, type OnSitePerson,
} from "@/lib/staffingMap";

const ALL = "all";
const LIST_STEP = 50;
const ago = (iso: string | null) => {
  if (!iso) return "N/A";
  const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  return m < 1 ? "Just now" : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`;
};
const duration = (iso: string) => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000)); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
const clock = (iso: string | number) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className="text-muted-foreground">{label}</span><div className="font-medium">{children}</div></div>;
}

function OnSiteDetails({ row, person }: { row: OnSitePerson; person?: MapPerson }) {
  const src = row.position?.source;
  const fresh = src === "gps" ? staleness(row.last_location_check_at) : null;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <PersonnelAvatar photoUrl={person?.photo_url} firstName={person?.first_name ?? row.name} lastName={person?.last_name ?? ""} size="lg" enableLightbox />
        <div>
          <h3 className="text-lg font-semibold">{row.name}</h3>
          {row.is_on_lunch ? <Badge variant="secondary"><Coffee className="mr-1 h-3 w-3" />On lunch</Badge> : <Badge className="bg-green-600 hover:bg-green-600"><Activity className="mr-1 h-3 w-3" />On site now</Badge>}
        </div>
      </div>
      <div className="space-y-3 text-sm">
        <div className={cn("rounded-lg border p-3", fresh === "very-stale" && "border-destructive/40", fresh === "stale" && "border-amber-500/40")}>
          <p className="flex items-center gap-2 font-medium">{fresh === "very-stale" || fresh === "stale" ? <AlertTriangle className="h-4 w-4" /> : <Clock className="h-4 w-4" />}
            {src === "gps" ? (fresh === "fresh" ? "Live position" : fresh === "stale" ? "Position is ageing" : "Old position") : src === "clock_in" ? "Position when they clocked in" : src === "site" ? "Shown at their job site" : "No position"}
          </p>
          <p className="text-xs text-muted-foreground">
            {src === "gps" ? `Last GPS update: ${ago(row.last_location_check_at)}` : src === "site" ? "No GPS for this shift, so they are drawn on the site." : src === "clock_in" ? "No GPS update since clock-in." : "The site has no map position yet."}
          </p>
        </div>
        {row.location_name && <Row label="Site:">{row.location_id && row.project_id ? <Link className="text-primary hover:underline" to={locationHref(row.project_id, row.location_id)}>{row.location_name}</Link> : row.location_name}</Row>}
        {row.project_name && <Row label="Project:">{row.project_name}</Row>}
        <Row label="Clocked in:">{clock(row.since)} <span className="ml-1 font-normal text-muted-foreground">({duration(row.since)})</span></Row>
        {person?.email && <Row label="Email:">{person.email}</Row>}
        {person?.phone && <Row label="Phone:">{person.phone}</Row>}
        <Button asChild variant="outline" size="sm" className="w-full gap-2"><Link to={`/personnel/${row.personnel_id}`}><ExternalLink className="h-4 w-4" />View Full Profile</Link></Button>
      </div>
    </div>
  );
}

function HomeDetails({ person, kind, place }: { person: MapPerson | MapApplicant; kind: "personnel" | "applicant"; place: string | null }) {
  const at = pointOf(person.home_lat, person.home_lng);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <PersonnelAvatar photoUrl={person.photo_url} firstName={person.first_name} lastName={person.last_name} size="lg" enableLightbox />
        <div>
          <h3 className="text-lg font-semibold">{person.first_name} {person.last_name}</h3>
          <div className="flex items-center gap-2"><Badge variant={kind === "personnel" ? "default" : "secondary"}>{kind === "personnel" ? "Personnel" : "Applicant"}</Badge><Badge variant="outline">{(person.status ?? "").replace(/_/g, " ")}</Badge></div>
        </div>
      </div>
      <div className="space-y-3 text-sm">
        {person.email && <Row label="Email:">{person.email}</Row>}
        {person.phone && <Row label="Phone:">{person.phone}</Row>}
        {place && <Row label="Home Address:"><span className="whitespace-pre-line">{place}</span></Row>}
        {at && <Row label="Home Coordinates:"><span className="font-mono text-xs">{at.lat.toFixed(6)}, {at.lng.toFixed(6)}</span></Row>}
        {person.geocoded_at && <Row label="Geocoded:"><span className="text-xs">{new Date(person.geocoded_at).toLocaleDateString()}{person.geocode_source ? ` (${person.geocode_source})` : ""}</span></Row>}
        <Button asChild variant="outline" size="sm" className="w-full gap-2">
          <Link to={kind === "personnel" ? `/personnel/${person.id}` : "/staffing/applicants"}><ExternalLink className="h-4 w-4" />{kind === "personnel" ? "View Full Profile" : "Open Applicant Pool"}</Link>
        </Button>
      </div>
    </div>
  );
}

/** Who lives near a job site. Mounted only while a site is open, so its look-ups are asked only then. */
function NearbyPanel({ site, personnel, applicants, onSite, canMessage, onPick }: {
  site: MapSite; personnel: MapPerson[]; applicants: MapApplicant[]; onSite: OnSitePerson[]; canMessage: boolean; onPick: (key: string) => void;
}) {
  const [miles, setMiles] = useState<number>(50);
  const [craft, setCraft] = useState<string>(ALL);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState(LIST_STEP);
  const [dialog, setDialog] = useState<"text" | "invite" | null>(null);
  const categories = useCapabilityCategories().data ?? [];
  const pool = useWorkforcePool();
  const kinds = usePersonKinds().data;
  const at = pointOf(site.lat, site.lng);

  const poolById = useMemo(() => new Map((pool.data ?? []).map((a) => [a.id, a])), [pool.data]);
  const crafts = useMemo(() => new Map((pool.data ?? []).map((a) => [a.id, new Set(a.tags.map((t) => t.category_id))])), [pool.data]);
  const rows = useMemo(() => (at ? nearbyWorkers(at, miles, personnel, applicants, { craft: craft === ALL ? null : craft, craftsByApplicant: crafts }) : []), [at?.lat, at?.lng, miles, personnel, applicants, craft, crafts]); // eslint-disable-line react-hooks/exhaustive-deps
  const crew = onSite.filter((o) => o.location_id === site.id);

  /** Why a person cannot be texted or invited from here; empty when they can. */
  const blocked = (r: NearbyRow): string => {
    if (r.kind === "personnel") {
      const k = kinds?.[r.id]?.kind;
      if (k && k !== "contract") return k === "agency" ? "Subcontractor worker" : k === "customer" ? "Customer personnel" : "Office staff";
      if (!r.applicantId) return "No applicant record";
    }
    if (!pool.data) return "Loading…";
    return r.applicantId && poolById.has(r.applicantId) ? "" : "No applicant record";
  };
  const selectable = rows.filter((r) => !blocked(r));
  const picked = selectable.filter((r) => checked.has(r.key));
  const pickedApplicants = useMemo(() => picked.map((r) => poolById.get(r.applicantId as string)!).filter(Boolean), [picked, poolById]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (key: string, on: boolean) => setChecked((c) => { const n = new Set(c); if (on) n.add(key); else n.delete(key); return n; });
  const allOn = selectable.length > 0 && picked.length === selectable.length;

  return (
    <div className="space-y-3 text-sm" data-testid="nearby-panel">
      <div>
        <h3 className="text-lg font-semibold leading-tight">{site.name}</h3>
        <p className="text-xs text-muted-foreground">{[site.project_name, site.status.replace(/_/g, " ")].filter(Boolean).join(" · ")}</p>
        <Link className="inline-flex items-center gap-1 text-primary hover:underline" to={locationHref(site.project_id, site.id)}>Open location <ExternalLink className="h-3.5 w-3.5" /></Link>
      </div>
      {crew.length > 0 && (
        <div>
          <p className="mb-1 font-medium">On site now ({crew.length})</p>
          <ul className="space-y-0.5">{crew.map((o) => <li key={o.key}><button className="text-left text-primary hover:underline" onClick={() => onPick(o.key)}>{o.name}</button> <span className="text-xs text-muted-foreground">since {clock(o.since)}</span></li>)}</ul>
        </div>
      )}
      <div className="space-y-2 border-t pt-3">
        <p className="font-medium">Nearby workers ({rows.length})</p>
        <div className="grid grid-cols-2 gap-2">
          <Select value={String(miles)} onValueChange={(v) => { setMiles(Number(v)); setShown(LIST_STEP); }}>
            <SelectTrigger aria-label="Distance"><SelectValue /></SelectTrigger>
            <SelectContent>{RADIUS_CHOICES.map((m) => <SelectItem key={m} value={String(m)}>Within {m} mi</SelectItem>)}</SelectContent>
          </Select>
          <Select value={craft} onValueChange={(v) => { setCraft(v); setShown(LIST_STEP); }}>
            <SelectTrigger aria-label="Craft"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All crafts</SelectItem>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        {craft !== ALL && pool.isLoading && <p className="text-xs text-muted-foreground">Loading crafts…</p>}
        {pool.isError && <p role="alert" className="text-xs text-destructive">Crafts and text consent could not be loaded. <button className="underline" onClick={() => pool.refetch()}>Try again</button></p>}
        {canMessage && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs"><Checkbox checked={allOn} disabled={!selectable.length} onCheckedChange={(v) => setChecked(v ? new Set(selectable.map((r) => r.key)) : new Set())} aria-label="Select all" />All</label>
            <Button size="sm" variant="outline" disabled={!picked.length} onClick={() => setDialog("text")}><MessageSquare className="mr-1 h-3.5 w-3.5" />Text{picked.length ? ` (${picked.length})` : ""}</Button>
            <Button size="sm" variant="outline" disabled={!picked.length} onClick={() => setDialog("invite")}><Send className="mr-1 h-3.5 w-3.5" />Invite to posting{picked.length ? ` (${picked.length})` : ""}</Button>
          </div>
        )}
        {!at ? <p className="text-muted-foreground">This site has no map position yet.</p>
          : rows.length === 0 ? <p className="text-muted-foreground">Nobody within {miles} miles{craft !== ALL ? " with that craft" : ""}.</p>
          : (
            <ul className="divide-y">
              {rows.slice(0, shown).map((r) => {
                const why = blocked(r);
                const av = availabilityView(r);
                return (
                  <li key={r.key} className="flex items-center gap-2 py-1.5">
                    {canMessage && <Checkbox checked={checked.has(r.key) && !why} disabled={!!why} onCheckedChange={(v) => toggle(r.key, !!v)} aria-label={`Select ${r.first_name} ${r.last_name}`} />}
                    <PersonnelAvatar photoUrl={r.photo_url} firstName={r.first_name} lastName={r.last_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <button className="block max-w-full truncate text-left font-medium hover:underline" onClick={() => onPick(r.key)}>{r.first_name} {r.last_name}</button>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        <span>{r.kind === "personnel" ? "Personnel" : "Applicant"}</span>
                        <span className={cn(av.stale && "opacity-60")}>{av.label}{av.detail ? ` ${av.detail}` : ""}</span>
                        {r.kind === "personnel" && <RatingStars value={r.rating} />}
                        {canMessage && why && why !== "Loading…" && <span>· {why}</span>}
                      </p>
                    </div>
                    <span className="shrink-0 tabular-nums text-xs">{r.miles < 10 ? r.miles.toFixed(1) : Math.round(r.miles)} mi</span>
                  </li>
                );
              })}
            </ul>
          )}
        {rows.length > shown && <Button variant="ghost" size="sm" className="w-full" onClick={() => setShown((n) => n + LIST_STEP)}>Show more ({rows.length - shown})</Button>}
      </div>
      <TextSelectedDialog open={dialog === "text"} onOpenChange={(o) => !o && setDialog(null)} applicants={pickedApplicants} />
      <WorkforceInviteDialog open={dialog === "invite"} onOpenChange={(o) => !o && setDialog(null)} applicants={pickedApplicants} defaultPostingId={null} />
    </div>
  );
}

export function StaffingMap({ canManage = false }: { canManage?: boolean }) {
  const qc = useQueryClient();
  const sitesQ = useMapSites(), peopleQ = useMapPeople(), onSiteQ = useMapOnSite();
  const [layers, setLayers] = useState<Layers>(ALL_LAYERS);
  const [projectId, setProjectId] = useState<string>(ALL);
  const [selected, setSelected] = useState<{ type: "site" | "person"; key: string } | null>(null);
  const [focus, setFocus] = useState<{ lng: number; lat: number; zoom?: number; at: number } | null>(null);
  const [backfilling, setBackfilling] = useState(false);
  const project = projectId === ALL ? null : projectId;

  const sites = sitesQ.data ?? [];
  const personnel = peopleQ.data?.personnel ?? [];
  const applicants = peopleQ.data?.applicants ?? [];
  const resolveLocation = useApplicantLocations(applicants as never);
  const names = useMemo(() => Object.fromEntries(personnel.map((p) => [p.id, `${p.first_name} ${p.last_name}`.trim()])), [personnel]);
  const onSite = useMemo(() => onSiteNow(onSiteQ.data?.entries ?? [], onSiteQ.data?.stays ?? [], sites, names, onSiteQ.data?.assignedSite ?? {}), [onSiteQ.data, sites, names]);
  const scope = useMemo(() => projectScope(project, sites), [project, sites]);
  const pins: OpsMapSite[] = useMemo(() => (layers.sites ? scope.sites : []).flatMap((s) => { const p = pointOf(s.lat, s.lng); return p ? [{ id: s.id, name: s.name, status: s.status, lat: p.lat, lng: p.lng, href: locationHref(s.project_id, s.id) }] : []; }), [layers.sites, scope]);
  const people = useMemo(() => peopleFeatures(layers, { onSite, personnel, applicants }, project, sites), [layers, onSite, personnel, applicants, project, sites]);
  const projects = useMemo(() => [...new Map(sites.map((s) => [s.project_id, s.project_name || "Unnamed project"])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [sites]);

  const shownOnSite = project ? onSite.filter((o) => o.project_id === project) : onSite;
  const count = (kind: string) => people.features.filter((f) => f.properties.kind === kind).length;
  const layerCount: Record<LayerKey, number> = { sites: pins.length, onsite: layers.onsite ? shownOnSite.length : 0, personnel: count("personnel"), applicants: count("applicant") };
  const pCounts = useMemo(() => positionCounts(personnel), [personnel]);
  const aCounts = useMemo(() => positionCounts(applicants), [applicants]);
  const unplacedOnSite = shownOnSite.filter((o) => !o.position).length;
  const sitesNoPosition = scope.sites.filter((s) => !pointOf(s.lat, s.lng)).length;

  // Frame everything once the first data is in, and again whenever the project changes.
  const fitPoints = useMemo(() => {
    const sitePts = scope.sites.flatMap((s) => { const p = pointOf(s.lat, s.lng); return p ? [[p.lng, p.lat] as [number, number]] : []; });
    if (project) return sitePts;
    return [...sitePts, ...people.features.map((f) => f.geometry.coordinates)];
  }, [scope, project, people]);
  const loaded = !!sitesQ.data && !!peopleQ.data;
  const fitKey = loaded ? `fit:${projectId}` : "wait";

  const openSite = (id: string) => { setSelected({ type: "site", key: id }); const s = sites.find((x) => x.id === id); const p = s && pointOf(s.lat, s.lng); if (p) setFocus({ lng: p.lng, lat: p.lat, zoom: 8, at: Date.now() }); };
  const openPerson = (key: string) => {
    setSelected({ type: "person", key });
    const [kind, id] = key.split(":");
    const row = kind === "onsite" ? onSite.find((o) => o.key === key)?.position : kind === "personnel" ? personnel.find((p) => p.id === id) && pointOf(personnel.find((p) => p.id === id)!.home_lat, personnel.find((p) => p.id === id)!.home_lng) : applicants.find((a) => a.id === id) && pointOf(applicants.find((a) => a.id === id)!.home_lat, applicants.find((a) => a.id === id)!.home_lng);
    if (row) setFocus({ lng: row.lng, lat: row.lat, zoom: 10, at: Date.now() });
  };

  const backfill = async () => {
    setBackfilling(true);
    toast.info("Looking up missing map positions…");
    try {
      const { data, error } = await supabase.functions.invoke("run-geocode-backfill");
      if (error) { toast.error("Backfill failed: " + error.message); return; }
      if (data?.ok && data.summary) toast.success(`Backfill complete: ${data.summary.totalSuccess} placed, ${data.summary.totalFailed} not found, ${data.summary.totalSkipped} without an address`);
      else if (data?.error) toast.error("Backfill error: " + data.error);
      await qc.invalidateQueries({ queryKey: ["staffing-map", "people"] });
    } catch { toast.error("The backfill could not be run."); }
    finally { setBackfilling(false); }
  };

  const selectedSite = selected?.type === "site" ? sites.find((s) => s.id === selected.key) : undefined;
  const details = () => {
    if (selectedSite) return <NearbyPanel key={selectedSite.id} site={selectedSite} personnel={personnel} applicants={applicants} onSite={onSite} canMessage={canManage} onPick={openPerson} />;
    if (selected?.type === "person") {
      const [kind, id] = selected.key.split(":");
      if (kind === "onsite") { const row = onSite.find((o) => o.key === selected.key); if (row) return <OnSiteDetails row={row} person={personnel.find((p) => p.id === row.personnel_id)} />; }
      if (kind === "personnel") { const p = personnel.find((x) => x.id === id); if (p) return <HomeDetails person={p} kind="personnel" place={[p.address, [p.city, p.state].filter(Boolean).join(", "), p.zip].filter(Boolean).join("\n") || null} />; }
      if (kind === "applicant") { const a = applicants.find((x) => x.id === id); if (a) return <HomeDetails person={a} kind="applicant" place={[a.address, formatApplicantLocation(resolveLocation(a as never))].filter(Boolean).join("\n") || null} />; }
    }
    return <div className="py-8 text-center text-muted-foreground"><MapPin className="mx-auto mb-2 h-12 w-12 opacity-50" /><p>Click a job site to see nearby workers, or a dot to see that person.</p></div>;
  };
  const failed = [sitesQ, peopleQ, onSiteQ].filter((q) => q.isError);

  return (
    <div className="flex h-[calc(100vh-12rem)] flex-col gap-4 lg:flex-row">
      <div className="relative min-h-[320px] flex-1 overflow-hidden rounded-lg border">
        <OpsMap sites={pins} people={people} peopleColors={KIND_COLOR} cluster={CLUSTER} className="absolute inset-0" ariaLabel="Staffing map" center={[-98.5795, 39.8283]} zoom={4}
          fitPoints={fitPoints} fitKey={fitKey} fitMaxZoom={10} onSiteClick={openSite} onPersonClick={openPerson} focus={focus} />

        <div className="absolute left-3 right-14 top-3 z-10 flex flex-wrap items-center gap-2">
          {(Object.keys(LAYER_LABEL) as LayerKey[]).map((k) => (
            <Button key={k} size="sm" variant={layers[k] ? "default" : "outline"} aria-pressed={layers[k]} className={cn("h-8 rounded-full", !layers[k] && "bg-background/95")} onClick={() => setLayers((l) => ({ ...l, [k]: !l[k] }))}>
              {LAYER_LABEL[k]} ({layerCount[k]})
            </Button>
          ))}
          <Select value={projectId} onValueChange={(v) => { setProjectId(v); setSelected(null); }}>
            <SelectTrigger aria-label="Project" className="h-8 w-56 bg-background/95"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All projects</SelectItem>{projects.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}</SelectContent>
          </Select>
          {canManage && (
            <Button size="sm" variant="outline" className="h-8 gap-2 bg-background/95" onClick={backfill} disabled={backfilling} title="Looks up map positions for people who have an address but no position yet">
              {backfilling ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Backfill ({pCounts.pending + aCounts.pending})
            </Button>
          )}
        </div>

        {failed.length > 0 && (
          <div role="alert" className="absolute left-3 top-14 z-10 max-w-md rounded-md border border-destructive/40 bg-background/95 p-2 text-sm text-destructive">
            Some map data could not be loaded. <button className="underline" onClick={() => failed.forEach((q) => q.refetch())}>Try again</button>
          </div>
        )}

        <div className="absolute bottom-3 left-3 z-10 max-w-[calc(100%-1.5rem)] rounded-lg border bg-background/95 p-3 text-sm shadow-sm" data-testid="map-legend">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: KIND_COLOR.onsite }} />On site now ({shownOnSite.length})</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: KIND_COLOR.personnel }} />Personnel ({pCounts.placed}/{pCounts.total})</span>
            <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: KIND_COLOR.applicant }} />Applicants ({aCounts.placed}/{aCounts.total})</span>
          </div>
          <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground"><span className="text-success">● Active</span><span className="text-warning">● On hold</span><span className="text-info">● Complete</span><span>● Closed</span></div>
          <p className="text-xs text-muted-foreground">
            {!loaded && !failed.length ? "Loading people and sites…" : `Updated ${clock(Math.max(peopleQ.data?.at ?? 0, onSiteQ.data?.at ?? 0) || Date.now())} · on site every 2 min, people every 10`}
            {loaded && (pCounts.noAddress + aCounts.noAddress > 0) && ` · ${pCounts.noAddress + aCounts.noAddress} people have no address`}
            {loaded && sitesNoPosition > 0 && ` · ${sitesNoPosition} sites have no map position`}
            {unplacedOnSite > 0 && ` · ${unplacedOnSite} on site without a position`}
          </p>
        </div>
      </div>

      <Card className="w-full flex-shrink-0 overflow-hidden lg:w-80">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-lg">
            <span>{selectedSite ? "Job site" : "Details"}</span>
            {selected ? <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Close details" onClick={() => setSelected(null)}><X className="h-4 w-4" /></Button>
              : <Badge variant="secondary">{people.features.length + pins.length} on map</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className="max-h-[calc(100%-4rem)] overflow-auto">{details()}</CardContent>
      </Card>
    </div>
  );
}
