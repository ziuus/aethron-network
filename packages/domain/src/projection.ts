import type { Batch, ID, Kg, NetworkSnapshot, Priority, Product, Requirement, Shipment } from '@sc/contracts';
import { addMinutes, isBeforeOrEqual, isWithin, parseISO } from './time.js';

/**
 * One unit of usable supply attributed to a requirement, with the moment it
 * becomes usable at the requirement's location. Quality is explicit: a unit
 * that arrives but is held/quarantined contributes nothing.
 */
export interface SupplyContribution {
  id: string;
  requirementId: ID;
  qty: Kg;
  arrivalAt: string;
  qualityOk: boolean;
  source: 'stock' | 'inbound' | 'transfer' | 'supplier' | 'reconcile';
  evidenceIds: string[];
}

export interface RequirementProjection {
  requirementId: ID;
  priority: Priority;
  protected: boolean;
  remainingRequested: Kg;
  onTimeQty: Kg;
  lateQty: Kg;
  /** On-time gap at the deadline (units not served in-window). */
  gapAtDeadline: Kg;
  /** Units that can never be served by the modelled supply. */
  shortfall: Kg;
  outstanding: Kg;
  firstMissAt?: string;
  feasible: boolean;
  coverage: number; // 0..1 of remainingRequested served on time
  lateOnly: boolean;
  sources: SupplyContribution[];
  notes: string[];
}

export function priorityRank(priority: Priority): number {
  switch (priority) {
    case 'life_safety':
      return 0;
    case 'critical':
      return 1;
    case 'essential':
      return 2;
    default:
      return 3;
  }
}

export function requirementOrder(a: Requirement, b: Requirement): number {
  const p = priorityRank(a.priority) - priorityRank(b.priority);
  if (p !== 0) return p;
  if (a.protected !== b.protected) return a.protected ? -1 : 1;
  const t = parseISO(a.latestAt) - parseISO(b.latestAt);
  if (t !== 0) return t;
  return a.id.localeCompare(b.id);
}

function productById(snapshot: NetworkSnapshot, id: ID): Product | undefined {
  return snapshot.products.find((p) => p.id === id);
}

function holdingKey(batchId: ID, locationId: ID): string {
  return `${batchId}@${locationId}`;
}

function isQualityOk(batch: Batch, product: Product | undefined, now: string): boolean {
  if (batch.state !== 'available') return false;
  if (isBeforeOrEqual(batch.expiresAt, now)) return false;
  if (batch.latestTempC != null && product) {
    if (batch.latestTempC > product.tempMaxC + 0.5 || batch.latestTempC < product.tempMinC - 0.5) return false;
  }
  return true;
}

function shipmentQualityOk(shipment: Shipment, product: Product | undefined): boolean {
  if (shipment.qualityHold || shipment.status === 'cancelled') return false;
  if (shipment.reefer && shipment.temperatureC != null && product) {
    if (shipment.temperatureC > product.tempMaxC || shipment.temperatureC < product.tempMinC) return false;
  }
  return true;
}

export interface SupplyPools {
  stock: Map<string, { batch: Batch; qty: Kg }>;
  inbound: Map<string, { shipment: Shipment; lineQty: Kg; productId: ID }>;
}

export interface ProjectionOptions {
  excludedShipments?: Set<ID>;
  excludedBatches?: Set<ID>;
}

export function buildPools(snapshot: NetworkSnapshot, options: ProjectionOptions = {}): SupplyPools {
  const stock = new Map<string, { batch: Batch; qty: Kg }>();
  for (const holding of snapshot.holdings) {
    if (holding.onHand <= 0) continue;
    if (options.excludedBatches?.has(holding.batchId)) continue;
    const batch = snapshot.batches.find((b) => b.id === holding.batchId);
    if (!batch) continue;
    const unavailable = holding.unavailable + holding.encumbered + holding.reserved;
    const qty = Math.max(0, holding.onHand - unavailable);
    if (qty <= 0) continue;
    stock.set(holdingKey(holding.batchId, holding.locationId), { batch, qty });
  }
  const inbound = new Map<string, { shipment: Shipment; lineQty: Kg; productId: ID }>();
  for (const shipment of snapshot.shipments) {
    if (shipment.status === 'arrived' || shipment.status === 'cancelled' || shipment.status === 'diverted') continue;
    if (options.excludedShipments?.has(shipment.id)) continue;
    for (const line of shipment.cargo) {
      const key = `${shipment.id}:${line.batchId}`;
      const qty = line.qty - line.verifiedQty;
      if (qty > 0) inbound.set(key, { shipment, lineQty: qty, productId: line.productId });
    }
  }
  return { stock, inbound };
}

function allowedProducts(req: Requirement): ID[] {
  return [req.productId, ...req.allowedSubstituteProductIds];
}

/**
 * Unified feasibility evaluator. Normal operation, proactive risk and recovery
 * all call this function with the supplies the plan makes usable.
 */
