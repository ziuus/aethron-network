import type { XY } from '@sc/ui';
export type Road = { path: XY[]; km: number; minutes: number };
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
    '?overview=full&geometries=geojson'
  );
}
export function parseRoad(value: unknown): Road {
  const route = (value as { routes?: { distance: number; duration: number; geometry: { coordinates: XY[] } }[] })
    ?.routes?.[0];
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
  return { path, km: route.distance / 1000, minutes: Math.ceil(route.duration / 60) };
}
