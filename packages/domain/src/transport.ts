import type { Location, Policy } from '@sc/contracts';
import { diffMinutes, addMinutes } from './time.js';

const EARTH_RADIUS_KM = 6371;
const ROAD_FACTOR = 1.25;

export function haversineKm(a: Pick<Location, 'lat' | 'lon'>, b: Pick<Location, 'lat' | 'lon'>): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function roadKm(a: Pick<Location, 'lat' | 'lon'>, b: Pick<Location, 'lat' | 'lon'>): number {
  return haversineKm(a, b) * ROAD_FACTOR;
}

export function travelMinutes(
  a: Pick<Location, 'lat' | 'lon'>,
  b: Pick<Location, 'lat' | 'lon'>,
  policy: Pick<Policy, 'vehicleSpeedKmh'>,
): number {
  return Math.ceil((roadKm(a, b) / policy.vehicleSpeedKmh) * 60);
}

/** Latest departure that can still arrive, unload and inspect by `deadline`. */
export function latestStart(
  deadline: string,
  transit: number,
  policy: Pick<Policy, 'loadMinutes' | 'inspectionMinutes' | 'decisionLeadMinutes' | 'prepMinutes'>,
): { latestStartAt: string; robustStartAt: string; totalMinutes: number } {
  const total = prepMinutes(policy) + transit + policy.loadMinutes + policy.inspectionMinutes;
  return {
    totalMinutes: total,
    latestStartAt: addMinutes(deadline, -total),
    robustStartAt: addMinutes(deadline, -(total + policy.decisionLeadMinutes)),
  };
}

function prepMinutes(policy: Pick<Policy, 'prepMinutes'>): number {
  return policy.prepMinutes ?? 0;
}

export function isFeasibleBy(
  deadline: string,
  departAt: string,
  transit: number,
  policy: Pick<Policy, 'loadMinutes' | 'inspectionMinutes' | 'prepMinutes'>,
): boolean {
  return diffMinutes(departAt, deadline) >= transportMinutes(transit, policy);
}

function transportMinutes(transit: number, policy: Pick<Policy, 'loadMinutes' | 'inspectionMinutes' | 'prepMinutes'>): number {
  return (policy.prepMinutes ?? 0) + transit + policy.loadMinutes + policy.inspectionMinutes;
}

export function arriveAt(departAt: string, transit: number, policy: Pick<Policy, 'loadMinutes'>): string {
  return addMinutes(departAt, transit + policy.loadMinutes);
}
