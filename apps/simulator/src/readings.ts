import type { RawTelemetryEvent } from '@sc/contracts';

/** Same frozen event identity in HTTP and UI demonstrations. */
export function readings(shipmentId: string, now: string, stall: boolean): RawTelemetryEvent[] {
  const start = Date.parse(now) - (stall ? 965_000 : 125_000);
  return [0, 1, 2].map((index) => {
    const at = start + index * (stall ? 480_000 : 60_000);
    return {
      eventId: `sim-${stall ? 'stall' : 'cold'}-${shipmentId}-${start}-${index}`,
      source: 'device',
      shipmentId,
      observedAt: new Date(at).toISOString(),
      recordedAt: new Date(at + 5000).toISOString(),
      tempC: stall ? 5 : 4 + index * 3,
      lat: 10.52 + (stall ? 0 : index * 0.01),
      lon: 76.21 + (stall ? 0 : index * 0.01),
      seq: 10000 + index,
      apiKeyId: 'scenario-driver',
    };
  });
}
