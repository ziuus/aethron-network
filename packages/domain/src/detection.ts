import type { AlertView, Incident, NetworkSnapshot, Requirement, Shipment, TelemetrySample } from '@sc/contracts';
import { addHours, diffMinutes, parseISO } from './time.js';
import { projectNetwork } from './projection.js';

export interface DetectionResult {
  incidents: Incident[];
  alerts: AlertView[];
}

export function temperatureSlope(samples: TelemetrySample[]): number {
  if (samples.length < 2) return 0;
  const sorted = [...samples].sort((a, b) => parseISO(a.observedAt) - parseISO(b.observedAt));
  const t0 = parseISO(sorted[0].observedAt);
  const xs = sorted.map((s) => (parseISO(s.observedAt) - t0) / 60_000);
  const ys = sorted.map((s) => s.tempC);
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den === 0 ? 0 : num / den;
}

export function affectedRequirements(snapshot: NetworkSnapshot, shipment: Shipment): Requirement[] {
  const products = new Set(shipment.cargo.map((c) => c.productId));
  const horizon = addHours(snapshot.now, snapshot.policy.horizonHours);
  return snapshot.requirements.filter((r) => {
    if (r.status === 'cancelled' || r.status === 'fulfilled' || r.status === 'missed') return false;
    if (r.locationId !== shipment.destinationLocationId) return false;
    const match = products.has(r.productId) || r.allowedSubstituteProductIds.some((p) => products.has(p));
    if (!match) return false;
    return parseISO(r.latestAt) >= parseISO(snapshot.now) && parseISO(r.earliestAt) <= parseISO(horizon);
  });
}

function severityFor(reqs: Requirement[], fallback: Incident['severity']): Incident['severity'] {
  if (reqs.some((r) => r.priority === 'life_safety')) return 'critical';
  if (reqs.some((r) => r.priority === 'critical' || r.protected)) return 'urgent';
  if (reqs.length > 0) return 'warning';
  return fallback;
}

function incident(
  snapshot: NetworkSnapshot,
  seed: Omit<Incident, 'detectedAt' | 'status' | 'closure'> & { detectedAt?: string; closure?: Incident['closure'] },
): Incident {
  const existing = snapshot.incidents.find(
    (i) =>
      i.kind === seed.kind &&
      (seed.kind !== 'stockout_risk' || i.id === seed.id) &&
      i.shipmentId === seed.shipmentId &&
      i.locationId === seed.locationId &&
      i.productId === seed.productId &&
      (i.status === 'open' || i.status === 'investigating'),
  );
  if (existing) {
    // Refresh impact but keep identity, cause and detection time.
    return {
      ...existing,
      affectedRequirementIds: Array.from(new Set([...existing.affectedRequirementIds, ...seed.affectedRequirementIds])),
      evidenceIds: Array.from(new Set([...existing.evidenceIds, ...seed.evidenceIds])),
      severity: seed.severity,
      summary: seed.summary,
    };
  }
  return {
    detectedAt: seed.detectedAt ?? snapshot.now,
    status: 'open',
    closure: seed.closure ?? 'modeled_scope',
    ...seed,
    id: seed.id,
  };
}

export function alertFromIncident(incident: Incident, planId?: string): AlertView {
  const cause = incident.cause;
  const impact =
    incident.affectedRequirementIds.length > 2
      ? 'network'
      : incident.affectedRequirementIds.length > 0
        ? 'cascading'
        : 'local';
  return {
    id: `alert:${incident.id}`,
    incidentId: incident.id,
    severity: incident.severity,
    title: incident.summary,
    detail:
      incident.closure === 'insufficient_information'
        ? 'Closure cannot be verified with current evidence.'
        : 'Bounded closure over modelled scope.',
    at: incident.detectedAt,
    requirementIds: incident.affectedRequirementIds,
    planId,
    acknowledged: false,
    quadrant: { cause, impact },
  };
}

/**
 * Cold-chain detection: observed breach, predicted crossing and missing
 * evidence are distinct states. A later in-range sample never clears a hold.
 */
