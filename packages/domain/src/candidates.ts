import type {
  AcquireAction,
  ActionCommon,
  AuthorityRole,
  CoverageReport,
  ID,
  Incident,
  InvestigateAction,
  Kg,
  Location,
  NetworkSnapshot,
  ObjectiveTuple,
  ProtectAction,
  RecoveryAction,
  RecoveryPlan,
  ReallocateAction,
  RerouteAction,
  RescheduleAction,
  Resource,
  Scenario,
  SkillKind,
  SplitCombineAction,
} from '@sc/contracts';
import {
  type SupplyContribution,
  classifyShortfalls,
  donorSurplus,
  projectNetwork,
  requirementOrder,
} from './projection.js';
import { addHours, addMinutes, parseISO } from './time.js';
import { arriveAt, roadKm, travelMinutes } from './transport.js';
import { stableHash } from './hash.js';
import { compareObjectives, worstObjective } from './objectives.js';

const ROLE_BY_SKILL: Record<SkillKind, AuthorityRole> = {
  reallocate: 'dispatcher',
  reroute: 'dispatcher',
  reschedule: 'dispatcher',
  acquire: 'buyer',
  split_combine: 'dispatcher',
  protect_restrict: 'quality',
  reconcile: 'operator',
  investigate_verify: 'operator',
};

export function roleForSkill(skill: SkillKind): AuthorityRole {
  return ROLE_BY_SKILL[skill];
}

function baseAction(
  id: string,
  skill: SkillKind,
  summary: string,
  evidenceIds: string[],
  cost: number,
  claims: ActionCommon['resourceClaims'],
  service: ActionCommon['expectedService'],
  completion: ActionCommon['completion'],
  risk: ActionCommon['risk'] = 'low',
): ActionCommon {
  return {
    id,
    kind: skill,
    summary,
    evidenceIds,
    authorityRole: ROLE_BY_SKILL[skill],
    idempotencyKey: `${id}:${stableHash({ id, summary, service })}`,
    completion,
    correction: {
      onPartial: 'reconcile',
      onFailure: 'replan',
      onDuplicate: 'ignore',
      note: 'Partial delivery updates outstanding balance; duplicate acknowledgements are ignored.',
    },
    expectedService: service,
    resourceClaims: claims,
    cost,
    risk,
  };
}

export interface PlanContext {
  snapshot: NetworkSnapshot;
  incident: Incident;
  /** Deterministic plan index to build stable IDs. */
  sequence: number;
}

function locationOf(snapshot: NetworkSnapshot, id: ID): Location | undefined {
  return snapshot.locations.find((l) => l.id === id);
}

function findVehicle(
  snapshot: NetworkSnapshot,
  fromLocationId: string,
  start: string,
  end: string,
  qty: number,
  reefer: boolean,
): Resource | undefined {
  const claims = snapshot.claims.filter((c) => c.status !== 'released');
  return snapshot.resources
    .filter((r) => r.kind === 'vehicle' && (!reefer || r.reefer))
    .filter(
      (r) =>
        !snapshot.shipments.some(
          (s) => s.vehicleId === r.id && ['in_transit', 'delayed', 'diverted'].includes(s.status),
        ),
    )
    .filter((r) => (r.locationId ? r.locationId === fromLocationId : true))
    .filter((r) => (r.capacityKg ?? 0) > 0)
    .filter((r) => {
      if (parseISO(r.availableFrom) > parseISO(start) || parseISO(r.availableTo) < parseISO(end)) return false;
      return !claims.some(
        (c) => c.resourceId === r.id && parseISO(c.start) < parseISO(end) && parseISO(start) < parseISO(c.end),
      );
    })
    .sort((a, b) => Math.min(qty, b.capacityKg ?? 0) - Math.min(qty, a.capacityKg ?? 0) || a.id.localeCompare(b.id))[0];
}

function productOf(snapshot: NetworkSnapshot, productId: string) {
  return snapshot.products.find((p) => p.id === productId);
}