export function projectRequirement(req: Requirement, supplies: SupplyContribution[]): RequirementProjection {
  const remainingRequested = Math.max(0, req.qtyRequested - req.servedQty);
  const notes: string[] = [];
  if (remainingRequested === 0) {
    return {
      requirementId: req.id,
      priority: req.priority,
      protected: req.protected,
      remainingRequested: 0,
      onTimeQty: 0,
      lateQty: 0,
      gapAtDeadline: 0,
      shortfall: 0,
      outstanding: Math.max(0, req.backlogQty),
      feasible: true,
      coverage: 1,
      lateOnly: false,
      sources: [],
      notes: ['already served'],
    };
  }

  const usable = supplies
    .filter((s) => s.qty > 0 && s.qualityOk)
    .map((s) => {
      // Arrival before the window can be staged; it becomes usable at earliestAt.
      const usableAt = parseISO(s.arrivalAt) < parseISO(req.earliestAt) ? req.earliestAt : s.arrivalAt;
      return { ...s, usableAt };
    })
    .sort((a, b) => {
      const t = parseISO(a.usableAt) - parseISO(b.usableAt);
      return t !== 0 ? t : a.id.localeCompare(b.id);
    });

  const heldOut = supplies.filter((s) => s.qty > 0 && !s.qualityOk);
  if (heldOut.length > 0) {
    notes.push(`${Math.round(heldOut.reduce((n, s) => n + s.qty, 0))} kg excluded by quality hold/quarantine`);
  }

  let onTimeQty = 0;
  let lateQty = 0;
  for (const s of usable) {
    if (isBeforeOrEqual(s.usableAt, req.latestAt)) {
      const add = Math.min(remainingRequested - onTimeQty, s.qty);
      if (add > 0) onTimeQty += add;
    } else {
      const add = Math.min(remainingRequested - onTimeQty - lateQty, s.qty);
      if (add > 0) lateQty += add;
    }
  }

  const gapAtDeadline = Math.max(0, remainingRequested - onTimeQty);
  const shortfall = Math.max(0, remainingRequested - onTimeQty - lateQty);
  if (gapAtDeadline > 0) notes.push(`${gapAtDeadline} kg not served by deadline`);
  if (lateQty > 0) notes.push(`${lateQty} kg can only be served late (no in-window credit)`);
  if (shortfall > 0) notes.push(`${shortfall} kg has no modelled supply`);

  return {
    requirementId: req.id,
    priority: req.priority,
    protected: req.protected,
    remainingRequested,
    onTimeQty,
    lateQty,
    gapAtDeadline,
    shortfall,
    outstanding: shortfall,
    firstMissAt: gapAtDeadline > 0 ? req.latestAt : undefined,
    feasible: gapAtDeadline === 0,
    coverage: remainingRequested === 0 ? 1 : onTimeQty / remainingRequested,
    lateOnly: onTimeQty === 0 && lateQty > 0,
    sources: usable,
    notes,
  };
}

export interface NetworkProjection {
  requirements: RequirementProjection[];
  byId: Map<ID, RequirementProjection>;
}

/**
 * Allocate physical stock and inbound shipments across requirements using an
 * earliest-deadline-first scan within priority. Deterministic by construction.
 */
export function projectNetwork(
  snapshot: NetworkSnapshot,
  overlay: SupplyContribution[] = [],
  options: ProjectionOptions = {},
): NetworkProjection {
  const pools = buildPools(snapshot, options);
  const reqs = [...snapshot.requirements]
    .filter((r) => r.status !== 'cancelled' && r.status !== 'fulfilled' && r.status !== 'missed')
    .sort(requirementOrder);

  const overlayByReq = new Map<ID, SupplyContribution[]>();
  for (const s of overlay) {
    const list = overlayByReq.get(s.requirementId) ?? [];
    list.push(s);
    overlayByReq.set(s.requirementId, list);
  }

  const projections: RequirementProjection[] = [];
  for (const req of reqs) {
    const supplies: SupplyContribution[] = [...(overlayByReq.get(req.id) ?? [])];
    const allowed = allowedProducts(req);

    // Existing usable stock at the requirement location, earliest expiry first.
    const atLocation = [...pools.stock.entries()]
      .filter(([key, v]) => key.endsWith(`@${req.locationId}`) && allowed.includes(v.batch.productId) && v.qty > 0)
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => {
        const t = parseISO(a.batch.expiresAt) - parseISO(b.batch.expiresAt);
        return t !== 0 ? t : a.key.localeCompare(b.key);
      });

    const remaining = Math.max(0, req.qtyRequested - req.servedQty);
    let attributed = supplies.reduce((n, s) => n + s.qty, 0);

    for (const entry of atLocation) {
      if (attributed >= remaining) break;
      const take = Math.min(entry.qty, remaining - attributed);
      if (take <= 0) continue;
      supplies.push({
        id: `stock:${entry.key}`,
        requirementId: req.id,
        qty: take,
        arrivalAt: snapshot.now,
        qualityOk: isQualityOk(entry.batch, productById(snapshot, entry.batch.productId), snapshot.now),
        source: 'stock',
        evidenceIds: [],
      });
      const pool = pools.stock.get(entry.key);
      if (pool) pool.qty -= take;
      attributed += take;
    }

    // Inbound shipments to this location.
    const inboundAt = [...pools.inbound.entries()]
      .filter(
        ([, v]) =>
          v.shipment.destinationLocationId === req.locationId && allowed.includes(v.productId) && v.lineQty > 0,
      )
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => {
        const t = parseISO(a.shipment.etaAt) - parseISO(b.shipment.etaAt);
        return t !== 0 ? t : a.key.localeCompare(b.key);
      });

    for (const entry of inboundAt) {
      if (attributed >= remaining) break;
      const take = Math.min(entry.lineQty, remaining - attributed);
      if (take <= 0) continue;
      supplies.push({
        id: `inbound:${entry.key}`,
        requirementId: req.id,
        qty: take,
        arrivalAt: entry.shipment.etaAt,
        qualityOk: shipmentQualityOk(entry.shipment, productById(snapshot, entry.productId)),
        source: 'inbound',
        evidenceIds: [],
      });
      const pool = pools.inbound.get(entry.key);
      if (pool) pool.lineQty -= take;
      attributed += take;
    }

    projections.push(projectRequirement(req, supplies));
  }

  return { requirements: projections, byId: new Map(projections.map((p) => [p.requirementId, p])) };
}

