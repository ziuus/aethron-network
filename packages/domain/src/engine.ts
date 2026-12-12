import { competes } from './conflicts.js';
import type {
  AlertView,
  Incident,
  NetworkSnapshot,
  ObjectiveTuple,
  RecoveryPlan,
  Requirement,
  TelemetrySample,
} from '@sc/contracts';
import { detectAll } from './detection.js';
import { buildPlanCandidates, type PlanContext } from './candidates.js';
import { validatePlan } from './validate.js';
import { compareObjectives } from './objectives.js';
import { classifyShortfalls, projectNetwork } from './projection.js';
import { priorityRank } from './projection.js';
import { parseISO } from './time.js';

export interface CycleResult {
  incidents: Incident[];
  alerts: AlertView[];
  plans: RecoveryPlan[];
  selected: RecoveryPlan[];
  baseline: ObjectiveTuple;
  baselineByRequirement: { requirementId: string; gap: number }[];
  notes: string[];
  stats: {
    incidents: number;
    candidates: number;
    validated: number;
    selected: number;
    skills: string[];
  };
}

function baselineObjective(snapshot: NetworkSnapshot): {
  tuple: ObjectiveTuple;
  gaps: { requirementId: string; gap: number }[];
} {
  const projection = projectNetwork(snapshot);
  const sums = classifyShortfalls(projection, snapshot.requirements);
  return {
    tuple: { ...sums, cost: 0, churn: 0 },
    gaps: projection.requirements
      .filter((p) => p.gapAtDeadline > 0)
      .map((p) => ({ requirementId: p.requirementId, gap: p.gapAtDeadline }))
      .sort((a, b) => a.requirementId.localeCompare(b.requirementId)),
  };
}

/** Stable incident priority: severity, then deadline, then id. */
function incidentOrder(a: Incident, b: Incident, requirements: Requirement[]): number {
  const rank = (sev: Incident['severity']) => ({ critical: 0, urgent: 1, warning: 2, info: 3 })[sev];
  const r = rank(a.severity) - rank(b.severity);
  if (r !== 0) return r;
  const deadline = (inc: Incident) => {
    const reqs = inc.affectedRequirementIds
      .map((id) => requirements.find((x) => x.id === id))
      .filter((x): x is Requirement => !!x);
    if (reqs.length === 0) return Number.POSITIVE_INFINITY;
    return Math.min(...reqs.map((x) => parseISO(x.latestAt)));
  };
  const d = deadline(a) - deadline(b);
  if (d !== 0) return d;
  return a.id.localeCompare(b.id);
}

/**
 * The single decision cycle: detect → compose candidates → bounded scenarios →
 * lexicographic selection → independent validation. Pure; no dispatch happens.
 */
