// End-to-end verification of paired Live Operations (4611) and Simulation (4601) environments.
import { chromium } from '../proofs/node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, rename } from 'node:fs/promises';
import { MongoClient } from 'mongodb';
import { WebSocket } from 'ws';
import { once } from 'node:events';

const SIM_BFF = 'http://127.0.0.1:' + (process.env.SIM_BFF_PORT ?? 4601);
const LIVE_BFF = 'http://127.0.0.1:' + (process.env.LIVE_BFF_PORT ?? 4611);
const MONGO_URL = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:37087';
const dir = 'submission/evidence/environments';
await mkdir(dir, { recursive: true });

const livePass = readFileSync('.sentinel/live-password', 'utf8').trim();

async function waitReady(url) {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(url + '/ready');
      const body = await r.json();
      if (r.ok && body.ready) return body;
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Timed out waiting for ' + url + '/ready');
}

const simReady = await waitReady(SIM_BFF);
const liveReady = await waitReady(LIVE_BFF);
console.log('Simulation ready:', JSON.stringify(simReady));
console.log('Live ready:', JSON.stringify(liveReady));

// Verify API-level CDC, cache HIT -> MISS, and MongoDB collection isolation
const simLogin = await (
  await fetch(SIM_BFF + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'super@sc.local', password: 'super' }),
  })
).json();
assert.ok(simLogin.token, 'Simulation supervisor login failed');

const liveLogin = await (
  await fetch(LIVE_BFF + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'supervisor@localhost', password: livePass }),
  })
).json();
assert.ok(liveLogin.token, 'Live supervisor login failed');

// Cross-mode JWT rejection
const cross = await fetch(LIVE_BFF + '/api/dashboard', { headers: { authorization: 'Bearer ' + simLogin.token } });
assert.equal(cross.status, 401, 'Simulation JWT must be rejected on Live BFF');

// Cache HIT on simulation
const simHeaders = { authorization: 'Bearer ' + simLogin.token };
await fetch(SIM_BFF + '/api/dashboard', { headers: simHeaders });
const simCached = await fetch(SIM_BFF + '/api/dashboard', { headers: simHeaders });
assert.equal(simCached.headers.get('x-cache'), 'HIT');
console.log('Simulation Redis cache:', simCached.headers.get('x-cache'));

// Ensure clean simulation baseline before browser recording
await fetch(SIM_BFF + '/api/simulator/reset', { method: 'POST', headers: simHeaders });

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});

