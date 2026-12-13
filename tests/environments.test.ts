import { readFileSync } from 'node:fs';
import EmbeddedPostgres from 'embedded-postgres';
import { describe, expect, it } from 'vitest';
import { demoSnapshot, detectInvariants, keralaSimulationSnapshot } from '@sc/domain';
import { validateRuntime } from '../apps/runtime.js';
import { MemoryStore } from '../apps/api/src/memory-store.js';
import { createPgStore } from '../apps/api/src/pg-store.js';
import { buildServer } from '../apps/api/src/server.js';
import { buildBff } from '../apps/bff/src/server.js';
import { userStore } from '../apps/bff/src/auth.js';
import { MemoryCache } from '../apps/bff/src/cache.js';
import { HttpApiClient } from '../apps/bff/src/upstream.js';

const KEY_A = 'a'.repeat(32);
const KEY_B = 'b'.repeat(32);
const KEY_C = 'c'.repeat(32);
const STRONG_PW = 'live-operator-secret-1234';

function liveManifest(now: string) {
  const base = Date.parse(now);
  const iso = (offsetMs: number) => new Date(base + offsetMs).toISOString();
  return {
    locations: [
      { id: 'HUB-1', name: 'Central Hub', kind: 'hub', lat: 10.0, lon: 76.2, region: 'Central', capacityKg: 5000, docks: 2 },
      { id: 'CLI-1', name: 'District Clinic', kind: 'retail', lat: 10.5, lon: 76.3, region: 'North', capacityKg: 1000, docks: 1 },
    ],
    products: [
      { id: 'P-VAX', name: 'Vaccine', unit: 'dose', category: 'pharma', tempMinC: 2, tempMaxC: 8, shelfLifeHours: 48, unitValue: 500 },
    ],
    batches: [
      { id: 'B-1', locationId: 'HUB-1', productId: 'P-VAX', lot: 'L-1', qty: 100, producedAt: iso(-3600_000), expiresAt: iso(86_400_000), unitCost: 200, state: 'available' },
    ],
    requirements: [
      { id: 'R-1', customer: 'District Clinic', demandOwner: 'Health Dept', locationId: 'CLI-1', productId: 'P-VAX', qtyRequested: 40, earliestAt: iso(0), latestAt: iso(7200_000), priority: 'life_safety', protected: true, source: 'order', unitValue: 500 },
    ],
    vehicles: [
      { id: 'V-1', name: 'Reefer Van 1', locationId: 'HUB-1', reefer: true, capacityKg: 800, costPerKm: 15, availableFrom: iso(-3600_000), availableTo: iso(86_400_000) },
    ],
    shipments: [
      { id: 'SH-LIVE-1', vehicleId: 'V-1', originLocationId: 'HUB-1', destinationLocationId: 'CLI-1', departAt: iso(-1800_000), etaAt: iso(3600_000), distanceKm: 56, driver: 'driver-1', source: 'own', cargo: [{ batchId: 'B-1', qty: 40 }] },
    ],
  };
}