export function detectColdChain(
  snapshot: NetworkSnapshot,
  samplesByShipment: Map<string, TelemetrySample[]>,
): Incident[] {
  const out: Incident[] = [];
  for (const shipment of snapshot.shipments) {
    if (!shipment.reefer) continue;
    if (shipment.status === 'arrived' || shipment.status === 'cancelled' || shipment.status === 'diverted') continue;
    const productIds = new Set(shipment.cargo.map((c) => c.productId));
    const product = snapshot.products.find((p) => productIds.has(p.id));
    const reqs = affectedRequirements(snapshot, shipment);
    const samples = [...(samplesByShipment.get(shipment.id) ?? [])].sort(
      (a, b) => parseISO(a.observedAt) - parseISO(b.observedAt),
    );
    const latest = samples[samples.length - 1];
    const upper = product?.tempMaxC ?? snapshot.policy.coldUpperC;

    if (!latest) {
      out.push(
        incident(snapshot, {
          id: `inc:evidence:${shipment.id}`,
          kind: 'evidence_gap',
          severity: severityFor(reqs, 'warning'),
          cause: 'unknown',
          shipmentId: shipment.id,
          locationId: shipment.destinationLocationId,
          affectedRequirementIds: reqs.map((r) => r.id),
          evidenceIds: [],
          summary: `No temperature evidence for ${shipment.id}; safety cannot be established`,
          closure: 'insufficient_information',
        }),
      );
      continue;
    }

    const minutesSincePing = diffMinutes(latest.observedAt, snapshot.now);
    if (minutesSincePing > 90) {
      out.push(
        incident(snapshot, {
          id: `inc:evidence:${shipment.id}`,
          kind: 'evidence_gap',
          severity: severityFor(reqs, 'warning'),
          cause: 'unknown',
          shipmentId: shipment.id,
          locationId: shipment.destinationLocationId,
          affectedRequirementIds: reqs.map((r) => r.id),
          evidenceIds: [latest.eventId],
          summary: `Telemetry stale for ${Math.round(minutesSincePing)} min on ${shipment.id}`,
          closure: 'insufficient_information',
        }),
      );
    }

    const slope = temperatureSlope(samples.slice(-6));
    const lower = product?.tempMinC ?? snapshot.policy.coldLowerC;
    const breach = latest.tempC > upper || latest.tempC < lower;
    const timeToUpper = slope > 0 ? (upper - latest.tempC) / slope : null;
    const predictedSoon = timeToUpper != null && timeToUpper <= 45;

    if (breach || predictedSoon) {
      out.push(
        incident(snapshot, {
          id: `inc:cold:${shipment.id}`,
          kind: 'cold_excursion',
          severity: severityFor(reqs, breach ? 'urgent' : 'warning'),
          cause: 'known',
          shipmentId: shipment.id,
          locationId: shipment.destinationLocationId,
          productId: product?.id,
          affectedRequirementIds: reqs.map((r) => r.id),
          evidenceIds: [latest.eventId],
          summary: breach
            ? `${shipment.id} at ${latest.tempC.toFixed(1)}°C outside ${lower}–${upper}°C; hold and protect downstream demand`
            : `${shipment.id} rising ${slope.toFixed(2)}°C/min; predicted breach in ${timeToUpper!.toFixed(0)} min`,
          closure: 'modeled_scope',
        }),
      );
    }
  }
  return out;
}

export function detectDelay(snapshot: NetworkSnapshot, history = new Map<string, TelemetrySample[]>()): Incident[] {
  const out: Incident[] = [];
  for (const shipment of snapshot.shipments) {
    if (shipment.status === 'arrived' || shipment.status === 'cancelled' || shipment.status === 'diverted') continue;
    const reqs = affectedRequirements(snapshot, shipment);
    const lateReqs = reqs.filter((r) => parseISO(shipment.etaAt) > parseISO(r.latestAt));
    const samples = [...(history.get(shipment.id) ?? [])]
      .sort((a, b) => a.observedAt.localeCompare(b.observedAt))
      .slice(-3);
    const stalled =
      shipment.status === 'in_transit' &&
      samples.length === 3 &&
      diffMinutes(samples[0].observedAt, samples[2].observedAt) >= 15 &&
      samples.every((p) => p.lat === samples[0].lat && p.lon === samples[0].lon);
    const overdue = parseISO(snapshot.now) > parseISO(shipment.etaAt);
    if (!lateReqs.length && !stalled && !overdue && shipment.status !== 'delayed') continue;
    const impacted = lateReqs.length ? lateReqs : reqs;
    const summary = stalled
      ? `${shipment.id} reported the same GPS position for at least 15 minutes. Check with the driver.`
      : lateReqs.length
        ? `${shipment.id} ETA misses ${lateReqs.length} delivery deadlines.`
        : `${shipment.id} is delayed. Confirm the new arrival time.`;
    out.push(
      incident(snapshot, {
        id: `inc:delay:${shipment.id}`,
        kind: 'delay',
        severity: severityFor(impacted, 'warning'),
        cause: shipment.status === 'delayed' ? 'known' : 'suspected',
        shipmentId: shipment.id,
        locationId: shipment.destinationLocationId,
        affectedRequirementIds: impacted.map((r) => r.id),
        evidenceIds: stalled ? samples.map((p) => p.eventId) : [],
        summary,
        closure: 'modeled_scope',
      }),
    );
  }
  return out;
}

