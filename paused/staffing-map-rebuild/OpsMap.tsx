import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type mapboxgl from 'mapbox-gl';
import { supabase } from '@/integrations/supabase/client';
import '@/components/project-hub/eventOverview.css';

export type OpsMapSite = { id: string; name: string; status: string; lat: number; lng: number; href: string };
export type OpsMapPeople = { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: { type: 'Point'; coordinates: [number, number] }; properties: { key: string; kind: string; rank: number } }[] };

/** The map key, asked once per session and shared by every map in the app. */
export function useMapToken() {
  return useQuery({ queryKey: ['event-map-token'], staleTime: 3600000, queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('get-mapbox-token');
    if (error || !data?.token?.startsWith('pk.')) throw new Error('Map unavailable');
    return data.token as string;
  } });
}

const SOURCE = 'ops-people';
type Props = {
  /** Location pins (Active / On hold / Complete / Closed colours). A pin is a real link to the location. */
  sites: OpsMapSite[];
  /** People as one clustered set of dots; replaced in place when it changes. Leave out for a pins-only map. */
  people?: OpsMapPeople | null;
  peopleColors?: Record<string, string>;
  cluster?: { radius: number; maxZoom: number };
  className?: string;
  ariaLabel?: string;
  center?: [number, number];
  zoom?: number;
  /** Points to frame; defaults to the pins. The view is re-framed only when `fitKey` changes. */
  fitPoints?: [number, number][];
  fitKey?: string;
  fitMaxZoom?: number;
  /** When given, a plain click on a pin calls this instead of opening the location (Ctrl/⌘-click still opens it). */
  onSiteClick?: (id: string) => void;
  onPersonClick?: (key: string) => void;
  focus?: { lng: number; lat: number; zoom?: number; at: number } | null;
};

/**
 * The one map used by the Event overview and the Staffing Map: shared key, streets style, follows its box when it
 * is resized, and always says so in words when the map or its tiles cannot load (never an endless spinner).
 */
