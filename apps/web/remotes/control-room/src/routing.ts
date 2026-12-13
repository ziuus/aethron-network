import type { XY } from '@sc/ui';

export interface RoadStep {
  name: string;
  distanceM: number;
  durationS: number;
  type: string;
  modifier?: string;
  location: XY;
}

export type Road = { path: XY[]; km: number; minutes: number; steps: RoadStep[] };

const roadCache = new Map<string, Road>();
// Only a same-origin, explicitly configured OSRM proxy can receive facility coordinates.
export function routeUrl(path: string, origin: string, a: XY, b: XY) {
  const url = new URL(path, origin);
  if (url.origin !== origin || url.username || url.password) throw Error('Use a trusted same-origin routing proxy');
  return (
    url.origin +
    url.pathname.replace(/\/$/, '') +
    '/route/v1/driving/' +
    a.join(',') +
    ';' +
    b.join(',') +
    '?overview=full&geometries=geojson&steps=true'
  );
}
export async function fetchCachedRoad(path: string, origin: string, a: XY, b: XY, signal: AbortSignal): Promise<Road | undefined> {
  const url = routeUrl(path, origin, a, b);
  const cached = roadCache.get(url);
  if (cached) return cached;
  const r = await fetch(url, { signal, redirect: 'error', credentials: 'omit' });
  if (!r.ok) return undefined;
  const parsed = parseRoad(await r.json());
  roadCache.set(url, parsed);
  return parsed;
}
export function parseRoad(value: unknown): Road {
  const route = (
    value as {
      routes?: {
        distance: number;
        duration: number;
        geometry: { coordinates: XY[] };
        legs?: {
          steps?: {
            name?: string;
            distance?: number;
            duration?: number;
            maneuver?: { type?: string; modifier?: string; location?: XY };
          }[];
        }[];
      }[];
    }
  )?.routes?.[0];
  const path = route?.geometry?.coordinates;
  if (
    !route ||
    !Array.isArray(path) ||
    path.length < 2 ||
    path.length > 50000 ||
    !path.every(
      (p) =>
        Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90,
    ) ||
    ![route.distance, route.duration].every((x) => Number.isFinite(x) && x >= 0)
  )
    throw Error('Invalid road geometry');
  const steps: RoadStep[] = [];
  for (const leg of route.legs ?? []) {
    for (const s of leg.steps ?? []) {
      const loc = s.maneuver?.location;
      if (Array.isArray(loc) && loc.length === 2 && loc.every(Number.isFinite)) {
        steps.push({
          name: s.name || 'Continue on route',
          distanceM: Number(s.distance ?? 0),
          durationS: Number(s.duration ?? 0),
          type: s.maneuver?.type ?? 'continue',
          modifier: s.maneuver?.modifier,
          location: loc,
        });
      }
    }
  }
  return { path, km: route.distance / 1000, minutes: Math.ceil(route.duration / 60), steps };
}