export function detectStockRisk(snapshot: NetworkSnapshot): Incident[] {
  const projection = projectNetwork(snapshot);
  const out: Incident[] = [];
  for (const p of projection.requirements) {
    if (p.gapAtDeadline <= 0) continue;
    const req = snapshot.requirements.find((r) => r.id === p.requirementId);
    if (!req) continue;
    out.push(
      incident(snapshot, {
        id: `inc:stock:${req.id}`,
        kind: 'stockout_risk',
        severity:
          req.priority === 'life_safety'
            ? 'critical'
            : req.priority === 'critical' || req.protected
              ? 'urgent'
              : 'warning',
        cause: 'known',
        locationId: req.locationId,
        productId: req.productId,
        affectedRequirementIds: [req.id],
        evidenceIds: [],
        summary: `${req.customer} needs ${p.gapAtDeadline} more ${snapshot.products.find((product) => product.id === req.productId)?.unit ?? 'units'} of ${req.productId}`,
        closure: 'modeled_scope',
      }),
    );
  }
  return out;
}

export function detectInvariants(snapshot: NetworkSnapshot): Incident[] {
  const out: Incident[] = [];
  const issue = (id: string, summary: string, locationId?: string) =>
    out.push(
      incident(snapshot, {
        id: `inc:invariant:${id}`,
        kind: 'invariant',
        severity: 'critical',
        cause: 'known',
        locationId,
        affectedRequirementIds: [],
        evidenceIds: [],
        summary,
        closure: 'complete',
      }),
    );

  for (const h of snapshot.holdings) {
    if (h.onHand < 0)
      issue(`neg:${h.batchId}:${h.locationId}`, `Negative stock for ${h.batchId} at ${h.locationId}`, h.locationId);
    if (h.reserved + h.encumbered > h.onHand + 1e-9) {
      issue(`over:${h.batchId}:${h.locationId}`, `Over-allocation for ${h.batchId} at ${h.locationId}`, h.locationId);
    }
  }
  const custody = new Map<string, string[]>();
  for (const h of snapshot.holdings) {
    if (h.onHand <= 0) continue;
    const list = custody.get(h.batchId) ?? [];
    list.push(h.locationId);
    custody.set(h.batchId, list);
  }
  for (const [batchId, locations] of custody) {
    if (locations.length > 1) issue(`dup:${batchId}`, `Duplicate custody for ${batchId}: ${locations.join(', ')}`);
  }
  const claimKeys = new Map<string, string[]>();
  for (const claim of snapshot.claims) {
    if (claim.status === 'released') continue;
    const key = claim.resourceId;
    const list = claimKeys.get(key) ?? [];
    for (const other of list) {
      const [startA, endA, idA] = other.split('|');
      if (parseISO(claim.start) < parseISO(endA) && parseISO(startA) < parseISO(claim.end)) {
        issue(`claim:${claim.resourceId}:${idA}:${claim.id}`, `Overlapping claims on ${claim.resourceId}`);
      }
    }
    list.push(`${claim.start}|${claim.end}|${claim.id}`);
    claimKeys.set(key, list);
  }
  return out;
}

export function detectAll(
  snapshot: NetworkSnapshot,
  samples: Map<string, TelemetrySample[]> = new Map(),
): DetectionResult {
  const found = [
    ...detectInvariants(snapshot),
    ...detectColdChain(snapshot, samples),
    ...detectDelay(snapshot, samples),
    ...detectStockRisk(snapshot),
  ];
  // Stable order and identity de-duplication.
  const seen = new Set<string>();
  const incidents: Incident[] = [];
  for (const inc of found.sort((a, b) => a.id.localeCompare(b.id))) {
    if (seen.has(inc.id)) continue;
    seen.add(inc.id);
    incidents.push(inc);
  }
  return { incidents, alerts: incidents.map((i) => alertFromIncident(i)) };
}
