// Repeatable 25-step end-to-end rehearsal against the paired Live (4611) & Simulation (4601) Compose stack.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';
import { WebSocket } from 'ws';
import { once } from 'node:events';

const SIM_BFF = 'http://127.0.0.1:' + (process.env.SIM_BFF_PORT ?? 4601);
const LIVE_BFF = 'http://127.0.0.1:' + (process.env.LIVE_BFF_PORT ?? 4611);
const SIM_API = 'http://127.0.0.1:' + (process.env.SIM_API_PORT ?? 4600);
const MONGO_URL = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:37087';
const livePass = readFileSync('.sentinel/live-password', 'utf8').trim();

async function jsonReq(url, init = {}) {
  const r = await fetch(url, init);
  const text = await r.text();
  return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : undefined };
}

console.log('=== 1-3. Live Operations Readiness & Empty Operational State ===');
const liveReady = await jsonReq(LIVE_BFF + '/ready');
assert.equal(liveReady.status, 200);
assert.equal(liveReady.body.ready, true);
console.log('Live /ready:', JSON.stringify(liveReady.body));

const liveAuthOpts = await jsonReq(LIVE_BFF + '/api/auth/options');
assert.equal(liveAuthOpts.body.mode, 'live');
assert.equal(liveAuthOpts.body.demo, false);

const liveLogin = await jsonReq(LIVE_BFF + '/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'supervisor@localhost', password: livePass }),
});
assert.equal(liveLogin.status, 200);
const liveHdr = { authorization: 'Bearer ' + liveLogin.body.token };

const liveDash = await jsonReq(LIVE_BFF + '/api/dashboard', { headers: liveHdr });
assert.equal(liveDash.status, 200);
assert.equal(liveDash.body.locations.length, 0);
assert.equal(liveDash.body.integrations.dispatchAdapter, 'unavailable');
console.log('Live empty dashboard confirmed; integrations:', JSON.stringify(liveDash.body.integrations));

console.log('=== 4. Switch Live -> Simulation ===');
const sw = await jsonReq(LIVE_BFF + '/api/environment/switch', { method: 'POST', headers: liveHdr });
assert.equal(sw.status, 200);
assert.equal(sw.body.mode, 'simulation');
console.log('Switch target:', JSON.stringify(sw.body));

console.log('=== 5-6. Initialize Simulation & Verify 4 Roles ===');
const simReady = await jsonReq(SIM_BFF + '/ready');
assert.equal(simReady.status, 200);
assert.equal(simReady.body.ready, true);

const loginSim = async (email, password) => {
  const res = await jsonReq(SIM_BFF + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, email);
  return { authorization: 'Bearer ' + res.body.token };
};

const sup = await loginSim('super@sc.local', 'super');
const disp = await loginSim('dispatch@sc.local', 'dispatch');
const wh = await loginSim('buyer@sc.local', 'buyer');
const drv = await loginSim('driver@sc.local', 'driver');

// Reset sandbox to healthy baseline
const reset0 = await jsonReq(SIM_BFF + '/api/simulator/reset', { method: 'POST', headers: sup });
assert.equal(reset0.status, 200);

// Role boundary assertions
assert.equal((await jsonReq(SIM_BFF + '/api/dashboard', { headers: drv })).status, 403);
assert.equal((await jsonReq(SIM_BFF + '/api/delivery', { headers: drv })).status, 200);
assert.equal((await jsonReq(SIM_BFF + '/api/plans/p1/execute', { method: 'POST', headers: wh })).status, 403);
assert.equal((await jsonReq(SIM_BFF + '/api/simulator/cold', { method: 'POST', headers: disp })).status, 403);
console.log('All 4 operational roles authenticated and server permissions enforced');

// Verify Redis cache MISS -> HIT
const d1 = await jsonReq(SIM_BFF + '/api/dashboard', { headers: sup });
const d2 = await jsonReq(SIM_BFF + '/api/dashboard', { headers: sup });
console.log('Dashboard cache sequence:', d1.headers.get('x-cache'), '->', d2.headers.get('x-cache'));
assert.equal(d2.headers.get('x-cache'), 'HIT');

// Connect WebSocket for CDC push verification
const ws = new WebSocket(SIM_BFF.replace('http', 'ws') + '/ws?token=' + sup.authorization.slice(7));
await once(ws, 'open');
const cdcEvents = [];
ws.on('message', (raw) => cdcEvents.push(JSON.parse(String(raw))));

console.log('=== 7-12. Delay, Cold Excursion, Critical Escalation, Quality Hold & Reorder Drafts ===');
const delayRes = await jsonReq(SIM_BFF + '/api/simulator/delay', { method: 'POST', headers: sup });
assert.equal(delayRes.status, 200);
const coldRes = await jsonReq(SIM_BFF + '/api/simulator/cold', { method: 'POST', headers: sup });
assert.equal(coldRes.status, 200);

// Driver reports delay -> supervisor audit log
const drvReport = await jsonReq(SIM_BFF + '/api/delivery/issues', {
  method: 'POST',
  headers: { ...drv, 'content-type': 'application/json' },
  body: JSON.stringify({ shipmentId: 'SH-1', issue: 'Delay' }),
});
assert.equal(drvReport.status, 200);
const audit = await jsonReq(SIM_BFF + '/api/audit', { headers: sup });
assert.ok(audit.body.entries.some((e) => e.action === 'driver.issue' && e.subject === 'SH-1'));

