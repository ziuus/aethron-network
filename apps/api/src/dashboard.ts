import type {
  AlertView,
  DashboardSnapshot,
  Incident,
  KpiSummary,
  NetworkSnapshot,
  RecoveryPlan,
} from '@sc/contracts';
import { classifyShortfalls, projectNetwork, stableHash } from '@sc/domain';

function alertFor(incident: Incident, plans: RecoveryPlan[], version: number): AlertView {
  // A past plan may still be validated (or dispatched) in the history, but it
  // must not be advertised as the alert's current recovery option.
  const eligible = plans.filter(
    (p) =>
      p.incidentId === incident.id &&
      p.snapshotVersion === version &&
      p.validation?.passed &&
      !p.validation.gates.some((gate) => !gate.passed) &&
      !p.actions.some((action) => action.kind === 'acquire') &&
      !p.reports?.length &&
      ['validated', 'reserved', 'authorized', 'dispatched'].includes(p.status),
  );
  const plan = eligible.find((p) => p.recommended) ?? eligible[0];
  return {
    id: `alert:${incident.id}`,
    incidentId: incident.id,
    severity: incident.severity,
    title: incident.kind.replace(/_/g, ' '),
    detail: incident.summary,
    at: incident.detectedAt,
    requirementIds: incident.affectedRequirementIds,
    planId: plan?.id,
    acknowledged: incident.status !== 'open',
    quadrant: {
      cause: incident.cause,
      impact: incident.affectedRequirementIds.length > 1 ? 'cascading' : 'local',
    },
  };
}

export function buildDashboard(snapshot: NetworkSnapshot): DashboardSnapshot {
  const projection = projectNetwork(snapshot);
  const gaps = classifyShortfalls(projection, snapshot.requirements);
  const requested = snapshot.requirements.reduce((n, r) => n + r.qtyRequested, 0);
  const served = snapshot.requirements.reduce((n, r) => n + r.servedQty, 0);
  const open = snapshot.requirements.filter((r) => r.status === 'open' || r.status === 'partially_served');
  const plans = snapshot.plans;
  const kpis: KpiSummary = {
    openRequirements: open.length,
    atRiskRequirements: projection.requirements.filter((p) => p.gapAtDeadline > 0).length,
    protectedBreaches: gaps.protectedBreach,
    unservedKg: Math.round(projection.requirements.reduce((n, p) => n + p.gapAtDeadline, 0)),
    onTimePct: requested === 0 ? 100 : Math.round((served / requested) * 1000) / 10,
    activeShipments: snapshot.shipments.filter((s) => s.status === 'in_transit' || s.status === 'planned').length,
    openIncidents: snapshot.incidents.filter((i) => i.status !== 'resolved' && i.status !== 'closed_unverified').length,
    coldChainRisk: snapshot.incidents.filter((i) => i.kind === 'cold_excursion' && i.status !== 'resolved').length,
    wasteKg: 0,
    recoveryCost: plans
      .filter((p) => ['reserved', 'authorized', 'dispatched', 'verified'].includes(p.status))
      .reduce((n, p) => n + p.actions.reduce((m, a) => m + a.cost, 0), 0),
  };
  return {
    version: snapshot.version,
    generatedAt: snapshot.now,
    kpis,
    requirements: snapshot.requirements,
    shipments: snapshot.shipments,
    alerts: snapshot.incidents
      .filter((i) => i.status !== 'resolved' && i.status !== 'closed_unverified')
      .map((i) => alertFor(i, plans, snapshot.version))
      .sort((a, b) => a.at.localeCompare(b.at)),
    plans,
    holdings: snapshot.holdings,
    locations: snapshot.locations,
    products: snapshot.products,
    incidents: snapshot.incidents,
    coverage: 'bounded_horizon',
    eventCursor: stableHash({ version: snapshot.version, plans: plans.map((p) => [p.id, p.status]) }),
  };
}
