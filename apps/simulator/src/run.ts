import { readings } from './readings.js';
/**
 * Deterministic scenario driver.
 *
 * Exercises the same HTTP ingestion path a real telemetry gateway would use:
 *   telemetry → detection → recovery cycle → validate → reserve → authorize → dispatch.
 * It never writes to the ledger directly, so replay/idempotency and the dispatch
 * gates are proven end to end.
 *
 * Usage: npm run simulate -- [--api http://localhost:4400] [--no-dispatch]
 */

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const api = flag('--api') ?? process.env.API_URL ?? 'http://127.0.0.1:4400';
if (process.env.API_URL && new URL(api).origin !== new URL(process.env.API_URL).origin)
  throw new Error('Set API_URL for a different API origin');
const health = await fetch(api + '/health');
if (!health.ok) throw new Error(`Simulator health check failed: HTTP ${health.status}`);
if ((await health.json() as { mode?: string }).mode !== 'simulation') throw new Error('Simulator requires sandbox');
const stall = args.includes('--stall');
const autoDispatch = !stall && !args.includes('--no-dispatch');
const actor = { 'x-actor-role': 'dispatcher', 'x-actor-id': 'scenario-driver' };
const telemetryKey = process.env.TELEMETRY_API_KEY;

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...actor,'x-operating-mode':'simulation',
      ...(process.env.API_SERVICE_KEY ? { 'x-service-key': process.env.API_SERVICE_KEY } : {}),
      ...(telemetryKey ? { 'x-api-key': telemetryKey } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${response.status}: ${body?.error ?? text}`);
  return body as T;
}

interface SnapshotSummary {
  now: string;
  version: number;
  shipments: { id: string; status: string; reefer: boolean; temperatureC?: number; etaAt: string }[];
  plans: { id: string; status: string }[];
  incidents: { id: string; status: string; kind: string }[];
}

const snapshot = await call<SnapshotSummary>('/api/v1/network');
console.log(`[scenario] snapshot v${snapshot.version} at ${snapshot.now} · ${snapshot.shipments.length} shipments`);

const target = snapshot.shipments.find(
  (s) => s.reefer && ['in_transit', 'planned', 'loading', 'delayed'].includes(s.status),
);
if (!target) {
  console.error('[scenario] no active reefer shipment to exercise; use an active snapshot');
  process.exit(1);
}

const events = readings(target.id, snapshot.now, stall);
console.log(
  `[scenario] injecting ${events.length} ${stall ? 'stationary' : 'cold-excursion'} pings for ${target.id} (${events.map((e) => `${e.tempC}°C`).join(' → ')})`,
);

const ingested = await call<{ accepted: number; duplicates: number; incidentIds: string[] }>('/api/v1/telemetry', {
  method: 'POST',
  body: JSON.stringify({ events }),
});
console.log(
  `[scenario] telemetry accepted=${ingested.accepted} duplicates=${ingested.duplicates} incidents=${ingested.incidentIds.length}`,
);

const cycle = await call<{
  selected: { id: string }[];
  incidents: { id: string }[];
  plans: number;
  stats: { nodes: number; elapsedMs: number };
}>('/api/v1/cycle', { method: 'POST' });
console.log(
  `[scenario] cycle: ${cycle.incidents.length} incidents, ${cycle.plans} plans, selected ${cycle.selected.map((p) => p.id.slice(-10)).join(', ') || 'none'}`,
);

if (!autoDispatch) {
  console.log(`[scenario] planning-only (${stall ? '--stall' : '--no-dispatch'}); stopping before the gate pipeline`);
  process.exit(0);
}

let executionOutcomes: string[] | null = null;
for (const selected of cycle.selected) {
  const planId = selected.id;
  const validate = await call<{
    validation?: {
      passed?: boolean;
      rejectedBy?: string;
      gates?: { predicate: string; passed: boolean; detail: string }[];
    };
  }>(`/api/v1/plans/${planId}/validate`, { method: 'POST' });
  const failed = validate.validation?.gates?.filter((g) => !g.passed) ?? [];
  console.log(
    `[scenario] validate ${planId.slice(-10)}: ${validate.validation?.passed ? 'PASS' : `REJECT (${validate.validation?.rejectedBy ?? failed.map((g) => g.predicate).join(',')})`}`,
  );
  if (!validate.validation?.passed) continue;

  const reserve = await call<{ reservation?: { status?: string; reason?: string } }>(
    `/api/v1/plans/${planId}/reserve`,
    { method: 'POST' },
  );
  console.log(
    `[scenario] reserve ${planId.slice(-10)}: ${reserve.reservation?.status}${reserve.reservation?.reason ? ` (${reserve.reservation.reason})` : ''}`,
  );
  if (reserve.reservation?.status !== 'reserved') continue;

  const authorize = await call<{ authorization?: { decision?: string; reason?: string } }>(
    `/api/v1/plans/${planId}/authorize`,
    { method: 'POST' },
  );
  console.log(
    `[scenario] authorize ${planId.slice(-10)}: ${authorize.authorization?.decision} · ${authorize.authorization?.reason}`,
  );
  if (authorize.authorization?.decision !== 'authorized') continue;

  const dispatch = await call<{
    planId?: string;
    intents?: { actionId?: string; status?: string }[];
  }>(`/api/v1/plans/${planId}/dispatch`, { method: 'POST' });
  if (dispatch.planId !== planId || !Array.isArray(dispatch.intents) || dispatch.intents.length === 0) {
    throw new Error('No dispatch intents recorded for the selected plan; inspect sandbox state before retrying.');
  }
  const actionIds = dispatch.intents.map((intent) => intent?.actionId ?? '');
  if (
    actionIds.some((id) => typeof id !== 'string' || !id) ||
    new Set(actionIds).size !== actionIds.length ||
    dispatch.intents.some((intent) => intent?.status !== 'sent' && intent?.status !== 'acknowledged')
  ) {
    throw new Error('Dispatch intents are incomplete or uncertain; inspect sandbox state before retrying.');
  }
  console.log(`[scenario] dispatch ${planId.slice(-10)}: ${actionIds.length} intents`);

  const execution = await call<{
    planId?: string;
    reports?: { planId?: string; actionId?: string; outcome?: string }[];
  }>(`/api/v1/plans/${planId}/execute`, {
    method: 'POST',
    body: '{}',
  });
  if (execution.planId !== planId || !Array.isArray(execution.reports) || execution.reports.length === 0) {
    throw new Error('No execution reports recorded for the selected plan; inspect sandbox state before retrying.');
  }
  const reportIds = execution.reports.map((report) => report?.actionId);
  const outcomes = execution.reports.map((report) => report?.outcome ?? '');
  if (
    reportIds.length !== actionIds.length ||
    new Set(reportIds).size !== actionIds.length ||
    actionIds.some((id) => !reportIds.includes(id)) ||
    execution.reports.some((report) => report?.planId !== planId) ||
    outcomes.some((outcome) => !['completed', 'partial', 'failed', 'unknown'].includes(outcome))
  ) {
    throw new Error('Execution reports do not match the dispatched actions; inspect sandbox state before retrying.');
  }
  executionOutcomes = outcomes;
  console.log('[scenario] simulated outcomes', outcomes);
  const revised = await call<{ selected: unknown[] }>('/api/v1/cycle', { method: 'POST' });
  console.log(`[scenario] recomputed after execution: ${revised.selected.length} recommendations pending review`);
  break;
}

const after = await call<SnapshotSummary>('/api/v1/network');
console.log(
  `[scenario] final snapshot · v${after.version} · ${after.plans.length} plans · ${after.incidents.filter((i) => i.status !== 'resolved').length} open incidents`,
);

if (!executionOutcomes) {
  console.error('[scenario] No selected recovery plan reached execution. Use --no-dispatch for planning-only runs.');
  process.exitCode = 1;
} else if (executionOutcomes.some((outcome) => outcome !== 'completed')) {
  console.error('[scenario] Execution recorded, but not all simulated actions completed. Review the revised state before retrying.');
  process.exitCode = 1;
} else {
  console.log(`[scenario] ${executionOutcomes.length} simulated action(s) completed; inspect verified service separately.`);
}
