import type {
  ActionCommon,
  NetworkSnapshot,
  ObjectiveTuple,
  PlanValidation,
  ProtectAction,
  RecoveryAction,
  RecoveryPlan,
  Requirement,
  Scenario,
  Shipment,
} from '@sc/contracts';
import { addMinutes, parseISO } from './time.js';
import { arriveAt, travelMinutes } from './transport.js';
import { classifyShortfalls, donorSurplus, projectNetwork, type SupplyContribution } from './projection.js';
import { roleForSkill } from './candidates.js';
import { stableHash } from './hash.js';
import { worstObjective } from './objectives.js';

const VALIDATOR_VERSION = 'validator/1.0.0';

export interface ValidationOptions {
  /** Decision instant: no evidence recorded after this may be used. */
  evidenceCut?: string;
  /** Reject if the plan's snapshot version has moved. */
  currentVersion?: number;
}

interface Gate {
  predicate: string;
  passed: boolean;
  detail: string;
}

function gate(predicate: string, passed: boolean, detail: string): Gate {
  return { predicate, passed, detail };
}

function reqById(snapshot: NetworkSnapshot, id: string): Requirement | undefined {
  return snapshot.requirements.find((r) => r.id === id);
}

function shipmentById(snapshot: NetworkSnapshot, id: string): Shipment | undefined {
  return snapshot.shipments.find((s) => s.id === id);
}

function freeStock(snapshot: NetworkSnapshot, batchId: string, locationId: string): number {
  const h = snapshot.holdings.find((x) => x.batchId === batchId && x.locationId === locationId);
  if (!h) return 0;
  return Math.max(0, h.onHand - h.encumbered - h.reserved - h.unavailable);
}

function scenarioSupplies(supplies: SupplyContribution[], scenario: Scenario): SupplyContribution[] {
  return supplies.map((s) => {
    let qty = s.qty;
    let arrivalAt = s.arrivalAt;
    if (s.source === 'supplier') qty = qty * scenario.supplierReliability;
    if (s.source === 'transfer') arrivalAt = addMinutes(arrivalAt, Math.round((scenario.travelMultiplier - 1) * 60));
    return { ...s, qty, arrivalAt };
  });
}

function recomputeSupplies(actions: RecoveryAction[]): SupplyContribution[] {
  const out: SupplyContribution[] = [];
  for (const action of actions) {
    const arrival =
      action.kind === 'reallocate'
        ? action.arriveAt
        : action.kind === 'reroute'
          ? action.newEtaAt
          : action.kind === 'reschedule'
            ? action.newEtaAt
            : action.kind === 'acquire'
              ? action.promisedAt
              : action.kind === 'split_combine'
                ? (action.splitAt ?? '1970-01-01T00:00:00.000Z')
                : null;
    if (!arrival) continue;
    const source: SupplyContribution['source'] =
      action.kind === 'reallocate' ? 'transfer' : action.kind === 'acquire' ? 'supplier' : 'inbound';
    for (const svc of action.expectedService) {
      out.push({
        id: `derived:${action.id}:${svc.requirementId}`,
        requirementId: svc.requirementId,
        qty: svc.qty,
        arrivalAt: arrival,
        qualityOk: true,
        source,
        evidenceIds: [],
      });
    }
  }
  return out;
}

function recomputeObjective(snapshot: NetworkSnapshot, plan: RecoveryPlan): ObjectiveTuple[] {
  const supplies = recomputeSupplies(plan.actions);
  const excludedShipments = new Set(
    plan.actions
      .filter((a): a is ProtectAction => a.kind === 'protect_restrict' && a.scope === 'shipment')
      .map((a) => a.scopeId),
  );
  const excludedBatches = new Set<string>();
  for (const action of plan.actions) {
    if (action.kind === 'protect_restrict' && action.scope === 'batch') excludedBatches.add(action.scopeId);
    if (action.kind === 'protect_restrict' && action.scope === 'shipment') {
      const shipment = snapshot.shipments.find((s) => s.id === action.scopeId);
      for (const line of shipment?.cargo ?? []) excludedBatches.add(line.batchId);
    }
  }
  return plan.scenarios.map((scenario) => {
    const projection = projectNetwork(snapshot, scenarioSupplies(supplies, scenario), {
      excludedShipments,
      excludedBatches,
    });
    const sums = classifyShortfalls(projection, snapshot.requirements);
    return {
      ...sums,
      cost: plan.actions.reduce((n, a) => n + a.cost, 0),
      churn: plan.actions.filter((a) => a.kind === 'reroute' || a.kind === 'protect_restrict').length,
    };
  });
}

