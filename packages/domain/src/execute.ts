import type {
  AuthorizationResult,
  DispatchIntent,
  DomainEvent,
  Evidence,
  ExecutionReport,
  Incident,
  NetworkSnapshot,
  ReconciliationResult,
  RecoveryAction,
  RecoveryPlan,
  Requirement,
  ReservationResult,
  Role,
  Shipment,
} from '@sc/contracts';
import { addMinutes, parseISO } from './time.js';
import { donorSurplus } from './projection.js';
import { stableHash } from './hash.js';

export interface DispatchGate {
  validated: boolean;
  reserved: boolean;
  authorized: boolean;
  versionFresh: boolean;
  reason?: string;
}

export function dispatchGate(snapshot: NetworkSnapshot, plan: RecoveryPlan): DispatchGate {
  const validated = plan.validation?.passed === true;
  const reserved = plan.reservation?.status === 'reserved';
  const authorized = plan.authorization?.decision === 'authorized';
  const versionFresh = plan.snapshotVersion === snapshot.version;
  let reason: string | undefined;
  if (!validated) reason = 'independent validation not passed';
  else if (!reserved) reason = 'no transactional reservation';
  else if (!authorized) reason = 'no scoped authorization';
  else if (!versionFresh) reason = 'stale snapshot version';
  return { validated, reserved, authorized, versionFresh, reason };
}

const ACTION_ORDER: Record<string, number> = {
  protect_restrict: 0,
  reallocate: 1,
  acquire: 1,
  reroute: 1,
  reschedule: 1,
  split_combine: 2,
  reconcile: 3,
  investigate_verify: 4,
};

export function orderedActions(actions: RecoveryAction[]): RecoveryAction[] {
  return [...actions].sort((a, b) => {
    const o = (ACTION_ORDER[a.kind] ?? 5) - (ACTION_ORDER[b.kind] ?? 5);
    return o !== 0 ? o : a.id.localeCompare(b.id);
  });
}

/**
 * Dispatch intents exist only behind all four gates. Rejected plans produce
 * zero intents; there is no partial bypass.
 */
export function buildDispatchSequence(
  snapshot: NetworkSnapshot,
  plan: RecoveryPlan,
  channel: DispatchIntent['channel'] = 'manual',
): DispatchIntent[] {
  const gate = dispatchGate(snapshot, plan);
  if (!gate.validated || !gate.reserved || !gate.authorized || !gate.versionFresh) return [];
  return orderedActions(plan.actions).map((action) => ({
    actionId: action.id,
    externalId: `ext:${plan.id}:${action.id}`,
    channel,
    status: 'sent',
    sentAt: snapshot.now,
    payloadDigest: stableHash(action),
  }));
}

export interface ExecutionInput {
  actionId: string;
  at: string;
  deliveredQty?: number;
  verifiedQty?: number;
  success?: boolean;
  evidenceIds?: string[];
  note?: string;
}

export interface ExecutionLedger {
  /** Processed action/report keys; duplicates are ignored. */
  processed: Set<string>;
}

export interface ExecutionResult {
  snapshot: NetworkSnapshot;
  reports: ExecutionReport[];
  reconciliations: ReconciliationResult[];
  events: DomainEvent[];
  duplicates: string[];
  dispatched: DispatchIntent[];
}

function cloneSnapshot(snapshot: NetworkSnapshot): NetworkSnapshot {
  return {
    ...snapshot,
    holdings: snapshot.holdings.map((h) => ({ ...h })),
    batches: snapshot.batches.map((b) => ({ ...b })),
    shipments: snapshot.shipments.map((s) => ({ ...s, cargo: s.cargo.map((c) => ({ ...c })) })),
    requirements: snapshot.requirements.map((r) => ({ ...r })),
    incidents: snapshot.incidents.map((i) => ({ ...i })),
    claims: snapshot.claims.map((c) => ({ ...c })),
  };
}

function holdingAt(snapshot: NetworkSnapshot, batchId: string, locationId: string) {
  return snapshot.holdings.find((h) => h.batchId === batchId && h.locationId === locationId);
}

function addHolding(snapshot: NetworkSnapshot, batchId: string, locationId: string, qty: number): void {
  const existing = holdingAt(snapshot, batchId, locationId);
  if (existing) {
    existing.onHand += qty;
    return;
  }
  snapshot.holdings.push({ batchId, locationId, onHand: qty, encumbered: 0, reserved: 0, unavailable: 0 });
}

function moveStock(snapshot: NetworkSnapshot, batchId: string, from: string, to: string, qty: number): boolean {
  const source = holdingAt(snapshot, batchId, from);
  if (!source || source.onHand < qty - 1e-9) return false;
  source.onHand -= qty;
  addHolding(snapshot, batchId, to, qty);
  return true;
}