describe('operating mode isolation and production hardening', () => {
  it('enforces production and live startup configuration invariants', () => {
    const validApi = {
      OPERATING_MODE: 'live',
      DATABASE_URL: 'postgres://postgres@127.0.0.1:5432/sentinel_live',
      API_SERVICE_KEY: KEY_A,
      TELEMETRY_API_KEY: KEY_B,
      STORE: 'postgres',
    };
    expect(validateRuntime('api', validApi)).toBe('live');
    expect(() => validateRuntime('api', { ...validApi, STORE: 'memory' })).toThrow(/Unsafe runtime/);
    expect(() => validateRuntime('api', { ...validApi, DEMO_CLOCK: '1' })).toThrow(/Unsafe runtime/);
    expect(() => validateRuntime('api', { ...validApi, TELEMETRY_API_KEY: KEY_A })).toThrow(/independent credentials/);
    expect(() => validateRuntime('api', { ...validApi, API_SERVICE_KEY: 'short' })).toThrow(/Missing or weak/);

    const validBff = {
      OPERATING_MODE: 'live',
      API_BASE_URL: 'http://127.0.0.1:4610',
      API_SERVICE_KEY: KEY_A,
      JWT_SECRET: KEY_C,
      BFF_USERS: JSON.stringify([{ id: 'sup-1', name: 'Sup', email: 'sup@org.test', role: 'supervisor', password: STRONG_PW }]),
      KAFKA_BROKERS: '127.0.0.1:9092',
      REDIS_URL: 'redis://127.0.0.1:6379',
      MONGO_URL: 'mongodb://127.0.0.1:27017/sentinel_live',
    };
    expect(validateRuntime('bff', validBff)).toBe('live');
    expect(() => validateRuntime('bff', { ...validBff, CORS_ORIGIN: '*' })).toThrow(/Unsafe runtime/);
    expect(() => validateRuntime('bff', { ...validBff, JWT_SECRET: KEY_A })).toThrow(/independent credentials/);
    expect(() =>
      userStore({
        OPERATING_MODE: 'live',
        BFF_USERS: JSON.stringify([{ id: 'sup-1', name: 'Sup', email: 'sup@org.test', role: 'supervisor', password: 'short' }]),
      }),
    ).toThrow(/weak credential/);
    expect(userStore({ OPERATING_MODE: 'live' })).toEqual([]);
  });

  it('exercises simulation controls, delay detection, and scoped cache/tokens across modes', async () => {
    const simApi = buildServer({ mode: 'simulation', store: new MemoryStore(demoSnapshot()) });
    const simApiUrl = await simApi.listen({ host: '127.0.0.1', port: 0 });
    const sharedCache = new MemoryCache();
    const simBff = await buildBff({ mode: 'simulation', api: new HttpApiClient(simApiUrl), cache: sharedCache, secret: KEY_C });
    const simBffUrl = await simBff.app.listen({ host: '127.0.0.1', port: 0 });

    const fakeLiveStore = new MemoryStore({ ...demoSnapshot(), locations: [], products: [], batches: [], holdings: [], shipments: [], requirements: [], resources: [], claims: [], evidence: [], incidents: [], plans: [] });
    // Deliberately verify simulation-only server rejects live mode when store is memory
    expect(() => buildServer({ mode: 'live', store: fakeLiveStore })).toThrow(/Live requires PostgreSQL/);

    try {
      const loginRes = await simBff.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: 'super@sc.local', password: 'super' },
      });
      expect(loginRes.statusCode).toBe(200);
      const simToken = loginRes.json().token as string;
      const headers = { authorization: `Bearer ${simToken}` };

      // Mode mismatch blocked on API
      const mismatch = await simApi.inject({ method: 'GET', url: '/api/v1/network', headers: { 'x-operating-mode': 'live' } });
      expect(mismatch.statusCode).toBe(409);

      // Simulation delay scenario
      const delayRes = await simBff.app.inject({ method: 'POST', url: '/api/simulator/delay', headers });
      expect(delayRes.statusCode).toBe(200);
      const dashAfterDelay = (await simBff.app.inject({ method: 'GET', url: '/api/dashboard', headers })).json();
      expect(dashAfterDelay.shipments.some((s: { status: string }) => s.status === 'delayed')).toBe(true);
      expect(dashAfterDelay.incidents.some((i: { kind: string }) => i.kind === 'delay')).toBe(true);
      expect(await sharedCache.get(`bff:simulation:dashboard:supervisor:${simBff.version()}`)).toBeDefined();
      expect(await sharedCache.get(`bff:live:dashboard:supervisor:${simBff.version()}`)).toBeUndefined();

      // Advance clock, shortage, fleet failure, hospital disruption, and reset
      const adv = await simBff.app.inject({ method: 'POST', url: '/api/simulator/advance', headers });
      expect(adv.statusCode).toBe(200);
      expect(adv.json().now).toBe('2026-11-12T16:15:00.000Z');
      expect((await simBff.app.inject({ method: 'POST', url: '/api/simulator/shortage', headers })).statusCode).toBe(200);
      expect((await simBff.app.inject({ method: 'POST', url: '/api/simulator/failure', headers })).statusCode).toBe(200);
      expect((await simBff.app.inject({ method: 'POST', url: '/api/simulator/hospital', headers })).statusCode).toBe(200);
      const resetRes = await simBff.app.inject({ method: 'POST', url: '/api/simulator/reset', headers });
      expect(resetRes.statusCode).toBe(200);
      expect(resetRes.json().reset).toBe(true);

      // Start and pause clock
      const started = await simBff.app.inject({ method: 'POST', url: '/api/simulator/start', headers });
      expect(started.json().running).toBe(true);
      const paused = await simBff.app.inject({ method: 'POST', url: '/api/simulator/pause', headers });
      expect(paused.json().running).toBe(false);

      // Verify environment switch reports 503 when OTHER_BFF_ORIGIN is unset
      const sw = await simBff.app.inject({ method: 'POST', url: '/api/environment/switch', headers });
      expect(sw.statusCode).toBe(503);
      expect(simBffUrl).toContain('http://');
    } finally {
      await simBff.close();
      await simApi.close();
    }
  });

  it('enforces live Postgres binding, empty start, manifest onboarding, telemetry provenance, adapter blocks, and mode switching', async () => {
    const pg = new EmbeddedPostgres({
      databaseDir: '/tmp/opencode/sc-pg-env-isolation',
      port: 55433,
      user: 'sc',
      password: 'sc',
      persistent: false,
      autoRehydrateSymlinks: true,
      onLog: () => {},
      onError: () => {},
    });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('sentinel_live');
    await pg.createDatabase('sentinel_sim');
    const schema = readFileSync('infra/db/schema.sql', 'utf8');
    for (const [db, mode] of [
      ['sentinel_live', 'live'],
      ['sentinel_sim', 'simulation'],
    ] as const) {
      const client = pg.getPgClient(db);
      await client.connect();
      await client.query(schema);
      await client.query('INSERT INTO operating_environment(mode, simulated_at) VALUES($1, $2)', [
        mode,
        mode === 'simulation' ? '2026-11-12T08:00:00.000Z' : null,
      ]);
      await client.end();
    }

    const liveUrl = 'postgres://sc:sc@localhost:55433/sentinel_live';
    const simUrl = 'postgres://sc:sc@localhost:55433/sentinel_sim';

    // Cross-binding DB rejection
    await expect(createPgStore(liveUrl, undefined, 'simulation')).rejects.toThrow(/mismatch/);
    await expect(createPgStore(simUrl, undefined, 'live')).rejects.toThrow(/mismatch/);

    const liveStore = await createPgStore(liveUrl, undefined, 'live');
    const simStore = await createPgStore(simUrl, undefined, 'simulation');
    await expect(liveStore.seed(demoSnapshot())).rejects.toThrow(/Cannot seed live/);
    await expect(liveStore.sandbox('reset')).rejects.toThrow(/Sandbox only/);

    await simStore.seed(demoSnapshot());
    const simApi = buildServer({ mode: 'simulation', store: simStore });
    const simApiUrl = await simApi.listen({ host: '127.0.0.1', port: 0 });
    const liveApi = buildServer({ mode: 'live', store: liveStore });
    const liveApiUrl = await liveApi.listen({ host: '127.0.0.1', port: 0 });

    const liveUsers = userStore({
      OPERATING_MODE: 'live',
      BFF_USERS: JSON.stringify([
        { id: 'live-sup', name: 'Live Supervisor', email: 'sup@live.test', role: 'supervisor', password: STRONG_PW },
        { id: 'live-disp', name: 'Live Dispatcher', email: 'disp@live.test', role: 'dispatcher', password: STRONG_PW },
        { id: 'live-buy', name: 'Live Buyer', email: 'buy@live.test', role: 'buyer', password: STRONG_PW },
      ]),
    });

    const prevEnv = {
      OPERATING_MODE: process.env.OPERATING_MODE,
      OTHER_BFF_ORIGIN: process.env.OTHER_BFF_ORIGIN,
      TELEMETRY_API_KEY: process.env.TELEMETRY_API_KEY,
    };
    process.env.OPERATING_MODE = 'simulation';
    const simBff = await buildBff({ mode: 'simulation', api: new HttpApiClient(simApiUrl, fetch, 'simulation'), secret: KEY_C });
    const simBffUrl = await simBff.app.listen({ host: '127.0.0.1', port: 0 });

    process.env.OPERATING_MODE = 'live';
    process.env.OTHER_BFF_ORIGIN = simBffUrl;
    process.env.TELEMETRY_API_KEY = KEY_B;
    const liveApiClient = new HttpApiClient(liveApiUrl, fetch, 'live');
    const liveBff = await buildBff({ mode: 'live', api: liveApiClient, users: liveUsers, secret: KEY_C });
    const liveBffUrl = await liveBff.app.listen({ host: '127.0.0.1', port: 0 });

    try {
      // Live auth options disable demo login
      const opts = (await liveBff.app.inject({ url: '/api/auth/options' })).json();
      expect(opts).toMatchObject({ mode: 'live', demo: false, paired: true });

      // One-click demo endpoint is completely unavailable in live mode
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/auth/demo', payload: { role: 'supervisor' } })).statusCode).toBe(404);

      // Demo login rejected on live BFF
      expect(
        (await liveBff.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'super@sc.local', password: 'super' } }))
          .statusCode,
      ).toBe(401);

      // Simulation token rejected on live BFF even with same raw secret
      const simLogin = (
        await simBff.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'super@sc.local', password: 'super' } })
      ).json();
      expect((await liveBff.app.inject({ url: '/api/dashboard', headers: { authorization: `Bearer ${simLogin.token}` } })).statusCode).toBe(
        401,
      );

      // Live logins
      const loginLive = async (email: string) =>
        (await liveBff.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: STRONG_PW } })).json();
      const sup = await loginLive('sup@live.test');
      const disp = await loginLive('disp@live.test');
      const buyer = await loginLive('buy@live.test');
      const supHeaders = { authorization: `Bearer ${sup.token}` };
      const dispHeaders = { authorization: `Bearer ${disp.token}` };
      const buyerHeaders = { authorization: `Bearer ${buyer.token}` };

      // Live starts empty without demo records
      const emptyDash = (await liveBff.app.inject({ url: '/api/dashboard', headers: supHeaders })).json();
      expect(emptyDash.locations).toEqual([]);
      expect(emptyDash.mode).toBe('live');
      expect(emptyDash.demoReset).toBe(false);
      expect(emptyDash.integrations).toMatchObject({
        telemetryGateway: 'configured',
        dispatchAdapter: 'unavailable',
        receiptAdapter: 'unavailable',
      });

      // Supervisor can switch from Live -> Simulation; dispatcher cannot
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/environment/switch', headers: dispHeaders })).statusCode).toBe(403);
      const sw = await liveBff.app.inject({ method: 'POST', url: '/api/environment/switch', headers: supHeaders });
      expect(sw.statusCode).toBe(200);
      expect(sw.json()).toEqual({ mode: 'simulation', origin: simBffUrl });

      // Manifest onboarding permissions & validation
      const manifest = liveManifest(new Date().toISOString());
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/manifest', headers: dispHeaders, payload: manifest })).statusCode).toBe(403);
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/manifest', headers: supHeaders, payload: { locations: [] } })).statusCode).toBe(
        400,
      );
      const onboarded = await liveBff.app.inject({ method: 'POST', url: '/api/manifest', headers: supHeaders, payload: manifest });
      expect(onboarded.statusCode).toBe(200);
      expect(onboarded.json()).toEqual({ locations: 2, shipments: 1, requirements: 1 });
      // Duplicate manifest rejected
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/manifest', headers: supHeaders, payload: manifest })).statusCode).toBe(409);

      // Live simulator route blocked
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/simulator/cold', headers: supHeaders })).statusCode).toBe(404);
      expect(
        (
          await liveApi.inject({
            method: 'POST',
            url: '/api/v1/simulator/cold',
            headers: { 'x-operating-mode': 'live', 'x-actor-id': 'live-sup', 'x-actor-role': 'supervisor' },
          })
        ).statusCode,
      ).toBe(409);

      // Live telemetry rejects simulated provenance & future timestamps, accepts real telemetry
      const nowIso = new Date().toISOString();
      const badSimTel = await liveApi.inject({
        method: 'POST',
        url: '/api/v1/telemetry',
        headers: { 'x-operating-mode': 'live', 'x-api-key': KEY_B },
        payload: {
          eventId: 'sim-cold-1',
          source: 'device',
          shipmentId: 'SH-LIVE-1',
          observedAt: nowIso,
          recordedAt: nowIso,
          tempC: 11,
          lat: 10.1,
          lon: 76.2,
          seq: 1,
          apiKeyId: 'scenario-driver',
        },
      });
      expect(badSimTel.statusCode).toBe(400);

      const validTel = await liveApi.inject({
        method: 'POST',
        url: '/api/v1/telemetry',
        headers: { 'x-operating-mode': 'live', 'x-api-key': KEY_B },
        payload: {
          eventId: 'sensor-live-001',
          source: 'device',
          shipmentId: 'SH-LIVE-1',
          observedAt: nowIso,
          recordedAt: nowIso,
          tempC: 11.4,
          lat: 10.2,
          lon: 76.25,
          seq: 1,
        },
      });
      expect(validTel.statusCode).toBe(200);
      expect(validTel.json().accepted).toBe(1);

      const liveDash = (await liveBff.app.inject({ url: '/api/dashboard', headers: supHeaders })).json();
      expect(liveDash.shipments[0].qualityHold).toBe(true);
      const crit = liveDash.incidents.find((i: { severity: string }) => i.severity === 'critical');
      expect(crit).toBeDefined();

      // Critical incident acknowledgement requires supervisor/admin
      expect((await liveBff.app.inject({ method: 'POST', url: `/api/alerts/${crit.id}/ack`, headers: buyerHeaders })).statusCode).toBe(403);
      expect((await liveBff.app.inject({ method: 'POST', url: `/api/alerts/${crit.id}/ack`, headers: supHeaders })).statusCode).toBe(200);

      // Physical dispatch/execute blocked honestly in live mode while auth still runs
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/plans/p1/dispatch' })).statusCode).toBe(401);
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/plans/p1/dispatch', headers: buyerHeaders })).statusCode).toBe(403);
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/plans/p1/dispatch', headers: supHeaders })).statusCode).toBe(409);
      expect((await liveBff.app.inject({ method: 'POST', url: '/api/plans/p1/execute', headers: dispHeaders })).statusCode).toBe(409);

      // Live Postgres incremental record creation (tests jsonb array encoding & schema compatibility)
      const addReq = await liveBff.app.inject({
        method: 'POST',
        url: '/api/records',
        headers: supHeaders,
        payload: {
          kind: 'requirement',
          record: {
            id: 'R-LIVE-2',
            customer: 'Regional Depot',
            locationId: 'CLI-1',
            productId: 'P-VAX',
            qtyRequested: 25,
            earliestAt: nowIso,
            latestAt: new Date(Date.now() + 7200_000).toISOString(),
            priority: 'critical',
          },
        },
      });
      expect(addReq.statusCode).toBe(200);

      // Database-backed Live identities must never inherit the provisioning actor's role.
      for(const role of ['driver','buyer','dispatcher']){
        const payload={role,name:'New '+role,email:role+'@team.test',...(role==='buyer'?{location:'HUB-1'}:{})};
        const create={method:'POST' as const,url:'/api/team',payload};
        expect((await liveBff.app.inject({...create,headers:dispHeaders})).statusCode).toBe(403);
        const created=await liveBff.app.inject({...create,headers:supHeaders});
        expect(created.statusCode,created.body).toBe(200);
        expect((await liveBff.app.inject({...create,headers:supHeaders})).statusCode).toBe(409);
        const auth=await liveBff.app.inject({method:'POST',url:'/api/auth/login',payload:{email:payload.email,password:created.json().password,role:'supervisor'}});
        expect(auth.json().user.role).toBe(role);
        const headers={authorization:'Bearer '+auth.json().token};
        const directory=await liveBff.app.inject({url:'/api/team',headers});
        expect(directory.statusCode).toBe(role==='dispatcher'?200:403);
        expect(directory.body).not.toContain('password');
        if(role==='buyer'){
          const record={...manifest.batches[0],id:'LOT-NEW',locationId:'CLI-1'};
          const add=()=>liveBff.app.inject({method:'POST',url:'/api/records',headers,payload:{kind:'batch',record}});
          expect((await add()).statusCode).toBe(403);
          record.locationId='HUB-1';
          expect((await add()).statusCode).toBe(200);
        }
      }
      // Simulation DB stays untouched by live operations
      const simDash = (await simBff.app.inject({ url: '/api/dashboard', headers: { authorization: `Bearer ${simLogin.token}` } })).json();
      expect(simDash.shipments.some((s: { id: string }) => s.id === 'SH-LIVE-1')).toBe(false);
      expect(liveBffUrl).toContain('http://');
    } finally {
      if (prevEnv.OPERATING_MODE === undefined) delete process.env.OPERATING_MODE;
      else process.env.OPERATING_MODE = prevEnv.OPERATING_MODE;
      if (prevEnv.OTHER_BFF_ORIGIN === undefined) delete process.env.OTHER_BFF_ORIGIN;
      else process.env.OTHER_BFF_ORIGIN = prevEnv.OTHER_BFF_ORIGIN;
      if (prevEnv.TELEMETRY_API_KEY === undefined) delete process.env.TELEMETRY_API_KEY;
      else process.env.TELEMETRY_API_KEY = prevEnv.TELEMETRY_API_KEY;
      await liveBff.close();
      await simBff.close();
      await liveApi.close();
      await simApi.close();
      await liveStore.close();
      await simStore.close();
      await pg.stop();
    }
  }, 120_000);

  it('supports representative Kerala simulation speed, moving GPS telemetry, and infeasible scenario', async () => {
    const kerala = keralaSimulationSnapshot();
    expect(kerala.locations.length).toBeGreaterThanOrEqual(9);
    expect(kerala.resources.filter((r) => r.kind === 'vehicle').length).toBeGreaterThanOrEqual(8);
    expect(kerala.shipments.length).toBeGreaterThanOrEqual(10);
    expect(kerala.requirements.length).toBeGreaterThanOrEqual(16);
    expect(detectInvariants(kerala)).toEqual([]);

    const store = new MemoryStore(kerala);
    const api = buildServer({ store, mode: 'simulation' });
    const apiUrl = await api.listen({ host: '127.0.0.1', port: 0 });
    const bff = await buildBff({ mode: 'simulation', api: new HttpApiClient(apiUrl, fetch, 'simulation'), secret: KEY_A });
    try {
      const login = (await bff.app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'super@sc.local', password: 'super' } })).json();
      const headers = { authorization: `Bearer ${login.token}` };
      const initial = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      const shBefore = initial.shipments.find((s: { id: string }) => s.id === 'SH-1');

      const spd = await bff.app.inject({ method: 'POST', url: '/api/simulator/speed-2', headers });
      expect(spd.statusCode).toBe(200);
      expect(spd.json().speed).toBe(2);

      const adv = await bff.app.inject({ method: 'POST', url: '/api/simulator/advance', headers });
      expect(adv.statusCode).toBe(200);
      expect(Date.parse(adv.json().now) - Date.parse(initial.now)).toBe(30 * 60_000);

      const afterAdv = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      expect(afterAdv.simulationSpeed).toBe(2);
      const shAfter = afterAdv.shipments.find((s: { id: string }) => s.id === 'SH-1');
      expect(shAfter.position.lat).not.toBe(shBefore.position.lat);

      const inf = await bff.app.inject({ method: 'POST', url: '/api/simulator/infeasible', headers });
      expect(inf.statusCode).toBe(200);
      const infDash = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      expect(infDash.outlook['R-VAX'].gapAtDeadline).toBeGreaterThan(72);

      const norm = await bff.app.inject({ method: 'POST', url: '/api/simulator/normal', headers });
      expect(norm.statusCode).toBe(200);
      const normDash = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      expect(normDash.shipments.length).toBe(kerala.shipments.length);
      expect(normDash.shipments.find((s: { id: string }) => s.id === 'SH-1')?.qualityHold).toBeFalsy();

      // Demand surge scenario injects regional load and triggers recovery cycle
      const surge = await bff.app.inject({ method: 'POST', url: '/api/simulator/surge', headers });
      expect(surge.statusCode).toBe(200);
      const surgeDash = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      expect(surgeDash.requirements.find((r: { id: string }) => r.id === 'R-VAX')?.qtyRequested).toBe(160);

      // Continuous intelligence: direct telemetry ingestion via BFF in simulation auto-runs anomaly detection & planning
      const tel = await bff.app.inject({
        method: 'POST',
        url: '/api/telemetry',
        headers,
        payload: {
          events: [
            {
              eventId: 'auto-cont-1',
              shipmentId: 'SH-1',
              observedAt: normDash.now,
              recordedAt: normDash.now,
              tempC: 11.2,
              lat: 10.5,
              lon: 76.2,
              seq: 99,
              source: 'device',
            },
          ],
        },
      });
      expect(tel.statusCode).toBe(200);
      const afterTel = (await bff.app.inject({ url: '/api/dashboard', headers })).json();
      expect(afterTel.shipments.find((s: { id: string }) => s.id === 'SH-1')?.qualityHold).toBe(true);
      expect(afterTel.plans.some((p: { snapshotVersion: number }) => p.snapshotVersion === afterTel.version)).toBe(true);
    } finally {
      await bff.close();
      await api.close();
    }
  });
});
