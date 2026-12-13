/**
 * Shared contracts for every process in the platform.
 * Domain, transport and view types live here so web, native, API and BFF cannot drift.
 */

export type ID = string;
export type ISODateTime = string; // UTC ISO-8601 with offset, e.g. 2026-11-12T12:00:00.000Z
export type Miles = number;
export type Kg = number;
export type MinorUnits = number; // exact integer cents

// ---------------------------------------------------------------------------
// Reference / master data
// ---------------------------------------------------------------------------

export type LocationKind = 'farm' | 'hub' | 'cold_store' | 'warehouse' | 'retail' | 'market' | 'kitchen';

export interface Location {
  id: ID;
  name: string;
  kind: LocationKind;
  lat: number;
  lon: number;
  region: string;
  /** Storage capacity used for physical plausibility checks. */
  capacityKg: number;
  docks: number;
}

export type ProductCategory = 'fresh_produce' | 'dairy' | 'pharma' | 'frozen' | 'dry';

export interface Product {
  id: ID;
  name: string;
  unit: string;
  category: ProductCategory;
  tempMinC: number;
  tempMaxC: number;
  shelfLifeHours: number;
  unitValue: MinorUnits;
  substituteFor: ID[];
}

export type BatchState = 'available' | 'quality_hold' | 'quarantined' | 'expired' | 'consumed';

export interface Batch {
  id: ID;
  productId: ID;
  lot: string;
  qty: Kg;
  locationId: ID;
  producedAt: ISODateTime;
  expiresAt: ISODateTime;
  state: BatchState;
  unitCost: MinorUnits;
  /** Temperature evidence latest known, if any. */
  latestTempC?: number;
  lastTempAt?: ISODateTime;
}

export interface Holding {
  batchId: ID;
  locationId: ID;
  /** Physical quantity. Never negative. */
  onHand: Kg;
  /** Quantity already promised to a dispatched/authorized plan. */
  encumbered: Kg;
  /** Quantity reserved but not yet dispatched. */
  reserved: Kg;
  /** Units excluded from ordinary service (hold/quarantine/expiry). */
  unavailable: Kg;
}

// ---------------------------------------------------------------------------
// Fleet + telemetry
// ---------------------------------------------------------------------------

export type ShipmentStatus = 'planned' | 'in_transit' | 'delayed' | 'arrived' | 'diverted' | 'cancelled';

export interface CargoLine {
  batchId: ID;
  productId: ID;
  qty: Kg;
  /** Portion of the line already verified as usable at destination. */
  verifiedQty: Kg;
}

export interface Shipment {
  qualityHold?: boolean;
  position?: { lat: number; lon: number; observedAt: ISODateTime };
  id: ID;
  vehicleId: ID;
  originLocationId: ID;
  destinationLocationId: ID;
  departAt: ISODateTime;
  etaAt: ISODateTime;
  arrivedAt?: ISODateTime;
  status: ShipmentStatus;
  cargo: CargoLine[];
  reefer: boolean;
  temperatureC?: number;
  lastPingAt?: ISODateTime;
  distanceKm: number;
  driver: string;
  /** Supplier/fallback shipment origin, for provenance. */
  source: 'own' | 'supplier' | 'emergency';
  notes?: string;
}

export interface TelemetrySample {
  eventId: ID;
  shipmentId: ID;
  observedAt: ISODateTime;
  recordedAt: ISODateTime;
  tempC: number;
  lat: number;
  lon: number;
  seq: number;
  source: 'device' | 'driver_app' | 'manual';
}

// ---------------------------------------------------------------------------
// Requirements — the centre of the model
// ---------------------------------------------------------------------------

export type Priority = 'life_safety' | 'critical' | 'essential' | 'standard';