function totalService(action: RecoveryAction): number {
  return action.expectedService.reduce((n, s) => n + s.qty, 0);
}

function deliveryTime(action: RecoveryAction, fallback: string): string {
  switch (action.kind) {
    case 'reallocate':
      return action.arriveAt;
    case 'reroute':
    case 'reschedule':
      return action.newEtaAt;
    case 'acquire':
      return action.promisedAt;
    case 'split_combine':
      return action.splitAt ?? fallback;
    case 'protect_restrict':
    case 'investigate_verify':
      return fallback;
    default:
      return fallback;
  }
}

export function applyService(req: Requirement, qty: number, at: string): { onTime: number; late: number; missIncrease: number } {
  const remaining = Math.max(0, req.qtyRequested - req.servedQty - req.lateServedQty);
  const take = Math.min(remaining, qty);
  if (take <= 0) return { onTime: 0, late: 0, missIncrease: 0 };
  if (parseISO(at) <= parseISO(req.latestAt)) {
    req.servedQty += take;
    return { onTime: take, late: 0, missIncrease: 0 };
  }
  const priorMiss = req.historicalMissQty;
  req.lateServedQty += take;
  req.historicalMissQty = Math.max(priorMiss, Math.max(0, req.qtyRequested - req.servedQty));
  req.backlogQty = Math.max(0, req.qtyRequested - req.servedQty - req.lateServedQty);
  req.status =
    req.servedQty + req.lateServedQty >= req.qtyRequested ? 'fulfilled' : req.backlogQty > 0 ? 'partially_served' : 'missed';
  return { onTime: 0, late: take, missIncrease: req.historicalMissQty - priorMiss };
}

function requirementEvent(req: Requirement): DomainEvent {
  return {
    id: `evt:${stableHash({ req: req.id, served: req.servedQty, late: req.lateServedQty, miss: req.historicalMissQty, at: req.latestAt })}`,
    type: 'requirement.updated',
    aggregate: { type: 'requirement', id: req.id },
    version: 1,
    occurredAt: new Date().toISOString(),
    payload: {
      requirementId: req.id,
      servedQty: req.servedQty,
      lateServedQty: req.lateServedQty,
      historicalMissQty: req.historicalMissQty,
      backlogQty: req.backlogQty,
      status: req.status,
    },
  };
}

/**
 * Apply execution reports to a cloned snapshot. Physical service is credited
 * only for verified units; late units retain the historical miss.
 */
