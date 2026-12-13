import type {
  AuthorizationResult,
  DispatchIntent,
  DomainEvent,
  ExecutionReport,
  NetworkSnapshot,
  RawTelemetryEvent,
  ReconciliationResult,
  RecoveryPlan,
  ReservationResult,
  Role,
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
  readonly kind: 'memory' | 'postgres';
  loadSnapshot(): Promise<NetworkSnapshot>;
  saveCycle(result: CycleResult): Promise<void>;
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
  sandbox?(action:'reset'|'advance'|'shortage'|'failure'|'delay',baseline?:NetworkSnapshot):Promise<void>;
  resetDemo?(): void;
  close(): Promise<void>;
}