function transfersForRequirement(ctx: PlanContext, reqId: ID, gap: number): ReallocateAction[] {
  const { snapshot } = ctx;
  const req = snapshot.requirements.find((r) => r.id === reqId);
  if (!req || gap <= 0) return [];
  const allowed = [req.productId, ...req.allowedSubstituteProductIds];
  const actions: ReallocateAction[] = [];

  const donorCandidates = snapshot.holdings
    .filter((h) => h.locationId !== req.locationId && h.onHand > 0)
    .map((h) => {
      const batch = snapshot.batches.find((b) => b.id === h.batchId);
      if (!batch || !allowed.includes(batch.productId)) return null;
      if (batch.state !== 'available' || parseISO(batch.expiresAt) < parseISO(req.latestAt)) return null;
      const surplus = donorSurplus(snapshot, h.batchId, h.locationId);
      if (surplus <= 0) return null;
      return { holding: h, batch, surplus };
    })
    .filter((x): x is NonNullable<typeof x> => x != null)
    .sort((a, b) => b.surplus - a.surplus || a.batch.id.localeCompare(b.batch.id));

  let remainingGap = gap;
  let index = 0;
  for (const donor of donorCandidates) {
    if (remainingGap <= 0) break;
    const from = locationOf(snapshot, donor.holding.locationId);
    const to = locationOf(snapshot, req.locationId);
    if (!from || !to) continue;
    const transit = travelMinutes(from, to, snapshot.policy);
    const departAt = snapshot.now;
    const arrival = addMinutes(arriveAt(departAt, transit, snapshot.policy), snapshot.policy.inspectionMinutes);
    if (parseISO(arrival) > parseISO(req.latestAt)) continue;
    const product = productOf(snapshot, req.productId);
    const reefer = product ? product.category !== 'dry' : true;
    const vehicle = findVehicle(
      { ...snapshot, resources: snapshot.resources.filter((r) => !actions.some((a) => a.vehicleId === r.id)) },
      donor.holding.locationId,
      departAt,
      arrival,
      Math.min(remainingGap, donor.surplus),
      reefer,
    );
    if (!vehicle) continue;
    const qty = Math.min(remainingGap, donor.surplus, vehicle.capacityKg ?? 0);
    if (qty <= 0) continue;
    const cost = Math.round(roadKm(from, to) * (vehicle.costPerKm ?? 120));
    const id = `act:${ctx.incident.id}:realloc:${index}:${stableHash([req.id, donor.batch.id, qty, departAt]).slice(0, 8)}`;
    actions.push({
      ...baseAction(
        id,
        'reallocate',
        `Transfer ${Math.round(qty)} ${product?.unit ?? 'units'} ${donor.batch.id} to ${to.name}`,
        [],
        cost,
        [{ resourceId: vehicle.id, start: departAt, end: arrival }],
        [{ requirementId: req.id, qty }],
        {
          kind: 'delivered_quantity',
          threshold: qty,
          by: arrival,
          deltaSeconds: 900,
          description: `Usable ${Math.round(qty)} ${product?.unit ?? 'units'} verified at ${to.name}`,
        },
        'medium',
      ),
      kind: 'reallocate',
      fromLocationId: from.id,
      toLocationId: to.id,
      batchId: donor.batch.id,
      qty,
      vehicleId: vehicle.id,
      departAt,
      arriveAt: arrival,
      donorFloor: Math.max(0, donor.surplus - qty),
    });
    remainingGap -= qty;
    index += 1;
  }
  return actions;
}