/**
 * Upper bound on transferable stock for a donor batch, following spec's
 * min-over-time of (projected balance − local demand − protected floor).
 */
export function donorSurplus(
  snapshot: NetworkSnapshot,
  batchId: ID,
  locationId: ID,
  reservePct = snapshot.policy.protectedFloorPct,
): Kg {
  const holding = snapshot.holdings.find((h) => h.batchId === batchId && h.locationId === locationId);
  const batch = snapshot.batches.find((b) => b.id === batchId);
  if (!holding || !batch) return 0;
  const free = Math.max(0, holding.onHand - holding.encumbered - holding.reserved - holding.unavailable);
  if (free === 0) return 0;

  const local = snapshot.requirements
    .filter(
      (r) =>
        r.locationId === locationId &&
        (r.productId === batch.productId || r.allowedSubstituteProductIds.includes(batch.productId)) &&
        r.status !== 'cancelled' &&
        r.status !== 'fulfilled' &&
        r.status !== 'missed' &&
        parseISO(r.latestAt) >= parseISO(snapshot.now) &&
        parseISO(r.latestAt) <= parseISO(batch.expiresAt),
    )
    .sort(requirementOrder);

  const floor = Math.ceil(free * reservePct);
  let minBalance = free;
  let committed = 0;
  for (const req of local) {
    committed += Math.max(0, req.qtyRequested - req.servedQty);
    const balance = free - committed - floor;
    minBalance = Math.min(minBalance, balance);
  }
  return Math.max(0, Math.min(free - floor, minBalance));
}

export function classifyShortfalls(projection: NetworkProjection, requirements: Requirement[]) {
  const byId = new Map(requirements.map((r) => [r.id, r]));
  let imminentSevereHarm = 0;
  let prospectiveCritical = 0;
  let protectedBreach = 0;
  let unmetDemand = 0;
  let otifMiss = 0;
  let exposure = 0;

  for (const p of projection.requirements) {
    const req = byId.get(p.requirementId);
    if (!req) continue;
    const gap = p.gapAtDeadline;
    if (gap > 0) {
      if (req.priority === 'life_safety') imminentSevereHarm += gap;
      if (req.priority === 'critical') prospectiveCritical += gap;
      if (req.protected) protectedBreach += gap;
      unmetDemand += gap;
      otifMiss += gap;
    }
    otifMiss += p.lateQty;
    // Cold-chain exposure counts units whose useful life is at risk.
    if (p.shortfall > 0 && (req.priority === 'life_safety' || req.priority === 'critical')) {
      exposure += p.shortfall;
    }
  }
  return { imminentSevereHarm, prospectiveCritical, protectedBreach, unmetDemand, otifMiss, exposure };
}

export function isWithinWindow(req: Requirement, at: string): boolean {
  return isWithin(at, req.earliestAt, req.latestAt);
}

/** Staging helper used by execution when a receipt predates the window. */
export function usableAt(req: Requirement, arrivalAt: string): string {
  return parseISO(arrivalAt) < parseISO(req.earliestAt) ? req.earliestAt : arrivalAt;
}

/** Convenience for detectors that need a projected ETA after a delay. */
export function delayEta(etaAt: string, delayMinutes: number): string {
  return addMinutes(etaAt, delayMinutes);
}