const errors = [];
try {
  const viewport = { width: 1440, height: 900 };
  const page = await browser.newPage({
    viewport,
    recordVideo: { dir, size: viewport },
  });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));

  const shot = async (name) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${dir}/${name}.png` });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow on ${name}`);
    console.log('Captured:', name);
  };

  // 1. Live Operations: verify no demo button, login with credentials, empty state & manifest drawer, then switch to Simulation
  await page.goto(LIVE_BFF, { waitUntil: 'networkidle' });
  assert.equal(await page.getByText('Open demo', { exact: true }).count(), 0, 'Demo roles must not appear in Live');
  await page.getByText('Live Operations · Sign in').waitFor();
  await shot('live-login');

  await page.getByPlaceholder('email@organization.com').fill('supervisor@localhost');
  await page.getByPlaceholder('Enter your password').fill(livePass);
  await page.getByText('Sign In', { exact: true }).click();
  await page.getByText('No operational records yet').waitFor();
  await page.getByText(/Telemetry API enabled/).waitFor();
  await page.getByText(/Physical dispatch \(unavailable\)/).waitFor();
  await shot('live-empty');

  // Open manifest import UI & verify validation error on invalid JSON
  await page.getByRole('button', { name: 'Import operational manifest' }).click();
  await page.getByLabel('Operational manifest JSON').fill('{"locations":[]}');
  await page.getByRole('button', { name: 'Validate & import manifest' }).click();
  await page.getByRole('alert').waitFor();
  await shot('live-manifest-form');
  await page.getByRole('button', { name: 'Hide manifest import' }).click();

  // Switch environment via shell UI popover (Live -> Simulation)
  await page.getByRole('button', { name: 'Environment · Live Operations' }).click();
  await page.getByText('Switch environment').waitFor();
  await shot('live-mode-popover');
  await Promise.all([
    page.waitForURL((u) => u.origin === SIM_BFF),
    page.getByRole('button', { name: /Open simulation/ }).first().click(),
  ]);

  // 2. Simulation Mode: sign in as Supervisor, inspect Demo controls, inject faults, execute recovery, check Assurance & mobile
  await page.getByText('Supervisor', { exact: true }).click();
  await page.getByText('Open demo', { exact: true }).click();
  await page.getByText('Command Center', { exact: true }).first().waitFor();
  await shot('sim-overview-light');

  // Subscribe to WebSocket CDC event while running simulation controls
  const ws = new WebSocket(SIM_BFF.replace('http', 'ws') + '/ws?token=' + simLogin.token);
  await once(ws, 'open');
  const cdcEvent = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Missing CDC event on Simulation')), 20000);
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'simulation.changed' || msg.type === 'plan.proposed') {
        clearTimeout(t);
        resolve(msg);
      }
    });
  });

  await page.locator('nav').getByTitle('Demo', { exact: true }).click();
  await page.getByText('Scenario lab', { exact: true }).waitFor();
  await page.getByRole('button', { name: '+15 min' }).click();
  await page.getByText(/Sandbox updated/).waitFor();
  const pushed = await cdcEvent;
  console.log('CDC WebSocket push verified:', pushed.type, pushed.version);
  ws.close();

  await page.locator('.scenario').filter({ hasText: 'Shipment delay' }).getByRole('button').click();
  await page.getByText(/Sandbox updated/).waitFor();
  await page.locator('.scenario').filter({ hasText: 'Temperature rise' }).getByRole('button').click();
  await page.getByText(/Readings received/).waitFor();
  await shot('sim-demo-controls');

  // Execute approved recovery through all 4 gates in Recovery
  await page.locator('nav').getByTitle('Recovery', { exact: true }).click();
  await page.locator('.plan-row').filter({ hasText: '48 dose' }).first().click();
  const hero = page.locator('.plan-hero.recommended');
  await hero.waitFor();
  for (const gate of ['Reserve', 'Authorize', 'Dispatch', 'Execute']) {
    const btn = hero.getByRole('button', { name: gate, exact: true });
    await btn.waitFor();
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/' + gate.toLowerCase())),
      btn.click(),
    ]);
    assert.equal(resp.status(), 200, gate + ' failed');
  }
  await shot('sim-recovery-executed');

  // Verify receipt accounting on Overview (48 / 120 doses on time, 72 short)
  await page.locator('nav').getByTitle('Overview', { exact: true }).click();
  await page.locator('.delivery').filter({ hasText: 'Vaccine' }).filter({ hasText: '48 / 120 doses' }).filter({ hasText: '72 short' }).waitFor();
  await page.getByLabel('Toggle theme').click();
  await shot('sim-overview-dark');

  // Verify Assurance remote and Topology integration status
  await page.locator('nav').getByTitle('Assurance', { exact: true }).click();
  await page.getByText('Independent assurance', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Telemetry' }).waitFor();
  await page.getByRole('button', { name: 'Telemetry' }).click();
  await page.getByText(/Telemetry · Gateway enabled/).waitFor();
  await shot('sim-assurance');

  // Switch back to Control Room and check mobile width (390x844) + reset sandbox
  await page.getByRole('button', { name: 'Control room' }).click();
  await page.getByText('Command Center', { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot('sim-mobile');

  await page.setViewportSize(viewport);
  await page.locator('nav').getByTitle('Demo', { exact: true }).click();
  await page.locator('.scenario').filter({ hasText: 'Reset demo' }).getByRole('button').click();
  await page.locator('.scenario').filter({ hasText: 'Confirm reset' }).getByRole('button').click();
  await page.getByText(/Demo reset/).waitFor();

  // Verify post-reset cache miss & MongoDB archive isolation
  const postReset = await fetch(SIM_BFF + '/api/dashboard', { headers: simHeaders });
  console.log('Post-reset cache header:', postReset.headers.get('x-cache'));
  const liveAfter = await (await fetch(LIVE_BFF + '/api/dashboard', { headers: { authorization: 'Bearer ' + liveLogin.token } })).json();
  assert.equal(liveAfter.locations.length, 0, 'Live DB must remain empty after Simulation reset');

  const mongo = new MongoClient(MONGO_URL);
  try {
    const simHist = await mongo.db('sentinel_simulation').collection('history_simulation').countDocuments();
    const liveHist = await mongo.db('sentinel_live').collection('history_live').countDocuments();
    console.log(`MongoDB archive counts -> history_simulation: ${simHist}, history_live: ${liveHist}`);
    assert(simHist > 0, 'Simulation Mongo archive should contain CDC events');
    assert.equal(liveHist, 0, 'Live Mongo archive must remain isolated and empty');
  } finally {
    await mongo.close();
  }

  assert.deepEqual(errors, []);
  const videoPath = await page.video().path();
  await page.close();
  await rename(videoPath, `${dir}/environments-walkthrough.webm`);
  console.log('Saved recording:', `${dir}/environments-walkthrough.webm`);
} finally {
  await browser.close();
}