function acquireAction(ctx: PlanContext, reqId: ID, gap: number): AcquireAction | null {
  const { snapshot } = ctx;
  const req = snapshot.requirements.find((r) => r.id === reqId);
  if (!req || gap <= 0) return null;
  const product = productOf(snapshot, req.productId);
  const hub = snapshot.locations
    .filter((l) => l.id !== req.locationId && (l.kind === 'hub' || l.kind === 'warehouse'))
    .map((l) => ({ l, km: roadKm(l, locationOf(snapshot, req.locationId) ?? l) }))
    .sort((a, b) => a.km - b.km || a.l.id.localeCompare(b.l.id))[0];
  if (!hub || !product) return null;
  const reqLocation = locationOf(snapshot, req.locationId);
  const promisedAt = addHours(snapshot.now, snapshot.policy.supplierLeadHours);
  const onTime = parseISO(promisedAt) <= parseISO(req.latestAt);
  const qty = onTime ? Math.min(gap, 120) : 0;
  const id = `act:${ctx.incident.id}:acquire:${stableHash([req.id, qty, promisedAt]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'acquire',
      onTime
        ? `Draft PO: ${Math.round(qty)} ${product?.unit ?? 'units'} ${product.name} from ${hub.l.name} to ${reqLocation?.name ?? req.locationId}`
        : `Draft PO blocked: supplier lead time misses ${req.latestAt}`,
      [],
      Math.round(qty * product.unitValue * 0.02),
      [],
      onTime ? [{ requirementId: req.id, qty }] : [],
      {
        kind: 'stock_received',
        threshold: qty,
        by: promisedAt,
        description: `Supplier acknowledgement and drop-ship receipt at ${reqLocation?.name ?? req.locationId}`,
      },
      'medium',
    ),
    kind: 'acquire',
    supplierId: `sup:${hub.l.id}`,
    hubId: req.locationId,
    productId: product.id,
    qty,
    promisedAt,
    unitCost: product.unitValue,
    draft: true,
    fallbackSupplierIds: [],
  };
}

function rerouteAction(
  ctx: PlanContext,
  shipmentId: ID,
  toLocationId: ID,
  reqId: ID,
  qty: number,
): RerouteAction | null {
  const { snapshot } = ctx;
  const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
  const from = locationOf(snapshot, shipment?.originLocationId ?? '');
  const to = locationOf(snapshot, toLocationId);
  if (!shipment || !from || !to) return null;
  const transit = travelMinutes(from, to, snapshot.policy);
  const newEta = arriveAt(snapshot.now, transit, snapshot.policy);
  const extraKm = Math.max(
    0,
    roadKm(from, to) - roadKm(from, locationOf(snapshot, shipment.destinationLocationId) ?? from),
  );
  const id = `act:${ctx.incident.id}:reroute:${stableHash([shipment.id, toLocationId]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'reroute',
      `Reroute ${shipment.id} to ${to.name}`,
      shipment.lastPingAt ? [] : [],
      Math.round(extraKm * 150),
      [],
      [{ requirementId: reqId, qty }],
      {
        kind: 'arrival_by',
        by: newEta,
        threshold: qty,
        description: `Arrival and inspection at ${to.name}`,
      },
      'medium',
    ),
    kind: 'reroute',
    shipmentId: shipment.id,
    toLocationId,
    newEtaAt: newEta,
    extraKm,
  };
}

function rescheduleAction(ctx: PlanContext, shipmentId: ID, reqId: ID, qty: number): RescheduleAction | null {
  const { snapshot } = ctx;
  const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
  if (!shipment) return null;
  const from = locationOf(snapshot, shipment.originLocationId);
  const to = locationOf(snapshot, shipment.destinationLocationId);
  if (!from || !to) return null;
  const transit = travelMinutes(from, to, snapshot.policy);
  const newEta = arriveAt(snapshot.now, transit, snapshot.policy);
  const id = `act:${ctx.incident.id}:reschedule:${stableHash([shipment.id, newEta]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'reschedule',
      `Reschedule ${shipment.id} to depart now`,
      [],
      0,
      [],
      [{ requirementId: reqId, qty }],
      { kind: 'arrival_by', by: newEta, threshold: qty, description: 'In-window arrival' },
      'low',
    ),
    kind: 'reschedule',
    shipmentId: shipment.id,
    newDepartAt: snapshot.now,
    newEtaAt: newEta,
    reason: 'protect deadline',
  };
}

function protectAction(ctx: PlanContext, shipmentId: ID): ProtectAction | null {
  const { snapshot } = ctx;
  const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
  if (!shipment) return null;
  const id = `act:${ctx.incident.id}:protect:${stableHash([shipment.id]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'protect_restrict',
      `Quality hold on ${shipment.id} cargo pending inspection`,
      [],
      0,
      [],
      [],
      { kind: 'inspection_released', by: addHours(snapshot.now, 2), description: 'Qualified release or rejection' },
      'low',
    ),
    kind: 'protect_restrict',
    scope: 'shipment',
    scopeId: shipment.id,
    restriction: 'quality_hold',
    until: addHours(snapshot.now, 2),
  };
}