export function runCycle(
  snapshot: NetworkSnapshot,
  samples: Map<string, TelemetrySample[]> = new Map(),
  options: { maxIncidents?: number; maxCandidatesPerIncident?: number } = {},
): CycleResult {
  const detection = detectAll(snapshot, samples);
  const incidents = [...detection.incidents]
    .sort((a, b) => incidentOrder(a, b, snapshot.requirements))
    .slice(0, options.maxIncidents ?? 12);

  const plans: RecoveryPlan[] = [];
  const selected: RecoveryPlan[] = [];
  const notes: string[] = [];
  const skills = new Set<string>();
  let sequence = 0;

  for (const incident of incidents) {
    const ctx: PlanContext = { snapshot, incident, sequence };
    const candidates = buildPlanCandidates(ctx).slice(0, options.maxCandidatesPerIncident ?? 20);
    for (const plan of candidates) {
      sequence += 1;
      const validation = validatePlan(snapshot, plan);
      plan.validation = validation;
      if (validation.passed) {
        plan.status = 'validated';
      } else {
        plan.status = 'rejected';
        notes.push(`${plan.id} rejected: ${validation.rejectedBy}`);
      }
      for (const action of plan.actions) skills.add(action.kind);
      plans.push(plan);
    }
    const valid = plans
      .filter(
        (p) =>
          p.incidentId === incident.id &&
          p.validation?.passed &&
          !p.actions.some((a) => a.kind === 'acquire' && a.draft),
      )
      .sort((a, b) => {
        const c = compareObjectives(a.worstObjective, b.worstObjective);
        if (c !== 0) return c;
        const deferral = a.deferralHours - b.deferralHours;
        if (deferral !== 0) return deferral;
        return a.tieBreakKey.localeCompare(b.tieBreakKey);
      });
    const best = valid.find((candidate) => !selected.some((other) => competes(candidate, other)));
    if (!best && valid.length) notes.push(`resource or demand already covered for ${incident.id}`);
    if (best) {
      selected.push(best);
    } else if (incidents.length > 0) {
      notes.push(`no valid plan for ${incident.id}; explicit plan gap`);
    }
  }

  // Incidents without new candidates still emit their earlier open plan if any.
  for (const incident of incidents) {
    if (selected.some((p) => p.incidentId === incident.id)) continue;
    const existing = snapshot.plans
      .filter(
        (p) =>
          p.incidentId === incident.id &&
          p.snapshotVersion === snapshot.version &&
          !p.actions.some((a) => a.kind === 'acquire') &&
          (p.status === 'authorized' || p.status === 'reserved' || p.status === 'validated'),
      )
      .sort((a, b) => compareObjectives(a.worstObjective, b.worstObjective))[0];
    if (existing && !selected.some((other) => competes(existing, other))) selected.push(existing);
  }

  const baseline = baselineObjective(snapshot);
  return {
    incidents,
    alerts: detection.alerts.filter((a) => incidents.some((i) => i.id === a.incidentId)),
    plans,
    selected,
    baseline: baseline.tuple,
    baselineByRequirement: baseline.gaps,
    notes,
    stats: {
      incidents: incidents.length,
      candidates: plans.length,
      validated: plans.filter((p) => p.validation?.passed && !p.actions.some((a) => a.kind === 'acquire' && a.draft))
        .length,
      selected: selected.length,
      skills: [...skills].sort(),
    },
  };
}

/**
 * Scoped emergency preemption. Historical misses are never prospective credit;
 * a still-fulfillable protected commitment is only moved with explicit authority.
 */
export interface PreemptionInput {
  emergencyRequirementId: string;
  protectedRequirementId: string;
  qty: number;
  hasAuthority: boolean;
  crediblePolicyEvidence: boolean;
}

export interface PreemptionDecision {
  allowed: boolean;
  movedQty: number;
  reason: string;
  requireSupervisor: boolean;
}

export function evaluatePreemption(snapshot: NetworkSnapshot, input: PreemptionInput): PreemptionDecision {
  const emergency = snapshot.requirements.find((r) => r.id === input.emergencyRequirementId);
  const protectedReq = snapshot.requirements.find((r) => r.id === input.protectedRequirementId);
  if (!emergency || !protectedReq) {
    return { allowed: false, movedQty: 0, reason: 'requirement not found', requireSupervisor: true };
  }
  if (priorityRank(emergency.priority) > priorityRank('critical')) {
    return {
      allowed: false,
      movedQty: 0,
      reason: 'emergency tier does not justify preemption',
      requireSupervisor: true,
    };
  }
  if (!protectedReq.protected) {
    return { allowed: true, movedQty: input.qty, reason: 'claim is not protected', requireSupervisor: false };
  }
  if (!input.crediblePolicyEvidence) {
    return { allowed: false, movedQty: 0, reason: 'no credible policy evidence; hold claim', requireSupervisor: true };
  }
  if (!input.hasAuthority) {
    return {
      allowed: false,
      movedQty: 0,
      reason: 'preemption requires scoped supervisor authority',
      requireSupervisor: true,
    };
  }
  return {
    allowed: true,
    movedQty: input.qty,
    reason: 'scoped emergency authority with credible policy evidence',
    requireSupervisor: false,
  };
}