export interface Requirement {
  id: ID;
  demandOwner: string;
  customer: string;
  locationId: ID;
  productId: ID;
  qtyRequested: Kg;
  earliestAt: ISODateTime;
  latestAt: ISODateTime;
  priority: Priority;
  /** Contractually protected against discretionary preemption. */
  protected: boolean;
  /** Units already served in-window (verified usable). */
  servedQty: Kg;
  /** Units served after the window; never counted as on-time credit. */
  lateServedQty: Kg;
  /** First-missed units; monotonic, reduced only by explicit reconciliation. */
  historicalMissQty: Kg;
  /** Outstanding backlog beyond the original window. */
  backlogQty: Kg;
  status: 'open' | 'partially_served' | 'fulfilled' | 'missed' | 'cancelled' | 'revised';
  allowedSubstituteProductIds: ID[];
  source: 'contract' | 'order' | 'emergency' | 'forecast';
  unitValue: MinorUnits;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Resources and claims
// ---------------------------------------------------------------------------

export type ResourceKind = 'vehicle' | 'dock' | 'labor' | 'power' | 'cold_capacity';

export interface Resource {
  id: ID;
  kind: ResourceKind;
  name: string;
  locationId?: ID;
  /** Vehicles only. */
  capacityKg?: number;
  reefer?: boolean;
  costPerKm?: MinorUnits;
  /** Dependent assets sharing this resource, e.g. two compressors on one feed. */
  supplies?: ID[];
  availableFrom: ISODateTime;
  availableTo: ISODateTime;
}

export interface ResourceClaim {
  id: ID;
  resourceId: ID;
  /** Interval is half-open [start, end). Overlaps are exclusive. */
  start: ISODateTime;
  end: ISODateTime;
  planId: ID;
  actionId: ID;
  status: 'tentative' | 'reserved' | 'committed' | 'released';
}

// ---------------------------------------------------------------------------
// Evidence + incidents
// ---------------------------------------------------------------------------

export type EvidenceKind = 'telemetry' | 'supplier_ack' | 'manifest' | 'manual' | 'incident' | 'policy' | 'inspection';

export interface Evidence {
  id: ID;
  kind: EvidenceKind;
  subjectId: ID;
  subjectType: 'shipment' | 'batch' | 'location' | 'requirement' | 'resource' | 'plan';
  recordedAt: ISODateTime;
  effectiveAt: ISODateTime;
  payload: Record<string, unknown>;
  source: string;
  confidence: number; // 0..1
  supersedes?: ID;
}

export interface Incident {
  id: ID;
  kind: 'cold_excursion' | 'delay' | 'stockout_risk' | 'invariant' | 'evidence_gap' | 'quality';
  severity: 'info' | 'warning' | 'urgent' | 'critical';
  cause: 'known' | 'suspected' | 'unknown';
  status: 'open' | 'investigating' | 'contained' | 'resolved' | 'closed_unverified';
  detectedAt: ISODateTime;
  shipmentId?: ID;
  locationId?: ID;
  productId?: ID;
  affectedRequirementIds: ID[];
  evidenceIds: ID[];
  summary: string;
  /** Bounded closure labels required by the spec. */
  closure: 'complete' | 'modeled_scope' | 'insufficient_information';
}

// ---------------------------------------------------------------------------
// Actions, plans, objectives
// ---------------------------------------------------------------------------

export type SkillKind =
  | 'reallocate'
  | 'reroute'
  | 'reschedule'
  | 'acquire'
  | 'split_combine'
  | 'protect_restrict'
  | 'reconcile'
  | 'investigate_verify';

export type AuthorityRole = 'operator' | 'supervisor' | 'quality' | 'buyer' | 'dispatcher' | 'demand_owner' | 'admin';

export interface CompletionPredicate {
  kind:
    | 'delivered_quantity'
    | 'temperature_within'
    | 'arrival_by'
    | 'stock_received'
    | 'inspection_released'
    | 'investigation_closed'
    | 'reconciled';
  /** Threshold the predicate is evaluated against. */
  threshold?: number;
  by?: ISODateTime;
  /** Grace before a conditional edge must be treated as failed. */
  deltaSeconds?: number;
  description: string;
}

export interface CorrectionPolicy {
  onPartial: 'replan' | 'reconcile' | 'hold';
  onFailure: 'replan' | 'escalate' | 'hold';
  onDuplicate: 'ignore' | 'flag';
  note: string;
}

export interface ActionCommon {
  id: ID;
  kind: SkillKind;
  summary: string;
  evidenceIds: ID[];
  authorityRole: AuthorityRole;
  idempotencyKey: ID;
  completion: CompletionPredicate;
  correction: CorrectionPolicy;
  /** Requirements and quantities this action claims to serve. */
  expectedService: { requirementId: ID; qty: Kg }[];
  /** Resources exclusively claimed by this action. */
  resourceClaims: { resourceId: ID; start: ISODateTime; end: ISODateTime }[];
  cost: MinorUnits;
  risk: 'low' | 'medium' | 'high';
}

export interface ReallocateAction extends ActionCommon {
  kind: 'reallocate';
  fromLocationId: ID;
  toLocationId: ID;
  batchId: ID;
  qty: Kg;
  vehicleId: ID;
  departAt: ISODateTime;
  arriveAt: ISODateTime;
  donorFloor: Kg;
}

export interface RerouteAction extends ActionCommon {
  kind: 'reroute';
  shipmentId: ID;
  toLocationId: ID;
  newEtaAt: ISODateTime;
  extraKm: number;
}

export interface RescheduleAction extends ActionCommon {
  kind: 'reschedule';
  shipmentId: ID;
  newDepartAt: ISODateTime;
  newEtaAt: ISODateTime;
  reason: string;
}

export interface AcquireAction extends ActionCommon {
  kind: 'acquire';
  supplierId: ID;
  hubId: ID;
  productId: ID;
  qty: Kg;
  promisedAt: ISODateTime;
  unitCost: MinorUnits;
  /** Always true in P0: a draft cannot reserve or dispatch. */
  draft: true;
  fallbackSupplierIds: ID[];
}

export interface SplitCombineAction extends ActionCommon {
  kind: 'split_combine';
  shipmentId: ID;
  addShipmentIds: ID[];
  atLocationId: ID;
  splitAt?: ISODateTime;
}

export interface ProtectAction extends ActionCommon {
  kind: 'protect_restrict';
  scope: 'batch' | 'shipment' | 'location' | 'requirement';
  scopeId: ID;
  restriction: 'quality_hold' | 'quarantine' | 'dispatch_block' | 'reserve';
  until?: ISODateTime;
}

export interface ReconcileAction extends ActionCommon {
  kind: 'reconcile';
  shipmentId?: ID;
  requirementId?: ID;
  verifiedQty: Kg;
  missedQty: Kg;
  revisedPlanId?: ID;
}

export interface InvestigateAction extends ActionCommon {
  kind: 'investigate_verify';
  subjectType: 'shipment' | 'batch' | 'supplier' | 'incident';
  subjectId: ID;
  question: string;
  deadline: ISODateTime;
}

export type RecoveryAction =
  | ReallocateAction
  | RerouteAction
  | RescheduleAction
  | AcquireAction
  | SplitCombineAction
  | ProtectAction
  | ReconcileAction
  | InvestigateAction;

/** Lexicographic objective tuple. Every component is minimised. */
export interface ObjectiveTuple {
  /** Tier 1: units facing imminent severe consequence (safety/quality/legal). */
  imminentSevereHarm: number;
  /** Tier 2: still-prospective critical requirement failures. */
  prospectiveCritical: number;
  /** Tier 3: protected-commitment shortfall units. */
  protectedBreach: number;
  /** Tier 4: unmet demand units in the projected window. */
  unmetDemand: number;
  /** Tier 5: OTIF miss units (late or unserved). */
  otifMiss: number;
  /** Tier 6: resilience exposure (single-source dependency, cold-chain risk). */
  exposure: number;
  /** Tier 7: cost and waste in minor units, normalised to cents. */
  cost: number;
  /** Tier 8: churn / number of changed commitments. */
  churn: number;
}

export interface Scenario {
  id: ID;
  name: string;
  kind: 'nominal' | 'adverse';
  /** Probability mass used only for reporting, never to override the worst tuple. */
  probability: number;
  travelMultiplier: number;
  supplierReliability: number;
  temperatureDriftCPerMin: number;
  laborAvailability: number;
}

export interface CoverageReport {
  temporal: 'complete' | 'bounded_horizon' | 'insufficient_information';
  spatial: 'complete' | 'modeled_scope' | 'insufficient_information';
  evidence: 'verified' | 'partial' | 'insufficient_information';
  authority: 'sufficient' | 'requires_supervisor' | 'denied';
  notes: string[];
}

export interface GateResult {
  predicate: string;
  passed: boolean;
  detail: string;
}

export interface PlanValidation {
  passed: boolean;
  gates: GateResult[];
  rejectedBy?: string;
  validatedAt: ISODateTime;
  validatorVersion: string;
}

export interface ReservationResult {
  planId: ID;
  status: 'reserved' | 'rejected';
  reason?: string;
  stock: { batchId: ID; locationId: ID; qty: Kg }[];
  resourceClaimIds: ID[];
  spend: MinorUnits;
  expiresAt: ISODateTime;
}

export interface AuthorizationResult {
  planId: ID;
  decision: 'authorized' | 'denied' | 'conditional';
  actor: string;
  role: Role;
  reason: string;
  scope: string[];
  at: ISODateTime;
}

export type PlanStatus =
  | 'proposed'
  | 'validated'
  | 'rejected'
  | 'reserved'
  | 'authorized'
  | 'dispatched'
  | 'partially_executed'
  | 'verified'
  | 'failed'
  | 'superseded'
  | 'withheld';

export interface RecoveryPlan {
  id: ID;
  incidentId: ID;
  version: number;
  status: PlanStatus;
  actions: RecoveryAction[];
  expectedService: { requirementId: ID; qty: Kg }[];
  scenarios: Scenario[];
  objectiveByScenario: { scenarioId: ID; tuple: ObjectiveTuple }[];
  worstObjective: ObjectiveTuple;
  coverage: CoverageReport;
  searchStats: { nodes: number; hops: number; cut: number; combinations: number; elapsedMs: number };
  deferralHours: number;
  tieBreakKey: string;
  evidenceCut: ISODateTime;
  snapshotVersion: number;
  validation?: PlanValidation;
  reservation?: ReservationResult;
  authorization?: AuthorizationResult;
  dispatch?: DispatchIntent[];
  reports?: ExecutionReport[];
  recommended?: boolean;
  createdAt: ISODateTime;
  signature: string;
}

export interface DispatchIntent {
  actionId: ID;
  externalId: string;
  channel: 'fleet_api' | 'supplier_portal' | 'wms' | 'manual';
  status: 'sent' | 'acknowledged' | 'rejected' | 'unknown';
  sentAt: ISODateTime;
  payloadDigest: string;
}

export interface ExecutionReport {
  actionId: ID;
  planId: ID;
  outcome: 'completed' | 'partial' | 'failed' | 'unknown';
  deliveredQty: Kg;
  verifiedQty: Kg;
  missedQty: Kg;
  at: ISODateTime;
  evidenceIds: ID[];
  note: string;
}

export interface ReconciliationResult {
  requirementId: ID;
  originalServed: Kg;
  lateServed: Kg;
  historicalMiss: Kg;
  outstanding: Kg;
  status: Requirement['status'];
  replanRequired: boolean;
}

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------

export interface Policy {
  horizonHours: number;
  protectedFloorPct: number;
  maxDeferralHours: number;
  coldUpperC: number;
  coldLowerC: number;
  coldWarningSlopeCPerMin: number;
  decisionLeadMinutes: number;
  /** Physical preparation before loading. */
  prepMinutes: number;
  /** Search bounds (deterministic). */
  maxNodes: number;
  maxHops: number;
  maxSplitCombos: number;
  maxScenarios: number;
  watchdogMs: number;
  spendLimits: Record<AuthorityRole, MinorUnits>;
  emergencyRoles: AuthorityRole[];
  supplierLeadHours: number;
  vehicleSpeedKmh: number;
  loadMinutes: number;
  inspectionMinutes: number;
}

// ---------------------------------------------------------------------------
// Snapshot fed to the pure engine
// ---------------------------------------------------------------------------

export interface IntegrationStatus {
  telemetryGateway: 'configured' | 'unconfigured';
  dispatchAdapter: 'simulated' | 'unavailable';
  receiptAdapter: 'simulated' | 'unavailable';
}

export interface NetworkSnapshot {
  mode?:'live'|'simulation';
  simulationRunning?:boolean;
  simulationSpeed?: 1 | 2 | 5;
  demoReset?: boolean;
  integrations?: IntegrationStatus;
  outlook?: Record<string, { onTimeQty: number; gapAtDeadline: number }>;
  restocks?: { requirementId: string; source: string; km: number; qty: number; skipped: string[] }[];
  transferable?: Record<string, number>;
  readings?: Record<string, { tempC: number; observedAt: string; lat?: number; lon?: number }[]>;
  now: ISODateTime;
  version: number;
  locations: Location[];
  products: Product[];
  batches: Batch[];
  holdings: Holding[];
  shipments: Shipment[];
  requirements: Requirement[];
  resources: Resource[];
  claims: ResourceClaim[];
  evidence: Evidence[];
  incidents: Incident[];
  plans: RecoveryPlan[];
  policy: Policy;
  /** Ground truth present only in the simulator process; never in the API. */
  truthVersion?: string;
}

// ---------------------------------------------------------------------------
// Telemetry + events
// ---------------------------------------------------------------------------

export interface RawTelemetryEvent {
  eventId: ID;
  source: 'device' | 'driver_app' | 'manual';
  shipmentId: ID;
  observedAt: ISODateTime;
  recordedAt: ISODateTime;
  tempC: number;
  lat: number;
  lon: number;
  seq: number;
  apiKeyId?: string;
}

export type DomainEventType =
  | 'simulation.changed'
  | 'telemetry.ingested'
  | 'shipment.updated'
  | 'incident.detected'
  | 'plan.proposed'
  | 'plan.reserved'
  | 'plan.authorized'
  | 'plan.dispatched'
  | 'plan.verified'
  | 'requirement.updated'
  | 'alert.created'
  | 'draft.created'
  | 'audit.appended';

export interface DomainEvent<T = Record<string, unknown>> {
  id: ID;
  type: DomainEventType;
  aggregate: { type: string; id: ID };
  version: number;
  occurredAt: ISODateTime;
  payload: T;
}

export interface OutboxRecord {
  id: ID;
  type: DomainEventType;
  aggregate: string;
  version: number;
  occurredAt: ISODateTime;
  payload: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Auth + API
// ---------------------------------------------------------------------------

export type Role = AuthorityRole | 'driver';
export const DELIVERY_ISSUES = ['Delay', 'Temperature concern', 'Vehicle breakdown', 'Vehicle problem', 'Delivery blocked'] as const;
export type DeliveryIssue = (typeof DELIVERY_ISSUES)[number];
export type DeliveryStatusAction = 'start_trip' | 'mark_arrived';
export interface Delivery {
  id: string;
  vehicle: string;
  origin: string;
  destination: string;
  departAt?: string;
  etaAt: string;
  arrivedAt?: string;
  status: ShipmentStatus;
  distanceKm: number;
  temperatureC?: number;
  lastPingAt?: string;
  held: boolean;
  instructions?: string;
  originCoords?: { lat: number; lon: number };
  destinationCoords?: { lat: number; lon: number };
  position?: { lat: number; lon: number; observedAt: string };
  trail?: { lat: number; lon: number; observedAt: string; tempC: number }[];
  cargo: { name: string; qty: number; unit: string; min: number; max: number }[];
}
export type Permission =
  | 'delivery:own'
  | 'read'
  | 'alert:ack'
  | 'plan:authorize'
  | 'plan:execute'
  | 'plan:replan'
  | 'draft:commit'
  | 'audit:read'
  | 'simulator:run'
  | 'admin';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  driver: ['delivery:own'],
  operator: ['read', 'alert:ack', 'plan:replan'],
  dispatcher: ['read', 'alert:ack', 'plan:authorize', 'plan:execute', 'plan:replan'],
  supervisor: [
    'read',
    'alert:ack',
    'plan:authorize',
    'plan:execute',
    'plan:replan',
    'draft:commit',
    'simulator:run',
    'audit:read',
  ],
  buyer: ['read', 'alert:ack', 'plan:authorize', 'draft:commit', 'plan:replan'],
  quality: ['read', 'alert:ack', 'plan:authorize', 'plan:replan'],
  demand_owner: ['read', 'alert:ack', 'plan:authorize'],
  admin: [
    'read',
    'alert:ack',
    'plan:authorize',
    'plan:execute',
    'plan:replan',
    'draft:commit',
    'simulator:run',
    'admin',
  ],
};

export interface User {
  id: ID;
  name: string;
  email: string;
  role: Role;
  permissions: Permission[];
}

export interface TokenPayload {
  sub: ID;
  name: string;
  role: Role;
  permissions: Permission[];
  iat: number;
  exp: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface KpiSummary {
  openRequirements: number;
  atRiskRequirements: number;
  protectedBreaches: number;
  unservedKg: number;
  onTimePct: number;
  activeShipments: number;
  openIncidents: number;
  coldChainRisk: number;
  wasteKg: number;
  recoveryCost: number;
}

export interface AlertView {
  id: ID;
  incidentId: ID;
  severity: Incident['severity'];
  title: string;
  detail: string;
  at: ISODateTime;
  requirementIds: ID[];
  planId?: ID;
  acknowledged: boolean;
  quadrant: { cause: 'known' | 'suspected' | 'unknown'; impact: 'local' | 'cascading' | 'network' };
}

export interface DashboardSnapshot {
  version: number;
  generatedAt: ISODateTime;
  kpis: KpiSummary;
  requirements: Requirement[];
  shipments: Shipment[];
  alerts: AlertView[];
  plans: RecoveryPlan[];
  holdings: Holding[];
  locations: Location[];
  products: Product[];
  incidents: Incident[];
  coverage: 'complete' | 'bounded_horizon' | 'insufficient_information';
  eventCursor: string;
}

export interface TelemetryView {
  shipmentId: ID;
  samples: TelemetrySample[];
  breach: boolean;
  slopeCPerMin: number;
  timeToUpperMin: number | null;
}

export interface PushMessage {
  type: DomainEventType;
  version: number;
  at: ISODateTime;
  payload: Record<string, unknown>;
}

export interface ScenarioCommand {
  kind:
    | 'cold_excursion'
    | 'truck_breakdown'
    | 'supplier_failure'
    | 'demand_spike'
    | 'dock_block'
    | 'duplicate_receipt'
    | 'noise_pings'
    | 'reset'
    | 'baseline';
  shipmentId?: ID;
  requirementId?: ID;
  locationId?: ID;
  magnitude?: number;
  seed?: number;
}

export interface SimulatorStatus {
  running: boolean;
  clock: ISODateTime;
  step: number;
  scenario: string;
  lastEvent?: string;
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

export const SKILLS: SkillKind[] = [
  'reallocate',
  'reroute',
  'reschedule',
  'acquire',
  'split_combine',
  'protect_restrict',
  'reconcile',
  'investigate_verify',
];

export const OBJECTIVE_ORDER: (keyof ObjectiveTuple)[] = [
  'imminentSevereHarm',
  'prospectiveCritical',
  'protectedBreach',
  'unmetDemand',
  'otifMiss',
  'exposure',
  'cost',
  'churn',
];

export const DEFAULT_POLICY: Policy = {
  horizonHours: 24,
  protectedFloorPct: 0.2,
  maxDeferralHours: 6,
  coldUpperC: 8,
  coldLowerC: 2,
  coldWarningSlopeCPerMin: 0.05,
  decisionLeadMinutes: 20,
  prepMinutes: 5,
  maxNodes: 5000,
  maxHops: 3,
  maxSplitCombos: 24,
  maxScenarios: 3,
  watchdogMs: 2500,
  spendLimits: {
    operator: 0,
    supervisor: 2_500_00,
    quality: 0,
    buyer: 1_000_00,
    dispatcher: 250_00,
    demand_owner: 0,
    admin: 10_000_00,
  },
  emergencyRoles: ['supervisor', 'admin'],
  supplierLeadHours: 2,
  vehicleSpeedKmh: 50,
  loadMinutes: 15,
  inspectionMinutes: 10,
};

export function canRecord(role:string,kind?:string){
 return role==='supervisor'||role==='admin'||(role==='dispatcher'&&kind==='shipment')||(role==='buyer'&&kind==='batch');
}