export function executePlan(
  snapshot: NetworkSnapshot,
  plan: RecoveryPlan,
  inputs: ExecutionInput[],
  ledger: ExecutionLedger = { processed: new Set() },
): ExecutionResult {
  const gate = dispatchGate(snapshot, plan);
  const dispatched = buildDispatchSequence(snapshot, plan);
  if (!gate.validated || !gate.reserved || !gate.authorized || !gate.versionFresh) {
    return { snapshot, reports: [], reconciliations: [], events: [], duplicates: [], dispatched: [] };
  }
  const next = cloneSnapshot(snapshot);
  const reports: ExecutionReport[] = [];
  const reconciliations: ReconciliationResult[] = [];
  const events: DomainEvent[] = [];
  const duplicates: string[] = [];
  const inputByAction = new Map(inputs.map((i) => [i.actionId, i]));

  for (const action of orderedActions(plan.actions)) {
    const input = inputByAction.get(action.id);
    if (!input) continue;
    const key = `${plan.id}:${action.id}:${input.at}`;
    if (ledger.processed.has(key)) {
      duplicates.push(key);
      continue;
    }
    ledger.processed.add(key);

    const expected = totalService(action);
    const delivered = Math.max(0, input.deliveredQty ?? (input.success === false ? 0 : expected));
    const verified = Math.max(0, input.verifiedQty ?? delivered);
    const at = input.at;
    const evidenceIds = input.evidenceIds ?? [];

    if (action.kind === 'protect_restrict') {
      if (action.scope === 'batch') {
        const batch = next.batches.find((b) => b.id === action.scopeId);
        if (batch) batch.state = 'quality_hold';
        for (const h of next.holdings.filter((x) => x.batchId === action.scopeId)) h.unavailable = h.onHand;
      } else if (action.scope === 'shipment') {
        const shipment = next.shipments.find((s) => s.id === action.scopeId);
        for (const line of shipment?.cargo ?? []) {
          const batch = next.batches.find((b) => b.id === line.batchId);
          if (batch) batch.state = 'quality_hold';
          for (const h of next.holdings.filter((x) => x.batchId === line.batchId)) h.unavailable = h.onHand;
        }
      }
    } else if (action.kind === 'reallocate') {
      if (verified > 0 && moveStock(next, action.batchId, action.fromLocationId, action.toLocationId, Math.min(verified, action.qty))) {
        const batch = next.batches.find((b) => b.id === action.batchId);
        if (batch && batch.locationId === action.fromLocationId && verified >= action.qty) batch.locationId = action.toLocationId;
      }
    } else if (action.kind === 'acquire') {
      if (verified > 0) {
        const product = next.products.find((p) => p.id === action.productId);
        const batchId = `batch:${action.id}`;
        if (!next.batches.some((b) => b.id === batchId)) {
          next.batches.push({
            id: batchId,
            productId: action.productId,
            lot: `PO-${action.id.slice(-8)}`,
            qty: verified,
            locationId: action.hubId,
            producedAt: at,
            expiresAt: addMinutes(at, (product?.shelfLifeHours ?? 48) * 60),
            state: 'available',
            unitCost: action.unitCost,
          });
          addHolding(next, batchId, action.hubId, verified);
        }
      }
    } else if (action.kind === 'reroute' || action.kind === 'reschedule') {
      const shipment = next.shipments.find((s) => s.id === action.shipmentId);
      if (shipment) {
        if (action.kind === 'reroute') {
          shipment.destinationLocationId = action.toLocationId;
          shipment.status = 'diverted';
        }
        shipment.etaAt = action.kind === 'reroute' ? action.newEtaAt : action.newEtaAt;
        if (parseISO(at) >= parseISO(shipment.etaAt) && verified > 0) {
          shipment.status = 'arrived';
          shipment.arrivedAt = at;
          for (const line of shipment.cargo) {
            if (!holdingAt(next, line.batchId, shipment.destinationLocationId)) {
              addHolding(next, line.batchId, shipment.destinationLocationId, Math.max(0, line.qty - line.verifiedQty));
            }
            line.verifiedQty = line.qty;
          }
        }
      }
    } else if (action.kind === 'investigate_verify') {
      const incident = next.incidents.find((i) => i.id === plan.incidentId);
      if (incident && input.success !== false) {
        incident.status = 'resolved';
        incident.closure = incident.closure === 'insufficient_information' ? 'modeled_scope' : incident.closure;
      }
    }

    for (const svc of action.expectedService) {
      const req = next.requirements.find((r) => r.id === svc.requirementId);
      if (!req) continue;
      const ratio = expected > 0 ? Math.min(1, verified / expected) : 0;
      const qty = svc.qty * ratio;
      applyService(req, qty, at);
      events.push(requirementEvent(req));
    }

    if (action.kind === 'reconcile') {
      const req = next.requirements.find((r) => r.id === action.requirementId);
      if (req) {
        reconciliations.push({
          requirementId: req.id,
          originalServed: req.servedQty,
          lateServed: req.lateServedQty,
          historicalMiss: req.historicalMissQty,
          outstanding: req.backlogQty,
          status: req.status,
          replanRequired: req.backlogQty > 0,
        });
      }
    }

    const report: ExecutionReport = {
      actionId: action.id,
      planId: plan.id,
      outcome: verified >= expected && expected > 0 ? 'completed' : verified > 0 ? 'partial' : input.success === false ? 'failed' : 'unknown',
      deliveredQty: delivered,
      verifiedQty: verified,
      missedQty: Math.max(0, expected - verified),
      at,
      evidenceIds,
      note: input.note ?? 'simulated execution',
    };
    reports.push(report);
    events.push({
      id: `evt:exec:${stableHash(report)}`,
      type: report.outcome === 'completed' ? 'plan.verified' : 'plan.dispatched',
      aggregate: { type: 'plan', id: plan.id },
      version: plan.version + 1,
      occurredAt: at,
      payload: { ...report },
    });
  }

  return { snapshot: next, reports, reconciliations, events, duplicates, dispatched };
}

/** Generate completion inputs for a deterministic simulated run. */
export function simulateCompletion(snapshot: NetworkSnapshot, plan: RecoveryPlan, options: { partialQty?: number } = {}): ExecutionInput[] {
  return orderedActions(plan.actions).map((action, index) => {
    const expected = totalService(action);
    const delivered = options.partialQty != null && index === 0 ? Math.min(expected, options.partialQty) : expected;
    return {
      actionId: action.id,
      at: deliveryTime(action, snapshot.now),
      deliveredQty: delivered,
      verifiedQty: delivered,
      success: true,
      evidenceIds: action.evidenceIds,
      note: options.partialQty != null && delivered < expected ? 'partial supplier delivery' : 'simulated completion',
    };
  });
}

/**
 * Pure feasibility check for a reservation. The authoritative API repeats this
 * inside a PostgreSQL transaction with row locks and exclusion constraints.
 */