// Wait briefly for CDC propagation
await new Promise((r) => setTimeout(r, 1200));
const postFault = await jsonReq(SIM_BFF + '/api/dashboard', { headers: sup });
assert.equal(postFault.headers.get('x-cache'), 'MISS', 'Cache must invalidate after CDC event');
assert.ok(postFault.body.shipments.find((s) => s.id === 'SH-1')?.qualityHold, 'SH-1 must hold on cold excursion');
assert.ok(postFault.body.incidents.some((i) => i.kind === 'delay'));
assert.ok(postFault.body.incidents.some((i) => i.kind === 'cold_excursion' && i.severity === 'critical'));
assert.ok(postFault.body.restocks.length > 0, 'Restock drafts must exist for shortages');
console.log('Incidents detected:', postFault.body.incidents.map((i) => `${i.kind}(${i.severity})`).join(', '));
console.log('Restock drafts:', JSON.stringify(postFault.body.restocks));

console.log('=== 13-21. Recovery Gates, Execution, Secondary Transport Failure & Adaptive Replan ===');
const plan = postFault.body.plans.find(
  (p) => p.snapshotVersion === postFault.body.version && p.recommended && p.expectedService.some((e) => e.requirementId === 'R-VAX'),
);
assert.ok(plan, 'Recommended recovery plan for R-VAX must exist');

// Dispatcher cannot ack critical incident; Supervisor can
const critInc = postFault.body.incidents.find((i) => i.severity === 'critical');
assert.equal((await jsonReq(SIM_BFF + `/api/alerts/${critInc.id}/ack`, { method: 'POST', headers: disp })).status, 403);
assert.equal((await jsonReq(SIM_BFF + `/api/alerts/${critInc.id}/ack`, { method: 'POST', headers: sup })).status, 200);

// Execute plan gates
assert.equal((await jsonReq(SIM_BFF + `/api/plans/${plan.id}/reserve`, { method: 'POST', headers: sup })).status, 200);
assert.equal((await jsonReq(SIM_BFF + `/api/plans/${plan.id}/authorize`, { method: 'POST', headers: sup })).status, 200);
assert.equal((await jsonReq(SIM_BFF + `/api/plans/${plan.id}/dispatch`, { method: 'POST', headers: disp })).status, 200);
assert.equal((await jsonReq(SIM_BFF + `/api/plans/${plan.id}/execute`, { method: 'POST', headers: { ...disp, 'content-type': 'application/json' }, body: '{}' })).status, 200);
// Replay blocked
assert.equal((await jsonReq(SIM_BFF + `/api/plans/${plan.id}/execute`, { method: 'POST', headers: { ...disp, 'content-type': 'application/json' }, body: '{}' })).status, 409);

const afterExec = await jsonReq(SIM_BFF + '/api/dashboard', { headers: wh });
const rVax = afterExec.body.requirements.find((r) => r.id === 'R-VAX');
assert.equal(rVax.servedQty, 48);
assert.equal(afterExec.body.outlook['R-VAX'].gapAtDeadline, 72);
console.log(`R-VAX verified: ${rVax.servedQty}/${rVax.qtyRequested} (gap ${afterExec.body.outlook['R-VAX'].gapAtDeadline})`);

// Secondary transport failure + adaptive replan + stock shortage
assert.equal((await jsonReq(SIM_BFF + '/api/simulator/failure', { method: 'POST', headers: sup })).status, 200);
const replan = await jsonReq(SIM_BFF + `/api/plans/_/replan`, { method: 'POST', headers: sup });
assert.equal(replan.status, 200);

// Compound comparison check
const compound = await jsonReq(SIM_BFF + '/api/simulator/compound', { method: 'POST', headers: sup });
assert.equal(compound.status, 200);
console.log('Compound scenario:', JSON.stringify(compound.body.results.map((r) => ({ stage: r.stage, verified: r.verified, outstanding: r.outstanding }))));

console.log('=== 22-25. CDC, MongoDB Archive, Metrics, Reset & Live Isolation ===');
await new Promise((r) => setTimeout(r, 1200));
ws.close();
console.log('WebSocket CDC events received:', cdcEvents.map((e) => `${e.type}@v${e.version}`).join(', '));
assert.ok(cdcEvents.some((e) => e.type === 'simulation.changed' || e.type === 'plan.proposed'));

const metricsText = await (await fetch(SIM_API + '/metrics')).text();
assert.ok(metricsText.includes('sc_planning_last_seconds'));
assert.ok(metricsText.includes('sc_dispatch_intents_total'));

// Reset simulation & verify Live remained completely untouched
const reset1 = await jsonReq(SIM_BFF + '/api/simulator/reset', { method: 'POST', headers: sup });
assert.equal(reset1.status, 200);
const liveEnd = await jsonReq(LIVE_BFF + '/api/dashboard', { headers: liveHdr });
assert.equal(liveEnd.body.locations.length, 0);

const mongo = new MongoClient(MONGO_URL);
try {
  const simCount = await mongo.db('sentinel_simulation').collection('history_simulation').countDocuments();
  const liveCount = await mongo.db('sentinel_live').collection('history_live').countDocuments();
  console.log(`MongoDB archive -> history_simulation: ${simCount}, history_live: ${liveCount}`);
  assert.ok(simCount > 0);
  assert.equal(liveCount, 0);
} finally {
  await mongo.close();
}

console.log('REHEARSAL PASSED (25/25 steps verified)');
