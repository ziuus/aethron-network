import type {
  AuthorizationResult,
  DeliveryStatusAction,
  DispatchIntent,
  DomainEvent,
  ExecutionReport,
  NetworkSnapshot,
  RawTelemetryEvent,
  ReconciliationResult,
  RecoveryPlan,
  ReservationResult,
  Role,
  ShipmentStatus,
} from '@sc/contracts';
import type { CycleResult } from '@sc/domain';

export interface Actor {
  id: string;
  role: Role;
  permissions: string[];
  scope?: string[];
}

export interface ExecuteResult {
  reports: ExecutionReport[];
  reconciliations: ReconciliationResult[];
  events: DomainEvent[];
  duplicates: string[];
}

export interface IngestResult {
  accepted: number;
  duplicates: number;
  incidentIds: string[];
}

export interface ApiStore {
 readonly team?:import('./team.js').Team;
  readonly kind: 'memory' | 'postgres';
  loadSnapshot(): Promise<NetworkSnapshot>;
  saveCycle(result: CycleResult, source?: NetworkSnapshot): Promise<void>;
  getPlan(id: string): Promise<RecoveryPlan | undefined>;
  savePlan(plan: RecoveryPlan): Promise<void>;
  reserve(planId: string, actor: Actor): Promise<ReservationResult>;
  authorize(planId: string, actor: Actor): Promise<AuthorizationResult>;
  dispatch(planId: string): Promise<DispatchIntent[]>;
  execute(planId: string, options: { partialQty?: number }): Promise<ExecuteResult>;
  telemetryHistory(): Promise<Map<string, RawTelemetryEvent[]>>;
  ingestTelemetry(events: RawTelemetryEvent[]): Promise<IngestResult>;
  acknowledgeIncident(id: string, actor: Actor): Promise<boolean>;
  audit(actor: Actor, action: string, subject: string, detail: Record<string, unknown>): Promise<void>;
  auditEntries(): unknown[] | Promise<unknown[]>;
  initialize?(s:NetworkSnapshot,expected:'live'|'simulation'):Promise<void>;
  sandbox?(action:'reset'|'advance'|'shortage'|'failure'|'delay'|'surge',baseline?:NetworkSnapshot,advanceMinutes?:number):Promise<void>;
  updateShipmentStatus?(
    shipmentId: string,
    driverId: string,
    action: DeliveryStatusAction,
    note?: string,
  ): Promise<
    | { ok: true; status: ShipmentStatus; held: boolean; arrivedAt?: string }
    | { ok: false; status: number; error: string }
  >;
  receiveShipment?(
    shipmentId: string,
    actor: Actor,
    note?: string,
  ): Promise<
    | { ok: true; verifiedQty: number; requirementUpdates: number }
    | { ok: false; status: number; error: string }
  >;
  addLiveRecord?(kind: import('./onboard.js').RecordKind, data: Record<string, unknown>, actor: Actor): Promise<void>;
  resetDemo?(): void;
  close(): Promise<void>;
}
