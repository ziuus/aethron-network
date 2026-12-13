// Local paired sandbox only. Resets Simulation, never operates on Live.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import pg from 'pg';
import { WebSocket } from 'ws';
const origin = 'http://127.0.0.1:4601';
async function request(path, body, token) {
  const r = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.ok(r.ok, path + ' HTTP ' + r.status);
  return { value: await r.json(), cache: r.headers.get('x-cache') };
}
assert.equal((await request('auth/options')).value.mode, 'simulation');
const { token } = (await request('auth/demo', { role: 'supervisor' })).value;
const dispatcher = (await request('auth/demo', { role: 'dispatcher' })).value.token;
const dashboard = () => request('dashboard', null, token);
const db = new pg.Client('postgres://postgres@127.0.0.1:35432/sentinel_simulation');
const mongo = new MongoClient('mongodb://127.0.0.1:37087/sentinel_simulation');
const socket = new WebSocket('ws://127.0.0.1:4601/ws?token=' + token);
const frames = [];
socket.on('message', (raw) => frames.push(JSON.parse(String(raw))));
await once(socket, 'open');
try {
  await db.connect();
  await mongo.connect();
  assert.equal((await db.query('select mode from operating_environment')).rows[0].mode, 'simulation');
  await request('simulator/reset', {}, token);
  await wait(1600);
  const first = await dashboard(),
    warm = await dashboard();
  assert.equal(warm.cache, 'HIT');
  const at = warm.value.now,
    eventId = randomUUID();
  const event = {
    shipmentId: 'SH-1',
    source: 'device',
    eventId,
    seq: 991,
    observedAt: at,
    recordedAt: at,
    tempC: 12,
    lat: 10.5,
    lon: 76.2,
  };
  const key = (name) => readFileSync('.sentinel/simulation-' + name, 'utf8').trim();
  const send = () =>
    fetch('http://127.0.0.1:4600/api/v1/telemetry', {
      method: 'POST',
      headers: {
        'x-operating-mode': 'simulation',
        'content-type': 'application/json',
        'x-api-key': key('telemetry'),
        'x-service-key': key('api'),
      },
      body: JSON.stringify(event),
    }).then((r) => r.json());
  const result = await send();
  assert.equal(result.accepted, 1);
  const id = Number(
    (await db.query("select id from outbox where payload->>'id'=$1", ['evt:telemetry:' + eventId])).rows[0].id,
  );
  async function until(check) {
    for (let n = 0; n < 100; n++) {
      if (check()) return;
      await wait(150);
    }
    throw Error('Missing CDC frame');
  }
  await until(
    () =>
      frames.some((f) => f.version === id && f.type === 'telemetry.ingested') &&
      frames.some((f) => f.version > id && f.type === 'plan.proposed'),
  );
  const fresh = await dashboard();
  assert.equal(fresh.cache, 'MISS');
  const s = fresh.value;
  assert.ok(s.shipments.find((x) => x.id === 'SH-1').qualityHold);
  const plan = s.plans.find(
    (p) =>
      p.snapshotVersion === s.version && p.recommended && p.expectedService.some((x) => x.requirementId === 'R-VAX'),
  );
  assert.ok(plan, 'No recommended replacement');
  console.log(
    JSON.stringify({
      event,
      id,
      cache: [first.cache, warm.cache, fresh.cache],
      plan: plan.id,
      incidents: result.incidentIds,
    }),
  );
  for (const gate of ['reserve', 'authorize', 'dispatch', 'execute'])
    await request(
      'plans/' + encodeURIComponent(plan.id) + '/' + gate,
      {},
      ['dispatch', 'execute'].includes(gate) ? dispatcher : token,
    );
  const rows = (await db.query('select id,payload from outbox where id >= $1 order by id', [id])).rows;
  for (const type of [
    'telemetry.ingested',
    'plan.proposed',
    'plan.reserved',
    'plan.authorized',
    'plan.dispatched',
    'requirement.updated',
    'plan.verified',
  ]) {
    const row = rows.find((r) => r.payload.type === type);
    assert.ok(row, type);
    const version = Number(row.id);
    await until(() => frames.some((f) => f.type === type && f.version === version));
    const doc = await mongo.db().collection('history_simulation').findOne({ type, version });
    assert.ok(doc);
    console.log(
      JSON.stringify({
        outbox: version,
        archive: doc._id,
        websocket: type,
        at: row.payload.occurredAt,
        aggregate: row.payload.aggregate,
        payload: doc.payload,
      }),
    );
  }
  assert.equal((await send()).accepted, 0);
  console.log(
    JSON.stringify((await db.query("select id,qty_requested,served_qty from requirements where id='R-VAX'")).rows),
  );
} finally {
  socket.close();
  await mongo.close();
  await db.end();
}
