import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';
import { WebSocket } from 'ws';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';

const base = 'http://127.0.0.1:' + (process.env.BFF_PORT ?? 4401);
const api = process.env.API_URL ?? 'http://127.0.0.1:4400';
const login = await fetch(base + '/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'dispatch@sc.local', password: 'dispatch' }),
});
assert.ok(login.ok);
const { token } = await login.json();
const read = () => fetch(base + '/api/dashboard', { headers: { authorization: 'Bearer ' + token } });
await read();
const second = await read();
assert.equal(second.headers.get('x-cache'), 'HIT');
console.log('Dashboard cache', second.headers.get('x-cache'));
const socket = new WebSocket(base.replace('http', 'ws') + '/ws?token=' + token);
const received = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Missing CDC push')), 20000);
  socket.on('message', (raw) => {
    const event = JSON.parse(raw);
    if (event.type === 'plan.proposed') {
      clearTimeout(timer);
      resolve(event);
    }
  });
});
await once(socket, 'open');
execFileSync(process.execPath, ['--import', 'tsx', 'apps/simulator/src/run.ts'], { stdio: 'inherit' });
const event = await received;
console.log('WebSocket', event.type, event.version);
socket.close();
const mongo = new MongoClient(process.env.MONGO_URL);
try {
  const history = mongo.db().collection('history');
  const entry = await history.findOne({ type: event.type, version: event.version });
  assert.ok(entry);
  console.log('MongoDB archived', entry._id);
} finally {
  await mongo.close();
}
const after = await read();
console.log('Post-event cache', after.headers.get('x-cache'));
const snapshot = await after.json();
assert.equal(snapshot.requirements.find((r) => r.id === 'R-VAX').servedQty, 48);
assert.equal(snapshot.requirements.find((r) => r.id === 'R-INS').servedQty, 0);
assert.ok(!snapshot.incidents.some((i) => i.kind === 'invariant'));
console.log('Verified replacement doses 48, exposed cargo credited 0, no invariant alarms');
assert.ok(snapshot.shipments.some((s) => s.qualityHold));
console.log(
  'Ledger',
  snapshot.version,
  'held cargo',
  snapshot.shipments.filter((s) => s.qualityHold).map((s) => s.id),
);
console.log(await (await fetch(api + '/metrics')).text());