export function OpsMap({ sites, people = null, peopleColors = {}, cluster = { radius: 50, maxZoom: 11 }, className = 'event-location-map', ariaLabel = 'Map', center = [-81, 28], zoom = 7, fitPoints, fitKey, fitMaxZoom = 12, onSiteClick, onPersonClick, focus }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const lib = useRef<typeof import('mapbox-gl').default | null>(null);
  const token = useMapToken();
  const clicks = useRef({ onSiteClick, onPersonClick });
  clicks.current = { onSiteClick, onPersonClick };
  const start = useRef({ center, zoom });

  useEffect(() => {
    const box = ref.current; if (!box || !token.data) return; let cancelled = false, cleanup = () => {};
    // The map library is fetched here, when a map is about to be drawn, not with the page.
    void (async () => {
      let mapboxgl: typeof import('mapbox-gl').default;
      try { [{ default: mapboxgl }] = await Promise.all([import('mapbox-gl'), import('mapbox-gl/dist/mapbox-gl.css')]); } catch { if (!cancelled) setError('Map unavailable'); return; }
      if (cancelled) return;
      let m: mapboxgl.Map;
      try { m = new mapboxgl.Map({ container: box, accessToken: token.data, style: 'mapbox://styles/mapbox/streets-v12', center: start.current.center, zoom: start.current.zoom }); } catch { setError('Map unavailable'); return; }
      lib.current = mapboxgl;
      m.addControl(new mapboxgl.NavigationControl());
      m.on('error', () => setError('Map tiles unavailable'));
      m.on('load', () => { if (!cancelled) setStyleReady(true); });
      const resize = new ResizeObserver(() => m.resize()); resize.observe(box);
      setError(''); setMap(m);
      cleanup = () => { resize.disconnect(); m.remove(); };
    })();
    return () => { cancelled = true; cleanup(); setMap(null); setStyleReady(false); };
  }, [token.data]);

  // Location pins: a handful of real links, same look everywhere.
  useEffect(() => {
    const mapboxgl = lib.current; if (!map || !mapboxgl) return;
    const markers = sites.map((l) => {
      const el = document.createElement('a'); el.href = l.href; el.setAttribute('aria-label', `Open location ${l.name}`); el.title = l.name;
      el.className = `event-map-pin event-map-pin-${l.status}`; el.textContent = '●';
      el.addEventListener('click', (e) => { const go = clicks.current.onSiteClick; if (!go || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); e.stopPropagation(); go(l.id); });
      return new mapboxgl.Marker({ element: el }).setLngLat([l.lng, l.lat]).addTo(map);
    });
    return () => markers.forEach((mk) => mk.remove());
  }, [map, sites]);

  const points = fitPoints ?? sites.map((l) => [l.lng, l.lat] as [number, number]);
  const key = fitKey ?? points.map((p) => p.join(',')).join('|');
  const pointsRef = useRef(points); pointsRef.current = points;
  useEffect(() => {
    const mapboxgl = lib.current; if (!map || !mapboxgl || !pointsRef.current.length) return;
    const bounds = new mapboxgl.LngLatBounds(); for (const p of pointsRef.current) bounds.extend(p);
    map.fitBounds(bounds, { padding: 60, maxZoom: fitMaxZoom, duration: 0 });
  }, [map, key, fitMaxZoom]);

  // People: one clustered source. New data replaces the old in place; nothing is torn down and rebuilt.
  const colors = useRef(peopleColors); colors.current = peopleColors;
  useEffect(() => {
    if (!map || !styleReady || !people) return;
    const existing = map.getSource(SOURCE) as mapboxgl.GeoJSONSource | undefined;
    if (existing) { existing.setData(people as never); return; }
    map.addSource(SOURCE, { type: 'geojson', data: people as never, cluster: true, clusterRadius: cluster.radius, clusterMaxZoom: cluster.maxZoom });
    const match: unknown[] = ['match', ['get', 'kind']]; for (const [k, c] of Object.entries(colors.current)) match.push(k, c); match.push('#64748b');
    map.addLayer({ id: 'ops-clusters', type: 'circle', source: SOURCE, filter: ['has', 'point_count'], paint: {
      'circle-color': '#334155', 'circle-opacity': 0.85, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 22, 200, 28] } });
    map.addLayer({ id: 'ops-cluster-count', type: 'symbol', source: SOURCE, filter: ['has', 'point_count'],
      layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } });
    map.addLayer({ id: 'ops-people', type: 'circle', source: SOURCE, filter: ['!', ['has', 'point_count']], layout: { 'circle-sort-key': ['get', 'rank'] },
      paint: { 'circle-color': match as never, 'circle-radius': ['case', ['==', ['get', 'kind'], 'onsite'], 8, 6], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    map.on('click', 'ops-clusters', (e) => {
      const f = e.features?.[0]; const id = f?.properties?.cluster_id; if (id == null) return;
      (map.getSource(SOURCE) as mapboxgl.GeoJSONSource).getClusterExpansionZoom(id, (err, z) => { if (!err && z != null) map.easeTo({ center: (f!.geometry as unknown as { coordinates: [number, number] }).coordinates, zoom: z }); });
    });
    map.on('click', 'ops-people', (e) => { const k = e.features?.[0]?.properties?.key; if (k) clicks.current.onPersonClick?.(String(k)); });
    for (const layer of ['ops-clusters', 'ops-people']) {
      map.on('mouseenter', layer, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', layer, () => { map.getCanvas().style.cursor = ''; });
    }
  }, [map, styleReady, people, cluster.radius, cluster.maxZoom]);

  useEffect(() => { if (map && focus) map.easeTo({ center: [focus.lng, focus.lat], zoom: Math.max(map.getZoom(), focus.zoom ?? 9) }); }, [map, focus]);

  return <><div ref={ref} className={className} aria-label={ariaLabel} data-map-ready={map ? (styleReady ? 'drawn' : 'starting') : 'waiting'} />{(error || token.error) && <p role="alert" className="text-destructive">{error || 'Map unavailable'}</p>}</>;
}