export function simulateReservation(snapshot: NetworkSnapshot, plan: RecoveryPlan): ReservationResult {
  if (!plan.validation?.passed) {
    return { planId: plan.id, status: 'rejected', reason: 'validation failed', stock: [], resourceClaimIds: [], spend: 0, expiresAt: snapshot.now };
  }
  const stock: ReservationResult['stock'] = [];
  const used = new Map<string, number>();
  let spend = 0;
  for (const action of plan.actions) {
    spend += action.cost;
    if (action.kind === 'reallocate') {
      const key = `${action.batchId}@${action.fromLocationId}`;
      const already = used.get(key) ?? 0;
      const cap = donorSurplus(snapshot, action.batchId, action.fromLocationId);
      if (already + action.qty > cap + 1e-9) {
        return { planId: plan.id, status: 'rejected', reason: `insufficient donor surplus ${action.batchId}`, stock: [], resourceClaimIds: [], spend, expiresAt: snapshot.now };
      }
      used.set(key, already + action.qty);
      stock.push({ batchId: action.batchId, locationId: action.fromLocationId, qty: action.qty });
    }
    if (action.kind === 'acquire' && action.expectedService.length > 0) {
      // Drafts spend nothing until an authorized buyer commits.
      continue;
    }
  }
  for (const action of plan.actions) {
    for (const claim of action.resourceClaims) {
      const clash = snapshot.claims.some(
        (c) =>
          c.resourceId === claim.resourceId &&
          c.status !== 'released' &&
          parseISO(c.start) < parseISO(claim.end) &&
          parseISO(claim.start) < parseISO(c.end),
      );
      if (clash) {
        return { planId: plan.id, status: 'rejected', reason: `resource ${claim.resourceId} already claimed`, stock: [], resourceClaimIds: [], spend, expiresAt: snapshot.now };
      }
    }
  }
  const claimIds = plan.actions.flatMap((a) => a.resourceClaims.map((c) => `res:${plan.id}:${a.id}:${c.resourceId}`));
  return {
    planId: plan.id,
    status: 'reserved',
    stock,
    resourceClaimIds: claimIds,
    spend,
    expiresAt: addMinutes(snapshot.now, 30),
  };
}

export function authorizePlan(
  snapshot: NetworkSnapshot,
  plan: RecoveryPlan,
  actor: { id: string; role: Role; permissions: string[]; scope?: string[] },
): AuthorizationResult {
  const at = snapshot.now;
  if (!plan.validation?.passed) {
    return { planId: plan.id, decision: 'denied', actor: actor.id, role: actor.role, reason: 'plan not validated', scope: [], at };
  }
  if (plan.reservation?.status !== 'reserved') {
    return { planId: plan.id, decision: 'denied', actor: actor.id, role: actor.role, reason: 'no reservation', scope: [], at };
  }
  const rolesNeeded = new Set(plan.actions.map((a) => a.authorityRole));
  const isSupervisor = actor.role === 'supervisor' || actor.role === 'admin';
  const hasRole = isSupervisor || rolesNeeded.has(actor.role);
  if (!hasRole) {
    return { planId: plan.id, decision: 'denied', actor: actor.id, role: actor.role, reason: `requires ${[...rolesNeeded].join('/')}`, scope: [], at };
  }
  if (!actor.permissions.includes('plan:authorize') && !isSupervisor) {
    return { planId: plan.id, decision: 'denied', actor: actor.id, role: actor.role, reason: 'missing plan:authorize', scope: [], at };
  }
  const spend = plan.actions.reduce((n, a) => n + a.cost, 0);
  const limit = snapshot.policy.spendLimits[actor.role] ?? 0;
  if (spend > limit) {
    return { planId: plan.id, decision: 'denied', actor: actor.id, role: actor.role, reason: `spend ${spend} exceeds ${actor.role} limit ${limit}`, scope: [], at };
  }
  return {
    planId: plan.id,
    decision: 'authorized',
    actor: actor.id,
    role: actor.role,
    reason: isSupervisor ? 'supervisor authorization' : `${actor.role} within scope`,
    scope: actor.scope ?? [plan.incidentId],
    at,
  };
}

export function buildEvidence(id: string, kind: Evidence['kind'], subject: string, payload: Record<string, unknown>, at: string): Evidence {
  return {
    id,
    kind,
    subjectId: subject,
    subjectType: 'shipment',
    recordedAt: at,
    effectiveAt: at,
    payload,
    source: 'simulator',
    confidence: 1,
  };
}

export function incidentResolved(incident: Incident): boolean {
  return incident.status === 'resolved' || incident.status === 'contained';
}

export function shipmentServiceQty(shipment: Shipment): number {
  return shipment.cargo.reduce((n, c) => n + Math.max(0, c.verifiedQty), 0);
}
