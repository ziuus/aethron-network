import type {
  AuthorizationResult,
  DispatchIntent,
  NetworkSnapshot,
  RawTelemetryEvent,
  RecoveryPlan,
  ReservationResult,
  Role,
} from '@sc/contracts';
import type { CycleResult } from '@sc/domain';
import {
  authorizePlan,
  buildDispatchSequence,
  detectAll,
  demoSnapshot,
  executePlan,
  simulateCompletion,
  simulateReservation,
  stableHash,
} from '@sc/domain';
import type { Actor, ApiStore, ExecuteResult, IngestResult } from './store.js';

function clone<T>(value: T): T {
  return structuredClone(value);
}

interface AuditEntry {
  at: string;
  actor: string;
  role: Role;
  action: string;
  subject: string;
  detail: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export class MemoryStore implements ApiStore {
  readonly kind = 'memory' as const;
  private snapshot: NetworkSnapshot;
  private readonly plans = new Map<string, RecoveryPlan>();
  private readonly telemetry = new Map<string, RawTelemetryEvent[]>();
  private readonly processed = new Set<string>();
  private readonly auditLog: AuditEntry[] = [];
  private readonly ledger = { processed: new Set<string>() };

  constructor(seed: NetworkSnapshot) {
    this.snapshot = clone(seed);
    for (const plan of seed.plans) this.plans.set(plan.id, clone(plan));
  }

  async sandbox(action:'reset'|'advance'|'shortage'|'failure'|'delay',baseline?:NetworkSnapshot){
    if(action==='reset'){this.resetDemo();if(baseline)this.snapshot=clone({...baseline,version:this.snapshot.version});return}
    this.releaseUnsent();
    const s=this.snapshot;
    if(action==='advance')s.now=new Date(Date.parse(s.now)+900000).toISOString();
    if(action==='failure')for(const r of s.resources)if(r.kind==='vehicle')r.availableFrom=r.availableTo;
    if(action==='shortage')for(const h of s.holdings)h.unavailable=h.onHand-h.encumbered-h.reserved;
    if(action==='delay'){
      const sh=s.shipments.find((x)=>x.status==='in_transit');
      if(sh){sh.status='delayed';sh.etaAt=new Date(Date.parse(sh.etaAt)+5_400_000).toISOString();}
    }
    s.version++;
  }

  resetDemo(): void {
    const version = this.snapshot.version + 1;
    this.snapshot = clone({ ...demoSnapshot(), version });
    this.plans.clear();
    this.telemetry.clear();
    this.processed.clear();
    this.ledger.processed.clear();
  }

  async loadSnapshot(): Promise<NetworkSnapshot> {
    return clone({ ...this.snapshot, plans: [...this.plans.values()] });
  }

  async saveCycle(result: CycleResult): Promise<void> {
    for (const incident of result.incidents) {
      const index = this.snapshot.incidents.findIndex((i) => i.id === incident.id);
      if (index >= 0) this.snapshot.incidents[index] = clone(incident);
      else this.snapshot.incidents.push(clone(incident));
    }
    for (const plan of result.plans) if (!this.plans.has(plan.id)) this.plans.set(plan.id, clone(plan));
    this.snapshot.plans = [...this.plans.values()];
  }

  async getPlan(id: string): Promise<RecoveryPlan | undefined> {
    const plan = this.plans.get(id);
    return plan ? clone(plan) : undefined;
  }

  async savePlan(plan: RecoveryPlan): Promise<void> {
    this.plans.set(plan.id, clone(plan));
    this.snapshot.plans = [...this.plans.values()];
  }

  async reserve(planId: string, actor: Actor): Promise<ReservationResult> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`unknown plan ${planId}`);
    const existing = this.processed.has(`reserve:${planId}`);
    if (existing && plan.reservation?.status === 'reserved') return clone(plan.reservation);

    const result = simulateReservation(this.snapshot, plan);
    if (result.status === 'rejected') {
      plan.reservation = clone(result);
      plan.status = 'rejected';
      await this.savePlan(plan);
      await this.audit(actor, 'plan.reserve.rejected', planId, { reason: result.reason });
      return clone(result);
    }