function investigateAction(ctx: PlanContext, subjectId: ID, question: string): InvestigateAction {
  const { snapshot } = ctx;
  const now = snapshot.now;
  const id = `act:${ctx.incident.id}:investigate:${stableHash([subjectId, question]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'investigate_verify',
      `Investigate: ${question}`,
      [],
      0,
      [],
      [],
      { kind: 'investigation_closed', by: addMinutes(now, 45), description: 'Cause established or escalated' },
      'low',
    ),
    kind: 'investigate_verify',
    subjectType: 'shipment',
    subjectId,
    question,
    deadline: addMinutes(now, 45),
  };
}

function splitAction(ctx: PlanContext, shipmentId: ID, reqIds: ID[]): SplitCombineAction | null {
  const { snapshot } = ctx;
  const shipment = snapshot.shipments.find((s) => s.id === shipmentId);
  if (!shipment) return null;
  const service: { requirementId: ID; qty: number }[] = [];
  const quantities = new Map<string, number>();
  for (const line of shipment.cargo)
    quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.qty - line.verifiedQty);
  for (const reqId of reqIds) {
    const req = snapshot.requirements.find((r) => r.id === reqId);
    if (!req) continue;
    if (req.locationId !== shipment.destinationLocationId) continue;
    const left = quantities.get(req.productId) ?? 0;
    const qty = Math.min(left, Math.max(0, req.qtyRequested - req.servedQty - req.lateServedQty));
    if (qty <= 0) continue;
    service.push({ requirementId: req.id, qty });
    quantities.set(req.productId, left - qty);
  }
  if (service.length < 2) return null;
  const id = `act:${ctx.incident.id}:split:${stableHash([shipment.id, reqIds]).slice(0, 8)}`;
  return {
    ...baseAction(
      id,
      'split_combine',
      `Split ${shipment.id} cargo across ${service.length} requirements`,
      [],
      0,
      [],
      service,
      { kind: 'delivered_quantity', by: shipment.etaAt, description: 'Split delivery verified per requirement' },
      'medium',
    ),
    kind: 'split_combine',
    shipmentId: shipment.id,
    addShipmentIds: [],
    atLocationId: shipment.destinationLocationId,
    splitAt: shipment.etaAt,
  };
}

export function buildPlanCandidates(ctx: PlanContext): RecoveryPlan[] {
  const { snapshot, incident } = ctx;
  const projections = projectNetwork(snapshot);
  const affected = incident.affectedRequirementIds
    .map((id) => snapshot.requirements.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => r != null)
    .sort(requirementOrder);

  const candidates: RecoveryPlan[] = [];
  const seen = new Set<string>();
  const push = (actions: RecoveryAction[]) => {
    if (actions.length === 0) return;
    const plan = finalisePlan(ctx, actions);
    if (!seen.has(plan.id)) {
      seen.add(plan.id);
      candidates.push(plan);
    }
  };

  const shipment = incident.shipmentId ? snapshot.shipments.find((s) => s.id === incident.shipmentId) : undefined;

  // Per-requirement direct recovery.
  for (const req of affected) {
    const projection = projections.byId.get(req.id);
    const gap = projection?.gapAtDeadline ?? 0;
    if (gap <= 0) continue;
    const transfers = transfersForRequirement(ctx, req.id, gap);
    push(transfers);
    const acquire = acquireAction(ctx, req.id, gap - transfers.reduce((n, a) => n + a.qty, 0));
    if (acquire) push([acquire]);
    if (transfers.length > 0 && acquire) push([...transfers, acquire]);
  }

  // Reroute a shipment that can still make a different requirement.
  if (shipment) {
    for (const req of affected) {
      const gap = projections.byId.get(req.id)?.gapAtDeadline ?? 0;
      if (gap <= 0) continue;
      const qty = Math.min(
        gap,
        shipment.cargo
          .filter((c) => c.productId === req.productId || req.allowedSubstituteProductIds.includes(c.productId))
          .reduce((n, c) => n + c.qty, 0),
      );
      if (qty <= 0) continue;
      const reroute = rerouteAction(ctx, shipment.id, req.locationId, req.id, qty);
      if (reroute) push([reroute]);
      const reschedule = rescheduleAction(ctx, shipment.id, req.id, qty);
      if (reschedule) push([reschedule]);
    }
    if (affected.length >= 2) {
      const split = splitAction(
        ctx,
        shipment.id,
        affected.map((r) => r.id),
      );
      if (split) push([split]);
    }
    if (incident.kind === 'cold_excursion') {
      const protect = protectAction(ctx, shipment.id);
      if (protect) {
        push([protect]);
        // Protect and cover the demand from elsewhere instead of moving suspect cargo.
        for (const req of affected) {
          const gap = projections.byId.get(req.id)?.gapAtDeadline ?? 0;
          if (gap <= 0) continue;
          const transfers = transfersForRequirement(ctx, req.id, gap);
          if (transfers.length > 0) push([protect, ...transfers]);
          const acquire = acquireAction(ctx, req.id, gap);
          if (acquire) push([protect, acquire]);
        }
      }
    }
    if (incident.kind === 'evidence_gap' || incident.cause === 'unknown') {
      push([investigateAction(ctx, shipment.id, 'Why are temperature/position samples missing or inconsistent?')]);
    }
  }

  // Coordinated two-requirement plan reusing one vehicle claim is excluded by
  // construction (claims are exclusive); bounded combos cover split recovery.
  return candidates.sort((a, b) => {
    const c = compareObjectives(a.worstObjective, b.worstObjective);
    return c !== 0 ? c : a.tieBreakKey.localeCompare(b.tieBreakKey);
  });
}

function scenarioSupplies(supplies: SupplyContribution[], scenario: Scenario): SupplyContribution[] {
  return supplies.map((s) => {
    let qty = s.qty;
    let arrivalAt = s.arrivalAt;
    if (s.source === 'supplier') qty = qty * scenario.supplierReliability;
    if (s.source === 'transfer') arrivalAt = addMinutes(arrivalAt, Math.round((scenario.travelMultiplier - 1) * 60));
    return { ...s, qty, arrivalAt, qualityOk: s.qualityOk };
  });
}

export function deriveSupplies(actions: RecoveryAction[], snapshot: NetworkSnapshot): SupplyContribution[] {
  const supplies: SupplyContribution[] = [];
  for (const action of actions) {
    for (const svc of action.expectedService) {
      if (svc.qty <= 0) continue;
      if (action.kind === 'reallocate') {
        supplies.push({
          id: `${action.id}:${svc.requirementId}`,
          requirementId: svc.requirementId,
          qty: svc.qty,
          arrivalAt: action.arriveAt,
          qualityOk: true,
          source: 'transfer',
          evidenceIds: action.evidenceIds,
        });
      } else if (action.kind === 'reroute') {
        supplies.push({
          id: `${action.id}:${svc.requirementId}`,
          requirementId: svc.requirementId,
          qty: svc.qty,
          arrivalAt: action.newEtaAt,
          qualityOk: true,
          source: 'inbound',
          evidenceIds: action.evidenceIds,
        });
      } else if (action.kind === 'reschedule') {
        supplies.push({
          id: `${action.id}:${svc.requirementId}`,
          requirementId: svc.requirementId,
          qty: svc.qty,
          arrivalAt: action.newEtaAt,
          qualityOk: true,
          source: 'inbound',
          evidenceIds: action.evidenceIds,
        });
      } else if (action.kind === 'acquire') {
        supplies.push({
          id: `${action.id}:${svc.requirementId}`,
          requirementId: svc.requirementId,
          qty: svc.qty,
          arrivalAt: action.promisedAt,
          qualityOk: true,
          source: 'supplier',
          evidenceIds: action.evidenceIds,
        });
      } else if (action.kind === 'split_combine') {
        supplies.push({
          id: `${action.id}:${svc.requirementId}`,
          requirementId: svc.requirementId,
          qty: svc.qty,
          arrivalAt: action.splitAt ?? snapshot.now,
          qualityOk: true,
          source: 'inbound',
          evidenceIds: action.evidenceIds,
        });
      }
    }
  }
  return supplies;
}

function finalisePlan(ctx: PlanContext, actions: RecoveryAction[]): RecoveryPlan {
  const { snapshot, incident } = ctx;
  const supplies = deriveSupplies(actions, snapshot);
  const excludedShipments = new Set(
    actions
      .filter((a): a is ProtectAction => a.kind === 'protect_restrict' && a.scope === 'shipment')
      .map((a) => a.scopeId),
  );
  const excludedBatches = new Set<string>();
  for (const action of actions) {
    if (action.kind === 'protect_restrict' && action.scope === 'batch') excludedBatches.add(action.scopeId);
    if (action.kind === 'protect_restrict' && action.scope === 'shipment') {
      const shipment = snapshot.shipments.find((s) => s.id === action.scopeId);
      for (const line of shipment?.cargo ?? []) excludedBatches.add(line.batchId);
    }
  }
  const scenarios: Scenario[] = [
    {
      id: 'nominal',
      name: 'Nominal execution',
      kind: 'nominal',
      probability: 0.7,
      travelMultiplier: 1,
      supplierReliability: 1,
      temperatureDriftCPerMin: 0.02,
      laborAvailability: 1,
    },
    {
      id: 'adverse',
      name: 'Adverse execution',
      kind: 'adverse',
      probability: 0.3,
      travelMultiplier: 1.35,
      supplierReliability: 0.6,
      temperatureDriftCPerMin: 0.1,
      laborAvailability: 0.7,
    },
  ];

  const perScenario = scenarios.map((scenario) => {
    const projection = projectNetwork(snapshot, scenarioSupplies(supplies, scenario), {
      excludedShipments,
      excludedBatches,
    });
    const sums = classifyShortfalls(projection, snapshot.requirements);
    const cost = actions.reduce((n, a) => n + a.cost, 0);
    const tuple: ObjectiveTuple = {
      ...sums,
      cost,
      churn: actions.filter((a) => a.kind === 'reroute' || a.kind === 'protect_restrict').length,
    };
    return { scenarioId: scenario.id, tuple };
  });

  const worst = worstObjective(perScenario.map((s) => s.tuple));
  const expected = aggregateService(actions);
  const evidenceCut = snapshot.now;
  const searchStats = {
    nodes: actions.length,
    hops: actions.length,
    cut: ctx.sequence,
    combinations: 1,
    elapsedMs: 0,
  };
  const authorityOk = actions.every((a) => a.authorityRole !== 'operator' || a.cost === 0);
  const coverage: CoverageReport = {
    temporal: 'bounded_horizon',
    spatial: snapshot.locations.length > 0 ? 'complete' : 'insufficient_information',
    evidence: actions.every((a) => a.evidenceIds.length > 0) ? 'verified' : 'partial',
    authority: authorityOk ? 'sufficient' : 'requires_supervisor',
    notes: [
      `horizon ${snapshot.policy.horizonHours}h`,
      `scenarios ${scenarios.map((s) => s.id).join(', ')}`,
      ...projectionNotes(actions),
    ],
  };
  const signature = stableHash({
    revision: snapshot.version,
    incident: incident.id,
    actions: actions.map((a) => ({
      id: a.id,
      kind: a.kind,
      service: a.expectedService,
      claims: a.resourceClaims,
      cost: a.cost,
    })),
    worst,
  });
  const id = `plan:${incident.id}:${actions
    .map((a) => a.kind)
    .sort()
    .join('+')}:${signature.slice(0, 10)}`;
  return {
    id,
    incidentId: incident.id,
    version: 1,
    status: 'proposed',
    actions,
    expectedService: expected,
    scenarios,
    objectiveByScenario: perScenario,
    worstObjective: worst,
    coverage,
    searchStats,
    deferralHours: 0,
    tieBreakKey: `${incident.id}:${actions.length}:${signature}`,
    evidenceCut,
    snapshotVersion: snapshot.version,
    createdAt: snapshot.now,
    signature,
  };
}

function aggregateService(actions: RecoveryAction[]): { requirementId: ID; qty: Kg }[] {
  const map = new Map<ID, Kg>();
  for (const action of actions) {
    for (const svc of action.expectedService) {
      map.set(svc.requirementId, (map.get(svc.requirementId) ?? 0) + svc.qty);
    }
  }
  return [...map.entries()]
    .map(([requirementId, qty]) => ({ requirementId, qty }))
    .sort((a, b) => a.requirementId.localeCompare(b.requirementId));
}

function projectionNotes(actions: RecoveryAction[]): string[] {
  const notes: string[] = [];
  for (const action of actions) {
    if (action.kind === 'acquire' && action.expectedService.length === 0) {
      notes.push(`draft ${action.id} blocked: lead time exceeds requirement window`);
    }
    if (action.kind === 'investigate_verify') notes.push(`investigation deadline ${action.deadline}`);
  }
  if (actions.some((a) => a.kind === 'protect_restrict')) notes.push('held cargo excluded from ordinary fulfilment');
  return notes;
}

// Read-only replenishment suggestions exist before the first recovery cycle.
// Each draft is an alternative, never a stock promise or a supplier order.
export function replenishmentDrafts(snapshot: NetworkSnapshot) {
  const projection = projectNetwork(snapshot);
  return snapshot.requirements.flatMap((req) => {
    const gap = projection.byId.get(req.id)?.gapAtDeadline ?? 0;
    const destination = locationOf(snapshot, req.locationId);
    if (!destination || !gap) return [];
    const hubs = snapshot.locations
      .filter(
        (l) =>
          l.id !== destination.id &&
          (['hub', 'warehouse'].includes(l.kind) ||
            (['cold_store', 'farm'].includes(l.kind) &&
              snapshot.holdings.some(
                (h) =>
                  h.locationId === l.id &&
                  h.onHand > 0 &&
                  snapshot.batches.some((b) => b.id === h.batchId && b.productId === req.productId),
              ))),
      )
      .sort((a, b) => roadKm(a, destination) - roadKm(b, destination) || a.id.localeCompare(b.id));
    const skipped: string[] = [];
    for (const hub of hubs) {
      const arrive = addMinutes(
        arriveAt(snapshot.now, travelMinutes(hub, destination, snapshot.policy), snapshot.policy),
        snapshot.policy.inspectionMinutes,
      );
      const lots = snapshot.batches
        .filter(
          (b) => b.productId === req.productId && b.state === 'available' && parseISO(b.expiresAt) > parseISO(arrive),
        )
        .map((b) => ({ id: b.id, qty: donorSurplus(snapshot, b.id, hub.id) }))
        .filter((b) => b.qty > 0)
        .sort((a, b) => b.qty - a.qty || a.id.localeCompare(b.id));
      const vehicle = findVehicle(
        snapshot,
        hub.id,
        snapshot.now,
        arrive,
        gap,
        productOf(snapshot, req.productId)?.category !== 'dry',
      );
      const reason = !lots.length
        ? 'no surplus'
        : !vehicle
          ? 'no suitable vehicle'
          : parseISO(arrive) > parseISO(req.latestAt)
            ? 'too late'
            : '';
      if (reason) {
        skipped.push(hub.id + ' · ' + reason);
        continue;
      }
      return [
        {
          requirementId: req.id,
          source: hub.id,
          km: Math.round(roadKm(hub, destination)),
          qty: Math.min(gap, lots[0].qty, vehicle?.capacityKg ?? 0),
          skipped,
        },
      ];
    }
    return [{ requirementId: req.id, source: '', km: 0, qty: 0, skipped }];
  });
}