export function validatePlan(
  snapshot: NetworkSnapshot,
  plan: RecoveryPlan,
  options: ValidationOptions = {},
): PlanValidation {
  const gates: Gate[] = [];
  const cut = options.evidenceCut ?? plan.evidenceCut;

  gates.push(
    gate(
      'plan.snapshot_version_current',
      plan.snapshotVersion === (options.currentVersion ?? snapshot.version),
      `plan ${plan.snapshotVersion} vs snapshot ${options.currentVersion ?? snapshot.version}`,
    ),
  );
  gates.push(
    gate(
      'plan.evidence_cut_not_future',
      parseISO(plan.evidenceCut) <= parseISO(snapshot.now),
      `cut ${plan.evidenceCut}`,
    ),
  );

  // Evidence integrity: every referenced evidence id exists and is known at the cut.
  const missingEvidence: string[] = [];
  const lateEvidence: string[] = [];
  for (const action of plan.actions) {
    for (const id of action.evidenceIds) {
      const ev = snapshot.evidence.find((e) => e.id === id);
      if (!ev) missingEvidence.push(id);
      else if (parseISO(ev.recordedAt) > parseISO(cut)) lateEvidence.push(id);
    }
  }
  gates.push(
    gate(
      'evidence.references_exist',
      missingEvidence.length === 0,
      missingEvidence.join(',') || 'all evidence present',
    ),
  );
  gates.push(gate('evidence.not_late', lateEvidence.length === 0, lateEvidence.join(',') || 'no late evidence used'));

  // Unique skills, idempotency and authority.
  const skills = new Set(plan.actions.map((a) => a.kind));
  gates.push(
    gate(
      'actions.known_skills',
      [...skills].every((s) => roleForSkill(s) != null),
      [...skills].join(','),
    ),
  );
  gates.push(
    gate(
      'actions.authority_role_matches',
      plan.actions.every((a) => a.authorityRole === roleForSkill(a.kind)),
      plan.actions.map((a) => `${a.id}:${a.authorityRole}`).join(','),
    ),
  );
  const keys = plan.actions.map((a) => a.idempotencyKey);
  gates.push(gate('actions.idempotency_unique', new Set(keys).size === keys.length, `${keys.length} keys`));

  // Service accounting: positive quantities, no over-claim, no historical credit.
  const serviceByReq = new Map<string, number>();
  let serviceOk = true;
  const serviceDetail: string[] = [];
  for (const action of plan.actions) {
    for (const svc of action.expectedService) {
      const req = reqById(snapshot, svc.requirementId);
      if (!req) {
        serviceOk = false;
        serviceDetail.push(`unknown requirement ${svc.requirementId}`);
        continue;
      }
      if (svc.qty <= 0) {
        serviceOk = false;
        serviceDetail.push(`${action.id} non-positive qty`);
      }
      if (req.status === 'cancelled' || req.status === 'fulfilled') {
        serviceOk = false;
        serviceDetail.push(`${req.id} is ${req.status}`);
      }
      serviceByReq.set(req.id, (serviceByReq.get(req.id) ?? 0) + svc.qty);
    }
    if (action.cost < 0) {
      serviceOk = false;
      serviceDetail.push(`${action.id} negative cost`);
    }
  }
  for (const [reqId, qty] of serviceByReq) {
    const req = reqById(snapshot, reqId)!;
    const remaining = Math.max(0, req.qtyRequested - req.servedQty);
    if (qty > remaining + 1e-9) {
      serviceOk = false;
      serviceDetail.push(`${reqId} claims ${qty} > remaining ${remaining}`);
    }
  }
  gates.push(
    gate('service.no_overclaim_or_historical_credit', serviceOk, serviceDetail.join('; ') || 'within remaining demand'),
  );

  // Per-skill physical checks.
  const stockUse = new Map<string, number>();
  const shipmentUse = new Map<string, number>();
  const actionFlags: Gate[] = [];

  for (const action of plan.actions) {
    if (action.kind === 'split_combine' || action.kind === 'reschedule' || action.kind === 'reroute') {
      const shipment = shipmentById(snapshot, action.shipmentId);
      const destination = action.kind === 'reroute' ? action.toLocationId : shipment?.destinationLocationId;
      const remaining = new Map<string, number>();
      for (const line of shipment?.cargo ?? []) {
        remaining.set(line.productId, (remaining.get(line.productId) ?? 0) + line.qty - line.verifiedQty);
      }
      const matches = action.expectedService.every((service) => {
        const req = reqById(snapshot, service.requirementId);
        if (!req || req.locationId !== destination || service.qty <= 0) return false;
        const available = remaining.get(req.productId) ?? 0;
        remaining.set(req.productId, available - service.qty);
        return available >= service.qty;
      });
      actionFlags.push(
        gate(`cargo.matches:${action.id}`, !!shipment && matches, 'product, destination and remaining quantity'),
      );
      if (action.kind !== 'reroute')
        shipmentUse.set(
          action.shipmentId,
          (shipmentUse.get(action.shipmentId) ?? 0) + action.expectedService.reduce((n, s) => n + s.qty, 0),
        );
    }
    if (action.kind === 'reallocate') {
      const batch = snapshot.batches.find((b) => b.id === action.batchId);
      const product = batch ? snapshot.products.find((p) => p.id === batch.productId) : undefined;
      const holding = snapshot.holdings.find(
        (h) => h.batchId === action.batchId && h.locationId === action.fromLocationId,
      );
      const free = freeStock(snapshot, action.batchId, action.fromLocationId);
      const key = `${action.batchId}@${action.fromLocationId}`;
      stockUse.set(key, (stockUse.get(key) ?? 0) + action.qty);
      actionFlags.push(
        gate(
          `reallocate.exists:${action.id}`,
          !!batch && !!holding,
          batch ? 'batch and holding present' : 'missing batch/holding',
        ),
      );
      actionFlags.push(gate(`reallocate.positive:${action.id}`, action.qty > 0, `qty ${action.qty}`));
      actionFlags.push(
        gate(`reallocate.stock:${action.id}`, !!batch && action.qty <= free + 1e-9, `qty ${action.qty} free ${free}`),
      );
      actionFlags.push(
        gate(
          `reallocate.donor_floor:${action.id}`,
          action.qty <= donorSurplus(snapshot, action.batchId, action.fromLocationId) + 1e-9,
          `floor leaves ${free - action.qty}`,
        ),
      );
      actionFlags.push(
        gate(
          `reallocate.quality:${action.id}`,
          !!batch &&
            batch.state === 'available' &&
            parseISO(batch.expiresAt) > parseISO(action.arriveAt) &&
            (batch.latestTempC == null || !product || batch.latestTempC <= product.tempMaxC),
          'batch usable at arrival',
        ),
      );
      const from = snapshot.locations.find((l) => l.id === action.fromLocationId);
      const to = snapshot.locations.find((l) => l.id === action.toLocationId);
      const vehicle = snapshot.resources.find((r) => r.id === action.vehicleId);
      if (from && to && vehicle) {
        actionFlags.push(
          gate(
            `reallocate.vehicle_free:${action.id}`,
            vehicle.kind === 'vehicle' &&
              !snapshot.shipments.some(
                (s) => s.vehicleId === vehicle.id && ['in_transit', 'delayed', 'diverted'].includes(s.status),
              ),
            'vehicle already carrying cargo',
          ),
        );
        const transit = travelMinutes(from, to, snapshot.policy);
        const computed = arriveAt(action.departAt, transit, snapshot.policy);
        actionFlags.push(
          gate(
            `reallocate.transport:${action.id}`,
            parseISO(action.arriveAt) >= parseISO(computed) - 60_000,
            `arrive ${action.arriveAt} computed ${computed}`,
          ),
        );
        actionFlags.push(
          gate(
            `reallocate.vehicle_capacity:${action.id}`,
            (vehicle.capacityKg ?? 0) >= action.qty,
            `cap ${vehicle.capacityKg} qty ${action.qty}`,
          ),
        );
        actionFlags.push(
          gate(
            `reallocate.vehicle_location:${action.id}`,
            !vehicle.locationId || vehicle.locationId === action.fromLocationId,
            `vehicle at ${vehicle.locationId}`,
          ),
        );
        actionFlags.push(
          gate(
            `reallocate.vehicle_window:${action.id}`,
            action.resourceClaims.every(
              (c) =>
                c.resourceId === vehicle.id &&
                parseISO(c.start) >= parseISO(action.departAt) &&
                parseISO(c.end) <= parseISO(vehicle.availableTo),
            ),
            'claim inside vehicle availability',
          ),
        );
      } else {
        actionFlags.push(gate(`reallocate.resources:${action.id}`, false, 'missing location or vehicle'));
      }
    }

    if (action.kind === 'reroute') {
      const shipment = shipmentById(snapshot, action.shipmentId);
      const dest = snapshot.locations.find((l) => l.id === action.toLocationId);
      const origin = shipment ? snapshot.locations.find((l) => l.id === shipment.originLocationId) : undefined;
      const cargo = shipment?.cargo.reduce((n, c) => n + Math.max(0, c.qty - c.verifiedQty), 0) ?? 0;
      shipmentUse.set(
        action.shipmentId,
        (shipmentUse.get(action.shipmentId) ?? 0) + action.expectedService.reduce((n, s) => n + s.qty, 0),
      );
      actionFlags.push(
        gate(`reroute.exists:${action.id}`, !!shipment && !!dest && !!origin, 'shipment and destination present'),
      );
      if (shipment && dest && origin) {
        const computed = arriveAt(snapshot.now, travelMinutes(origin, dest, snapshot.policy), snapshot.policy);
        actionFlags.push(
          gate(
            `reroute.eta:${action.id}`,
            parseISO(action.newEtaAt) >= parseISO(computed) - 60_000,
            `eta ${action.newEtaAt}`,
          ),
        );
        actionFlags.push(
          gate(
            `reroute.cargo:${action.id}`,
            action.expectedService.reduce((n, s) => n + s.qty, 0) <= cargo + 1e-9,
            `cargo ${cargo}`,
          ),
        );
      }
    }

    if (action.kind === 'reschedule') {
      const shipment = shipmentById(snapshot, action.shipmentId);
      actionFlags.push(gate(`reschedule.exists:${action.id}`, !!shipment, 'shipment present'));
      if (shipment) {
        const origin = snapshot.locations.find((l) => l.id === shipment.originLocationId);
        const dest = snapshot.locations.find((l) => l.id === shipment.destinationLocationId);
        if (origin && dest) {
          const computed = arriveAt(action.newDepartAt, travelMinutes(origin, dest, snapshot.policy), snapshot.policy);
          actionFlags.push(
            gate(
              `reschedule.eta:${action.id}`,
              parseISO(action.newEtaAt) >= parseISO(computed) - 60_000,
              `eta ${action.newEtaAt}`,
            ),
          );
        }
      }
    }

    if (action.kind === 'acquire') {
      const product = snapshot.products.find((p) => p.id === action.productId);
      actionFlags.push(gate(`acquire.draft_only:${action.id}`, action.draft === true, 'draft cannot reserve/dispatch'));
      actionFlags.push(gate(`acquire.product:${action.id}`, !!product, 'product exists'));
      actionFlags.push(
        gate(
          `acquire.no_free_option:${action.id}`,
          action.fallbackSupplierIds.length === 0 || action.fallbackSupplierIds.every((s) => s !== action.supplierId),
          'no double-counted option',
        ),
      );
      if (action.expectedService.length > 0) {
        const req = reqById(snapshot, action.expectedService[0].requirementId);
        actionFlags.push(
          gate(
            `acquire.lead_time:${action.id}`,
            !!req && parseISO(action.promisedAt) <= parseISO(req.latestAt),
            `promised ${action.promisedAt}`,
          ),
        );
      }
    }

    if (action.kind === 'protect_restrict') {
      const scopeExists =
        (action.scope === 'shipment' && !!shipmentById(snapshot, action.scopeId)) ||
        (action.scope === 'batch' && snapshot.batches.some((b) => b.id === action.scopeId)) ||
        (action.scope === 'location' && snapshot.locations.some((l) => l.id === action.scopeId)) ||
        (action.scope === 'requirement' && !!reqById(snapshot, action.scopeId));
      actionFlags.push(gate(`protect.scope:${action.id}`, scopeExists, `${action.scope}:${action.scopeId}`));
      actionFlags.push(
        gate(`protect.no_service:${action.id}`, action.expectedService.length === 0, 'holds serve no demand'),
      );
    }

    if (action.kind === 'investigate_verify') {
      actionFlags.push(
        gate(
          `investigate.deadline:${action.id}`,
          parseISO(action.deadline) >= parseISO(snapshot.now),
          `deadline ${action.deadline}`,
        ),
      );
      actionFlags.push(
        gate(`investigate.no_service:${action.id}`, action.expectedService.length === 0, 'investigation is not credit'),
      );
    }
  }

  for (const [key, used] of stockUse) {
    const [batchId, locationId] = key.split('@');
    actionFlags.push(
      gate(`stock.single_use:${key}`, used <= freeStock(snapshot, batchId, locationId) + 1e-9, `used ${used}`),
    );
  }
  for (const [shipmentId, used] of shipmentUse) {
    const shipment = shipmentById(snapshot, shipmentId);
    const cargo = shipment?.cargo.reduce((n, c) => n + Math.max(0, c.qty - c.verifiedQty), 0) ?? 0;
    actionFlags.push(gate(`shipment.single_use:${shipmentId}`, used <= cargo + 1e-9, `used ${used} cargo ${cargo}`));
  }

  // Resource exclusivity against the snapshot and within the plan.
  const allClaims = [
    ...snapshot.claims.filter((c) => c.status !== 'released'),
    ...plan.actions.flatMap((a) =>
      a.resourceClaims.map((c) => ({
        id: `${a.id}:${c.resourceId}`,
        resourceId: c.resourceId,
        start: c.start,
        end: c.end,
      })),
    ),
  ];
  let overlap = false;
  const overlapDetail: string[] = [];
  for (let i = 0; i < allClaims.length; i += 1) {
    for (let j = i + 1; j < allClaims.length; j += 1) {
      const a = allClaims[i];
      const b = allClaims[j];
      if (a.resourceId !== b.resourceId) continue;
      if (a.id === b.id) continue;
      if (parseISO(a.start) < parseISO(b.end) && parseISO(b.start) < parseISO(a.end)) {
        // Claims within the same action on different resources are fine; same resource is not.
        overlap = true;
        overlapDetail.push(`${a.resourceId}:${a.id}/${b.id}`);
      }
    }
  }
  actionFlags.push(gate('resources.exclusive_intervals', !overlap, overlapDetail.join(',') || 'no overlaps'));

  // Quality holds propagated from protect actions to service-bearing actions.
  const heldShipments = new Set(
    plan.actions
      .filter((a): a is ProtectAction => a.kind === 'protect_restrict' && a.scope === 'shipment')
      .map((a) => a.scopeId),
  );
  for (const shipment of snapshot.shipments) if (shipment.qualityHold) heldShipments.add(shipment.id);
  const bypass = plan.actions.filter(
    (a) =>
      (a.kind === 'reroute' || a.kind === 'reschedule' || a.kind === 'split_combine') &&
      heldShipments.has(a.shipmentId),
  );
  actionFlags.push(
    gate('quality.no_hold_bypass', bypass.length === 0, bypass.map((a) => a.id).join(',') || 'no bypass'),
  );

  // Service window: on-time claims must be computable from the action's timing.
  const windowViolations: string[] = [];
  for (const action of plan.actions) {
    for (const svc of action.expectedService) {
      const req = reqById(snapshot, svc.requirementId);
      if (!req) continue;
      const arrival =
        action.kind === 'reallocate'
          ? action.arriveAt
          : action.kind === 'reroute' || action.kind === 'reschedule'
            ? action.newEtaAt
            : action.kind === 'acquire'
              ? action.promisedAt
              : action.kind === 'split_combine'
                ? action.splitAt
                : null;
      if (arrival && parseISO(arrival) > parseISO(req.latestAt)) windowViolations.push(`${action.id}->${req.id}`);
    }
  }
  actionFlags.push(
    gate(
      'service.in_window_only',
      windowViolations.length === 0,
      windowViolations.join(',') || 'all service in-window',
    ),
  );

  // Objective consistency: independent recomputation of the worst tuple.
  const recomputed = recomputeObjective(snapshot, plan);
  const recomputedWorst = worstObjective(recomputed);
  const keysOrder = Object.keys(recomputedWorst) as (keyof ObjectiveTuple)[];
  const objectiveMismatch = keysOrder.filter((k) => Math.abs(recomputedWorst[k] - plan.worstObjective[k]) > 1e-6);
  actionFlags.push(
    gate(
      'objective.recomputed_matches',
      objectiveMismatch.length === 0,
      objectiveMismatch.length === 0 ? `digest ${stableHash(recomputedWorst)}` : objectiveMismatch.join(','),
    ),
  );

  // Authority spend limits.
  const overSpend = plan.actions.filter((a) => a.cost > (snapshot.policy.spendLimits[a.authorityRole] ?? 0));
  actionFlags.push(
    gate(
      'authority.spend_limit',
      overSpend.length === 0,
      overSpend.map((a) => `${a.id}:${a.cost}`).join(',') || 'within limits',
    ),
  );

  gates.push(...actionFlags);
  const failed = gates.filter((g) => !g.passed);
  return {
    passed: failed.length === 0,
    gates,
    rejectedBy: failed[0]?.predicate,
    validatedAt: snapshot.now,
    validatorVersion: VALIDATOR_VERSION,
  };
}

export function requireValidated(plan: RecoveryPlan): boolean {
  return plan.validation?.passed === true && plan.status !== 'rejected';
}

export function guardCommon(action: ActionCommon): boolean {
  return action.expectedService.every((s) => s.qty > 0);
}