    for (const line of result.stock) {
      const holding = this.snapshot.holdings.find(
        (h) => h.batchId === line.batchId && h.locationId === line.locationId,
      );
      if (!holding) throw new Error(`holding disappeared ${line.batchId}@${line.locationId}`);
      holding.reserved += line.qty;
      if (holding.reserved + holding.encumbered + holding.unavailable > holding.onHand) {
        throw new Error(`quantity conservation violated for ${line.batchId}`);
      }
    }
    for (const action of plan.actions) {
      action.resourceClaims.forEach((claim, index) => {
        const id = `claim:${plan.id}:${action.id}:${index}`;
        if (!this.snapshot.claims.some((c) => c.id === id)) {
          this.snapshot.claims.push({
            id,
            resourceId: claim.resourceId,
            start: claim.start,
            end: claim.end,
            planId,
            actionId: action.id,
            status: 'reserved',
          });
        }
      });
    }
    plan.reservation = clone(result);
    plan.status = 'reserved';
    this.processed.add(`reserve:${planId}`);
    await this.savePlan(plan);
    await this.audit(actor, 'plan.reserved', planId, { stock: result.stock, spend: result.spend });
    return clone(result);
  }

  async authorize(planId: string, actor: Actor): Promise<AuthorizationResult> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`unknown plan ${planId}`);
    const result = authorizePlan(this.snapshot, plan, actor);
    plan.authorization = clone(result);
    plan.status = result.decision === 'authorized' ? 'authorized' : plan.status;
    await this.savePlan(plan);
    await this.audit(actor, `plan.${result.decision}`, planId, { reason: result.reason });
    return clone(result);
  }

  async dispatch(planId: string): Promise<DispatchIntent[]> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`unknown plan ${planId}`);
    if (plan.dispatch?.length) return [];
    const intents = buildDispatchSequence(this.snapshot, plan);
    plan.dispatch = clone(intents);
    if (intents.length > 0) plan.status = 'dispatched';
    await this.savePlan(plan);
    return clone(intents);
  }

  async execute(planId: string, options: { partialQty?: number }): Promise<ExecuteResult> {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`unknown plan ${planId}`);
    if (!plan.dispatch?.length || this.processed.has(`execute:${planId}`)) {
      return { reports: [], reconciliations: [], events: [], duplicates: [`execute:${planId}`] };
    }
    const inputs = simulateCompletion(this.snapshot, plan, options);
    const result = executePlan(this.snapshot, plan, inputs, this.ledger);
    if (result.reports.length === 0) {
      return { reports: [], reconciliations: [], events: [], duplicates: [] };
    }
    this.snapshot = {
      ...result.snapshot,
      version: this.snapshot.version + 1,
      plans: [...this.plans.values()],
      incidents: result.snapshot.incidents,
    };
    const failed = result.reports.some((r) => r.outcome === 'failed');
    const partial = result.reports.some((r) => r.outcome === 'partial');
    plan.reports = result.reports;
    plan.status = failed ? 'failed' : partial ? 'partially_executed' : 'verified';
    this.releaseUnsent();
    this.processed.add(`execute:${planId}`);
    await this.savePlan(plan);
    return {
      reports: result.reports,
      reconciliations: result.reconciliations,
      events: result.events,
      duplicates: result.duplicates,
    } as ExecuteResult;
  }

  async telemetryHistory() {
    return clone(this.telemetry);
  }

  // A revision invalidates outstanding recommendations. Never unwind sent work.
  private releaseUnsent() {
    for (const plan of this.plans.values()) {
      if (
        plan.dispatch?.length ||
        !['authorized', 'reserved'].includes(plan.status) ||
        plan.reservation?.status !== 'reserved'
      )
        continue;
      for (const line of plan.reservation.stock) {
        const h = this.snapshot.holdings.find((x) => x.batchId === line.batchId && x.locationId === line.locationId);
        if (!h || h.reserved < line.qty) throw new Error('Reservation ledger mismatch');
        h.reserved -= line.qty;
      }
      for (const claim of this.snapshot.claims) if (claim.planId === plan.id) claim.status = 'released';
      plan.status = 'superseded';
      plan.reservation = { ...plan.reservation, status: 'rejected', reason: 'revision changed' };
    }
  }

  async ingestTelemetry(events: RawTelemetryEvent[]): Promise<IngestResult> {
    let accepted = 0;
    let duplicates = 0;
    for (const event of events) {
      if (this.processed.has(`telemetry:${event.eventId}`)) {
        duplicates += 1;
        continue;
      }
      this.processed.add(`telemetry:${event.eventId}`);
      accepted += 1;
      const list = this.telemetry.get(event.shipmentId) ?? [];
      if (!list.some((e) => e.eventId === event.eventId)) list.push(clone(event));
      list.sort((a, b) => a.observedAt.localeCompare(b.observedAt) || a.seq - b.seq);
      this.telemetry.set(event.shipmentId, list);
      const shipment = this.snapshot.shipments.find((s) => s.id === event.shipmentId);
      if (shipment) {
        const latest = list[list.length - 1];
        if (!shipment.lastPingAt || latest.observedAt >= shipment.lastPingAt) {
          shipment.temperatureC = latest.tempC;
          shipment.lastPingAt = latest.observedAt;
        }
        if (
          shipment.cargo.some((line) =>
            this.snapshot.products.some(
              (p) => p.id === line.productId && (event.tempC < p.tempMinC || event.tempC > p.tempMaxC),
            ),
          )
        )
          shipment.qualityHold = true;
      }
    }
    if (!accepted) return { accepted, duplicates, incidentIds: [] };
    this.snapshot.version += 1;
    this.releaseUnsent();
    const detection = detectAll(this.snapshot, this.telemetry);
    for (const incident of detection.incidents) {
      const index = this.snapshot.incidents.findIndex((i) => i.id === incident.id);
      if (index >= 0) this.snapshot.incidents[index] = clone(incident);
      else this.snapshot.incidents.push(clone(incident));
    }
    return { accepted, duplicates, incidentIds: detection.incidents.map((i) => i.id) };
  }

  async acknowledgeIncident(id: string, actor: Actor): Promise<boolean> {
    const incident = this.snapshot.incidents.find((i) => i.id === id);
    if (!incident) return false;
    incident.status = 'investigating';
    await this.audit(actor, 'incident.acknowledged', id, {});
    return true;
  }

  async audit(actor: Actor, action: string, subject: string, detail: Record<string, unknown>): Promise<void> {
    const prevHash = this.auditLog.at(-1)?.hash ?? 'GENESIS';
    const body = { at: this.snapshot.now, actor: actor.id, role: actor.role, action, subject, detail, prevHash };
    const hash = stableHash(body);
    this.auditLog.push({ ...body, hash });
  }

  auditEntries(): AuditEntry[] {
    // Match the persistent store, including entries sharing a simulation timestamp.
    return clone(this.auditLog.slice(-100).reverse());
  }

  async close(): Promise<void> {}
}

export type { AuditEntry };
