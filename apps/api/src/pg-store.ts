import pg from 'pg';
import type {
  AuthorizationResult,
  Batch,
  DeliveryStatusAction,
  DispatchIntent,
  DomainEvent,
  Evidence,
  Holding,
  Incident,
  Location,
  NetworkSnapshot,
  Product,
  RawTelemetryEvent,
  RecoveryPlan,
  Requirement,
  ReservationResult,
  Resource,
  ResourceClaim,
  Shipment,
  ShipmentStatus,
} from '@sc/contracts';
import type { CycleResult } from '@sc/domain';
import {
  applyService,
  keralaSimulationSnapshot,
  authorizePlan,
  buildDispatchSequence,
  detectAll,
  executePlan,
  simulateCompletion,
  simulateReservation,
  stableHash,
} from '@sc/domain';
import type { Actor, ApiStore, ExecuteResult, IngestResult } from './store.js';

type Row = Record<string, any>;
type Client = pg.PoolClient | pg.Pool;

const num = (value: unknown): number => (value == null ? 0 : Number(value));
const json = (value: unknown): string => JSON.stringify(value ?? null);
const iso = (value: unknown): string => new Date(value as string).toISOString();

export async function createPgStore(connectionString: string, clock?: () => string,mode:'live'|'simulation'='simulation'): Promise<PgStore> {
  const pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
  pool.on('error', (error: Error) => {
    if ((error as { code?: string }).code !== '57P01') console.error('postgres pool error', error);
  });
  try{
    const binding=await pool.query('SELECT mode FROM operating_environment');
    if(binding.rows[0]?.mode!==mode)throw new Error('Database environment mismatch. Provision an explicitly bound database.');
    return new PgStore(pool,clock,mode);
  }catch(error){await pool.end();throw error}
}

export class PgStore implements ApiStore {
  readonly kind = 'postgres' as const;

  constructor(
    private readonly pool: pg.Pool,
    private readonly clock: () => string = () => new Date().toISOString(),
    private readonly mode:'live'|'simulation'='simulation',
  ) {}

  private async q<T extends Row = Row>(client: Client, text: string, values: unknown[] = []): Promise<T[]> {
    const result = await client.query(text, values);
    return result.rows as T[];
  }

  async loadSnapshot(): Promise<NetworkSnapshot> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const snapshot = await this.loadSnapshotWith(client);
      await client.query('COMMIT');
      return snapshot;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async loadSnapshotWith(client: Client): Promise<NetworkSnapshot> {
    const locations = await this.q(client, 'SELECT * FROM locations ORDER BY id');
    const products = await this.q(client, 'SELECT * FROM products ORDER BY id');
    const batches = await this.q(client, 'SELECT * FROM batches ORDER BY id');
    const holdings = await this.q(client, 'SELECT * FROM holdings ORDER BY batch_id, location_id');
    const shipments = await this.q(client, 'SELECT * FROM shipments ORDER BY id');
    const cargo = await this.q(client, 'SELECT * FROM shipment_cargo ORDER BY shipment_id, batch_id');
    const requirements = await this.q(client, 'SELECT * FROM requirements ORDER BY id');
    const resources = await this.q(client, 'SELECT * FROM resources ORDER BY id');
    const claims = await this.q(client, 'SELECT * FROM resource_claims ORDER BY id');
    const evidence = await this.q(client, 'SELECT * FROM evidence ORDER BY id');
    const incidents = await this.q(client, 'SELECT * FROM incidents ORDER BY id');
    const plans = await this.q(client, 'SELECT * FROM plans ORDER BY id');
    const meta = await this.q(client, 'SELECT version FROM network_revision');
    const now=this.mode==='live'?this.clock():iso((await this.q(client,'SELECT simulated_at FROM operating_environment'))[0].simulated_at??keralaSimulationSnapshot().now);
    return {
      now,
      version: Math.max(1, num(meta[0]?.version)),
      locations: locations.map(mapLocation),
      products: products.map(mapProduct),
      batches: batches.map(mapBatch),
      holdings: holdings.map(mapHolding),
      shipments: shipments.map((row) => mapShipment(row, cargo)),
      requirements: requirements.map(mapRequirement),
      resources: resources.map(mapResource),
      claims: claims.map(mapClaim),
      evidence: evidence.map(mapEvidence),
      incidents: incidents.map(mapIncident),
      plans: plans.map((row) => row.plan as RecoveryPlan),
      policy: {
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
          supervisor: 250_000,
          buyer: 100_000,
          dispatcher: 25_000,
          admin: 1_000_000,
          quality: 25_000,
          demand_owner: 0,
        },
        emergencyRoles: ['supervisor', 'admin'],
        supplierLeadHours: 2,
        vehicleSpeedKmh: 55,
        loadMinutes: 15,
        inspectionMinutes: 10,
      },
    };
  }

  async sandbox(action:'reset'|'advance'|'shortage'|'failure'|'delay'|'surge',baseline?:NetworkSnapshot,advanceMinutes=15){
    if(this.mode!=='simulation')throw new Error('Sandbox only');
    const client=await this.pool.connect();
    try{
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      if((await this.q(client,'SELECT mode FROM operating_environment FOR UPDATE'))[0]?.mode!=='simulation')throw new Error('Not a sandbox');
      if(action==='reset'){
        const target = baseline ?? keralaSimulationSnapshot();
        await client.query('DELETE FROM resource_claims; DELETE FROM telemetry; DELETE FROM shipment_cargo; DELETE FROM plans; DELETE FROM incidents; DELETE FROM evidence; DELETE FROM holdings; DELETE FROM requirements; DELETE FROM shipments; DELETE FROM batches; DELETE FROM resources; DELETE FROM products; DELETE FROM locations; DELETE FROM processed_events; DELETE FROM cycle_runs');
        await this.persistSnapshot(client,target);
        await client.query('UPDATE operating_environment SET simulated_at=$1',[target.now]);
      }
      await this.advanceRevision(client);
      await this.appendEvent(client,{id:'sandbox:'+action+':'+Date.now(),type:'simulation.changed',aggregate:{type:'sandbox',id:'simulation'},version:1,occurredAt:new Date().toISOString(),payload:{action}} as unknown as DomainEvent);
      if(action==='advance')await client.query("UPDATE operating_environment SET simulated_at=coalesce(simulated_at,$1::timestamptz)+make_interval(mins => $2)",[keralaSimulationSnapshot().now,advanceMinutes]);
      if(action==='shortage')await client.query('UPDATE holdings SET unavailable=on_hand-encumbered-reserved');
      if(action==='failure')await client.query("UPDATE resources SET available_from=available_to WHERE kind='vehicle'");
      if(action==='delay')await client.query("UPDATE shipments SET status='delayed', eta_at=eta_at+interval '90 minutes' WHERE id=(SELECT id FROM shipments WHERE status='in_transit' ORDER BY id LIMIT 1)");
      if(action==='surge')await client.query("UPDATE requirements SET qty_requested=qty_requested+40, backlog_qty=backlog_qty+40, status=CASE WHEN status='fulfilled' THEN 'partially_served' ELSE status END WHERE id IN ('R-VAX','R-INS-K','R-MILK-K')");
      await client.query('COMMIT');
    }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
  }

  async receiveShipment(
    shipmentId: string,
    actor: Actor,
    note?: string,
  ): Promise<{ ok: true; verifiedQty: number; requirementUpdates: number } | { ok: false; status: number; error: string }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const rows = await this.q(
        client,
        'SELECT id, status, quality_hold, destination_location_id, arrived_at FROM shipments WHERE id=$1 FOR UPDATE',
        [shipmentId],
      );
      const row = rows[0];
      if (!row) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, error: 'Shipment not found' };
      }
      if (row.quality_hold) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'Cargo is on quality hold — supervisor clearance required' };
      }
      if (row.status !== 'arrived') {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'Shipment must arrive at dock before receipt verification' };
      }
      const cargo = await this.q(
        client,
        'SELECT batch_id, product_id, qty, verified_qty FROM shipment_cargo WHERE shipment_id=$1 ORDER BY batch_id FOR UPDATE',
        [shipmentId],
      );
      const now =
        row.arrived_at
          ? iso(row.arrived_at)
          : this.mode === 'live'
            ? this.clock()
            : iso((await this.q(client, 'SELECT simulated_at FROM operating_environment'))[0]?.simulated_at ?? keralaSimulationSnapshot().now);
      let verifiedQty = 0;
      let requirementUpdates = 0;
      for (const line of cargo) {
        const qty = num(line.qty);
        const already = num(line.verified_qty);
        let left = Math.max(0, qty - already);
        if (left <= 0) continue;
        await client.query('UPDATE shipment_cargo SET verified_qty=$3 WHERE shipment_id=$1 AND batch_id=$2', [
          shipmentId,
          line.batch_id,
          qty,
        ]);
        verifiedQty += left;
        const reqRows = await this.q(
          client,
          "SELECT * FROM requirements WHERE location_id=$1 AND product_id=$2 AND status NOT IN ('fulfilled','cancelled') ORDER BY latest_at FOR UPDATE",
          [row.destination_location_id, line.product_id],
        );
        for (const rr of reqRows) {
          if (left <= 0) break;
          const req = mapRequirement(rr);
          const needed = Math.max(0, req.qtyRequested - req.servedQty - req.lateServedQty);
          const take = Math.min(left, needed);
          if (take > 0) {
            applyService(req, take, now);
            left -= take;
            requirementUpdates += 1;
            await client.query(
              'UPDATE requirements SET served_qty=$2, late_served_qty=$3, historical_miss_qty=$4, backlog_qty=$5, status=$6 WHERE id=$1',
              [req.id, req.servedQty, req.lateServedQty, req.historicalMissQty, req.backlogQty, req.status],
            );
            await this.appendEvent(client, {
              id: `evt:receipt:${shipmentId}:${req.id}:${Date.now()}`,
              type: 'requirement.updated',
              aggregate: { type: 'requirement', id: req.id },
              version: 1,
              occurredAt: now,
              payload: { requirementId: req.id, servedQty: req.servedQty, status: req.status },
            } as unknown as DomainEvent);
          }
        }
        if (left > 0) {
          await client.query(
            `INSERT INTO holdings (batch_id, location_id, on_hand, encumbered, reserved, unavailable)
             VALUES ($1,$2,$3,0,0,0) ON CONFLICT (batch_id, location_id) DO UPDATE SET on_hand=holdings.on_hand+$3`,
            [line.batch_id, row.destination_location_id, left],
          );
        }
      }
      if (verifiedQty === 0) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'Shipment cargo already verified' };
      }
      await this.advanceRevision(client);
      await this.auditWith(client, actor, 'warehouse.receipt_verified', shipmentId, {
        verifiedQty,
        requirementUpdates,
        ...(note ? { note } : {}),
      });
      await client.query('COMMIT');
      return { ok: true, verifiedQty, requirementUpdates };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async updateShipmentStatus(
    shipmentId: string,
    driverId: string,
    action: DeliveryStatusAction,
    note?: string,
  ): Promise<
    | { ok: true; status: ShipmentStatus; held: boolean; arrivedAt?: string }
    | { ok: false; status: number; error: string }
  > {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const rows = await this.q(
        client,
        'SELECT id, status, driver, quality_hold, destination_location_id FROM shipments WHERE id=$1 FOR UPDATE',
        [shipmentId],
      );
      const row = rows[0];
      if (!row || row.driver !== driverId) {
        await client.query('ROLLBACK');
        return { ok: false, status: 404, error: 'Delivery not assigned' };
      }
      const now =
        this.mode === 'live'
          ? this.clock()
          : new Date(
              Date.parse(
                (await this.q(client, 'SELECT simulated_at FROM operating_environment'))[0]?.simulated_at ??
                  keralaSimulationSnapshot().now,
              ),
            ).toISOString();
      if (action === 'start_trip') {
        if (row.status !== 'planned') {
          await client.query('ROLLBACK');
          return { ok: false, status: 409, error: 'Trip already started or completed' };
        }
        await client.query("UPDATE shipments SET status='in_transit', depart_at=$2 WHERE id=$1", [shipmentId, now]);
        await this.advanceRevision(client);
        await client.query(
          'INSERT INTO audit_log (at, actor, role, action, subject, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [now, driverId, 'driver', 'driver.started', shipmentId, JSON.stringify(note ? { note } : {}), '0', stableHash({ shipmentId, action, now })],
        );
        await this.appendEvent(client, {
          id: `evt:driver:${shipmentId}:start:${Date.now()}`,
          type: 'shipment.started',
          aggregate: { type: 'shipment', id: shipmentId },
          version: 1,
          occurredAt: now,
          payload: { shipmentId, status: 'in_transit', note },
        } as unknown as DomainEvent);
        await client.query('COMMIT');
        return { ok: true, status: 'in_transit', held: Boolean(row.quality_hold) };
      }
      if (row.quality_hold) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'Cargo is on quality hold — supervisor clearance required' };
      }
      if (!['in_transit', 'delayed'].includes(String(row.status))) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'Delivery is not active in transit' };
      }
      await client.query("UPDATE shipments SET status='arrived', arrived_at=$2, last_ping_at=$2 WHERE id=$1", [
        shipmentId,
        now,
      ]);
      await this.advanceRevision(client);
      await client.query(
        'INSERT INTO audit_log (at, actor, role, action, subject, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [now, driverId, 'driver', 'driver.arrived', shipmentId, JSON.stringify(note ? { note } : {}), '0', stableHash({ shipmentId, action, now })],
      );
      await this.appendEvent(client, {
        id: `evt:driver:${shipmentId}:arrived:${Date.now()}`,
        type: 'shipment.arrived',
        aggregate: { type: 'shipment', id: shipmentId },
        version: 1,
        occurredAt: now,
        payload: { shipmentId, status: 'arrived', note },
      } as unknown as DomainEvent);
      await client.query('COMMIT');
      return { ok: true, status: 'arrived', held: false, arrivedAt: now };
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async addLiveRecord(kind: 'location' | 'batch' | 'requirement' | 'shipment', data: Record<string, unknown>, actor: Actor) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      if (kind === 'location') {
        const l = data as unknown as Location;
        await client.query(
          `INSERT INTO locations (id,name,kind,lat,lon,region,capacity_kg,docks) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, lat=EXCLUDED.lat, lon=EXCLUDED.lon, region=EXCLUDED.region, capacity_kg=EXCLUDED.capacity_kg, docks=EXCLUDED.docks`,
          [l.id, l.name, l.kind, l.lat, l.lon, l.region, l.capacityKg, l.docks],
        );
      } else if (kind === 'batch') {
        const b = data as unknown as Batch;
        await client.query(
          `INSERT INTO products (id,name,unit,category,temp_min_c,temp_max_c,shelf_life_hours,unit_value,substitute_for)
           VALUES ($1,$2,$3,'pharma',2,8,72,1000,'[]'::jsonb) ON CONFLICT (id) DO NOTHING`,
          [b.productId, String((data as { productName?: string }).productName ?? b.productId), String((data as { unit?: string }).unit ?? 'units')],
        );
        await client.query(
          `INSERT INTO batches (id,product_id,lot,qty,location_id,produced_at,expires_at,state,unit_cost,latest_temp_c,last_temp_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
           ON CONFLICT (id) DO UPDATE SET qty=EXCLUDED.qty, state=EXCLUDED.state, location_id=EXCLUDED.location_id`,
          [b.id, b.productId, b.lot, b.qty, b.locationId, b.producedAt, b.expiresAt, b.state, b.unitCost ?? 1000, b.latestTempC ?? null, b.lastTempAt ?? null],
        );
        await client.query(
          `INSERT INTO holdings (batch_id, location_id, on_hand, encumbered, reserved, unavailable)
           VALUES ($1,$2,$3,0,0,0) ON CONFLICT (batch_id, location_id) DO UPDATE SET on_hand=EXCLUDED.on_hand`,
          [b.id, b.locationId, b.qty],
        );
      } else if (kind === 'requirement') {
        const r = data as unknown as Requirement;
        await client.query(
          `INSERT INTO requirements (id,demand_owner,customer,location_id,product_id,qty_requested,earliest_at,latest_at,priority,protected,served_qty,late_served_qty,historical_miss_qty,backlog_qty,status,allowed_substitute_product_ids,source,unit_value,notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,0,0,$6,'open','[]'::jsonb,'order',1000,$11)
           ON CONFLICT (id) DO UPDATE SET qty_requested=EXCLUDED.qty_requested, latest_at=EXCLUDED.latest_at, priority=EXCLUDED.priority`,
          [r.id, r.demandOwner ?? actor.id, r.customer, r.locationId, r.productId, r.qtyRequested, r.earliestAt ?? new Date().toISOString(), r.latestAt, r.priority, Boolean(r.protected), r.notes ?? null],
        );
      } else if (kind === 'shipment') {
        const sh = data as unknown as Shipment;
        await client.query(
          `INSERT INTO resources (id,kind,name,location_id,capacity_kg,reefer,cost_per_km,available_from,available_to)
           VALUES ($1,'vehicle',$1,$2,1500,$3,90,$4,$5) ON CONFLICT (id) DO NOTHING`,
          [sh.vehicleId, sh.originLocationId, Boolean(sh.reefer), sh.departAt, sh.etaAt],
        );
        await client.query(
          `INSERT INTO shipments (id,vehicle_id,origin_location_id,destination_location_id,depart_at,eta_at,arrived_at,status,reefer,quality_hold,temperature_c,last_ping_at,distance_km,driver,source,notes)
           VALUES ($1,$2,$3,$4,$5,$6,NULL,$7,$8,false,NULL,NULL,$9,$10,'own',$11)
           ON CONFLICT (id) DO UPDATE SET eta_at=EXCLUDED.eta_at, status=EXCLUDED.status`,
          [sh.id, sh.vehicleId, sh.originLocationId, sh.destinationLocationId, sh.departAt, sh.etaAt, sh.status, Boolean(sh.reefer), sh.distanceKm, sh.driver, sh.notes ?? null],
        );
        for (const c of sh.cargo) {
          await client.query(
            `INSERT INTO products (id,name,unit,category,temp_min_c,temp_max_c,shelf_life_hours,unit_value,substitute_for)
             VALUES ($1,$1,'units','pharma',2,8,72,1000,'[]'::jsonb) ON CONFLICT (id) DO NOTHING`,
            [c.productId],
          );
          await client.query(
            `INSERT INTO shipment_cargo (shipment_id,batch_id,product_id,qty,verified_qty) VALUES ($1,$2,$3,$4,0)
             ON CONFLICT (shipment_id,batch_id) DO UPDATE SET qty=EXCLUDED.qty, product_id=EXCLUDED.product_id`,
            [sh.id, c.batchId, c.productId, c.qty],
          );
        }
      }
      await this.advanceRevision(client);
      const at = new Date().toISOString();
      await client.query(
        'INSERT INTO audit_log (at, actor, role, action, subject, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [at, actor.id, actor.role, `record.${kind}`, String(data.id ?? kind), JSON.stringify({ kind }), '0', stableHash({ kind, data, at })],
      );
      await this.appendEvent(client, {
        id: `evt:record:${kind}:${String(data.id ?? Date.now())}:${Date.now()}`,
        type: 'record.created',
        aggregate: { type: kind, id: String(data.id ?? kind) },
        version: 1,
        occurredAt: at,
        payload: { kind, id: data.id },
      } as unknown as DomainEvent);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  }

  async seed(snapshot: NetworkSnapshot): Promise<void> {
    if(this.mode!=='simulation')throw new Error('Cannot seed live operations');
    return this.initialize(snapshot,'simulation');
  }
  async initialize(snapshot: NetworkSnapshot,expected:'live'|'simulation'): Promise<void> {
    if(expected!==this.mode)throw new Error('Wrong database mode');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      if((await this.q(client,'SELECT mode FROM operating_environment FOR UPDATE'))[0]?.mode!==expected||(await this.q(client,'SELECT id FROM locations LIMIT 1')).length)throw new Error('Requires an empty bound database');
      await this.persistSnapshot(client, snapshot);
      await this.advanceRevision(client);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async saveCycle(result: CycleResult): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const revision = num((await this.q(client, 'SELECT version FROM network_revision'))[0].version);
      if (result.plans.some((plan) => plan.snapshotVersion !== revision))
        throw Object.assign(new Error('Stale cycle. Retry.'), { statusCode: 409 });
      for (const incident of result.incidents) await this.upsertIncident(client, incident);
      for (const plan of result.plans) {
        const existing = await this.q(client, 'SELECT id FROM plans WHERE id=$1', [plan.id]);
        if (!existing.length) await this.upsertPlan(client, plan);
      }
      await this.appendEvent(client, {
        id: `evt:cycle:${stableHash(result.selected.map((p) => p.id)).slice(0, 12)}:${Date.now()}`,
        type: 'plan.proposed',
        aggregate: { type: 'cycle', id: `v${revision}` },
        version: 1,
        occurredAt: new Date().toISOString(),
        payload: { selected: result.selected.map((p) => p.id), incidents: result.incidents.map((i) => i.id) },
      } as unknown as DomainEvent);
      await client.query(
        'INSERT INTO cycle_runs (snapshot_version, incident_count, selected_plan_ids, baseline_objective, notes) VALUES ($1,$2,$3,$4,$5)',
        [
          revision,
          result.incidents.length,
          json(result.selected.map((p) => p.id)),
          json(result.baseline),
          json(result.notes),
        ],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getPlan(id: string): Promise<RecoveryPlan | undefined> {
    const rows = await this.q(this.pool, 'SELECT plan FROM plans WHERE id = $1', [id]);
    return rows[0]?.plan as RecoveryPlan | undefined;
  }

  async savePlan(plan: RecoveryPlan): Promise<void> {
    await this.upsertPlan(this.pool, plan);
  }

  async reserve(planId: string, actor: Actor): Promise<ReservationResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const planRows = await this.q(client, 'SELECT plan FROM plans WHERE id = $1 FOR UPDATE', [planId]);
      if (!planRows[0]) throw new Error(`unknown plan ${planId}`);
      const plan = planRows[0].plan as RecoveryPlan;
      if (plan.reservation?.status === 'reserved') {
        await client.query('COMMIT');
        return plan.reservation;
      }
      const snapshot = await this.loadSnapshotWith(client);
      const candidate = simulateReservation(snapshot, plan);
      if (candidate.status === 'rejected') {
        plan.reservation = candidate;
        plan.status = 'rejected';
        await this.upsertPlan(client, plan);
        await this.auditWith(client, actor, 'plan.reserve.rejected', planId, { reason: candidate.reason });
        await client.query('COMMIT');
        return candidate;
      }
      const lines = [...candidate.stock].sort((a, b) =>
        `${a.batchId}@${a.locationId}`.localeCompare(`${b.batchId}@${b.locationId}`),
      );
      for (const line of lines) {
        const held = await this.q(
          client,
          'SELECT on_hand, encumbered, reserved, unavailable FROM holdings WHERE batch_id=$1 AND location_id=$2 FOR UPDATE',
          [line.batchId, line.locationId],
        );
        if (!held[0]) throw new Error(`holding missing ${line.batchId}@${line.locationId}`);
        const available =
          num(held[0].on_hand) - num(held[0].encumbered) - num(held[0].reserved) - num(held[0].unavailable);
        if (available < line.qty) throw new Error(`insufficient stock at reservation time for ${line.batchId}`);
        await client.query('UPDATE holdings SET reserved = reserved + $3 WHERE batch_id=$1 AND location_id=$2', [
          line.batchId,
          line.locationId,
          line.qty,
        ]);
      }
      for (const action of plan.actions) {
        for (const [index, claim] of action.resourceClaims.entries()) {
          const id = `claim:${plan.id}:${action.id}:${index}`;
          await client.query(
            `INSERT INTO resource_claims (id, resource_id, start_at, end_at, plan_id, action_id, status)
             VALUES ($1,$2,$3,$4,$5,$6,'reserved') ON CONFLICT (id) DO NOTHING`,
            [id, claim.resourceId, claim.start, claim.end, planId, action.id],
          );
        }
      }
      plan.reservation = candidate;
      plan.status = 'reserved';
      await this.upsertPlan(client, plan);
      await client.query(
        'INSERT INTO processed_events (event_id, kind, result) VALUES ($1,$2,$3) ON CONFLICT (event_id) DO NOTHING',
        [`reserve:${planId}`, 'plan.reserved', json(candidate)],
      );
      await this.auditWith(client, actor, 'plan.reserved', planId, { stock: candidate.stock, spend: candidate.spend });
      await client.query('COMMIT');
      return candidate;
    } catch (error) {
      await client.query('ROLLBACK');
      if ((error as { code?: string }).code === '23P01') {
        return {
          planId,
          status: 'rejected',
          reason: 'resource claim overlaps an existing reservation',
          stock: [],
          resourceClaimIds: [],
          spend: 0,
          expiresAt: new Date().toISOString(),
        };
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async authorize(planId: string, actor: Actor): Promise<AuthorizationResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const rows = await this.q(client, 'SELECT plan FROM plans WHERE id=$1 FOR UPDATE', [planId]);
      if (!rows[0]) throw new Error(`unknown plan ${planId}`);
      const plan = rows[0].plan as RecoveryPlan;
      const snapshot = await this.loadSnapshotWith(client);
      const result = authorizePlan(snapshot, plan, actor);
      plan.authorization = result;
      if (result.decision === 'authorized') plan.status = 'authorized';
      await this.upsertPlan(client, plan);
      await this.auditWith(client, actor, `plan.${result.decision}`, planId, { reason: result.reason });
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async dispatch(planId: string): Promise<DispatchIntent[]> {
    if(this.mode==='live')throw new Error('Dispatch adapter unavailable');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const rows = await this.q(client, 'SELECT plan FROM plans WHERE id=$1 FOR UPDATE', [planId]);
      if (!rows[0]) throw new Error(`unknown plan ${planId}`);
      const plan = rows[0].plan as RecoveryPlan;
      const snapshot = await this.loadSnapshotWith(client);
      const intents = buildDispatchSequence(snapshot, plan);
      if (plan.dispatch?.length || !intents.length) {
        await client.query('ROLLBACK');
        return [];
      }
      plan.dispatch = intents;
      if (intents.length > 0) plan.status = 'dispatched';
      await this.upsertPlan(client, plan);
      await this.appendEvent(client, {
        id: `evt:dispatch:${planId}:${intents.length}`,
        type: 'plan.dispatched',
        aggregate: { type: 'plan', id: planId },
        version: 1,
        occurredAt: new Date().toISOString(),
        payload: { intents: intents.map((i) => i.externalId) },
      } as unknown as DomainEvent);
      await client.query('COMMIT');
      return intents;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async execute(planId: string, options: { partialQty?: number }): Promise<ExecuteResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const rows = await this.q(client, 'SELECT plan FROM plans WHERE id=$1 FOR UPDATE', [planId]);
      if (!rows[0]) throw new Error(`unknown plan ${planId}`);
      const plan = rows[0].plan as RecoveryPlan;
      const processed = await this.q(client, 'SELECT 1 FROM processed_events WHERE event_id=$1', [`execute:${planId}`]);
      if (!plan.dispatch?.length || processed[0]) {
        await client.query('COMMIT');
        return { reports: [], reconciliations: [], events: [], duplicates: [`execute:${planId}`] };
      }
      const snapshot = await this.loadSnapshotWith(client);
      if(this.mode==='live')throw new Error('Receipt adapter unavailable');
      const inputs = simulateCompletion(snapshot, plan, options);
      const result = executePlan(snapshot, plan, inputs);
      if (result.reports.length === 0) {
        await client.query('ROLLBACK');
        return { reports: [], reconciliations: [], events: [], duplicates: [] };
      }
      await this.persistSnapshot(client, result.snapshot);
      await this.advanceRevision(client);
      const failed = result.reports.some((r) => r.outcome === 'failed');
      const partial = result.reports.some((r) => r.outcome === 'partial');
      plan.reports = result.reports;
      plan.status = failed ? 'failed' : partial ? 'partially_executed' : 'verified';
      await this.upsertPlan(client, plan);
      await client.query(
        'INSERT INTO processed_events (event_id, kind, result) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [`execute:${planId}`, 'plan.executed', json({ reports: result.reports.length })],
      );
      for (const event of result.events) await this.appendEvent(client, event);
      await client.query('COMMIT');
      return {
        reports: result.reports,
        reconciliations: result.reconciliations,
        events: result.events,
        duplicates: result.duplicates,
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async telemetryHistory(client: Client = this.pool): Promise<Map<string, RawTelemetryEvent[]>> {
    const samples = await this.q(client, 'SELECT * FROM telemetry ORDER BY observed_at, seq');
    const byShipment = new Map<string, RawTelemetryEvent[]>();
    for (const row of samples) {
      const list = byShipment.get(row.shipment_id) ?? [];
      list.push({
        eventId: row.event_id,
        shipmentId: row.shipment_id,
        observedAt: iso(row.observed_at),
        recordedAt: iso(row.recorded_at),
        tempC: num(row.temp_c),
        lat: num(row.lat),
        lon: num(row.lon),
        seq: num(row.seq),
        source: row.source,
      });
      byShipment.set(row.shipment_id, list);
    }
    return byShipment;
  }

  private async advanceRevision(client: Client) {
    await client.query('UPDATE network_revision SET version=version+1');
    const pending = await this.q(client, "SELECT plan FROM plans WHERE status IN ('authorized','reserved') FOR UPDATE");
    for (const { plan: raw } of pending) {
      const plan = raw as RecoveryPlan;
      if (plan.dispatch?.length || plan.reservation?.status !== 'reserved') continue;
      for (const line of plan.reservation.stock) {
        const changed = await client.query(
          'UPDATE holdings SET reserved=reserved-$3 WHERE batch_id=$1 AND location_id=$2 AND reserved >= $3',
          [line.batchId, line.locationId, line.qty],
        );
        if (changed.rowCount !== 1) throw new Error('Reservation ledger mismatch');
      }
      await client.query("UPDATE resource_claims SET status='released' WHERE plan_id=$1", [plan.id]);
      plan.status = 'superseded';
      plan.reservation = { ...plan.reservation, status: 'rejected', reason: 'revision changed' };
      await this.upsertPlan(client, plan);
    }
  }

  async ingestTelemetry(events: RawTelemetryEvent[]): Promise<IngestResult> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      let accepted = 0;
      let duplicates = 0;
      for (const event of events) {
        const inserted = await client.query(
          `INSERT INTO telemetry (event_id, shipment_id, observed_at, recorded_at, temp_c, lat, lon, seq, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
          [
            event.eventId,
            event.shipmentId,
            event.observedAt,
            event.recordedAt,
            event.tempC,
            event.lat,
            event.lon,
            event.seq,
            event.source,
          ],
        );
        if (inserted.rowCount === 0) {
          duplicates += 1;
          continue;
        }
        accepted += 1;
        await client.query(
          'UPDATE shipments SET temperature_c=$2, last_ping_at=$3 WHERE id=$1 AND (last_ping_at IS NULL OR last_ping_at <= $3)',
          [event.shipmentId, event.tempC, event.observedAt],
        );
      }
      if (!accepted) {
        await client.query('COMMIT');
        return { accepted, duplicates, incidentIds: [] };
      }
      await this.advanceRevision(client);
      await client.query(`UPDATE shipments s SET quality_hold=true WHERE EXISTS (
        SELECT 1 FROM telemetry t JOIN shipment_cargo c ON c.shipment_id=t.shipment_id
        JOIN products p ON p.id=c.product_id WHERE t.shipment_id=s.id AND
        (t.temp_c < p.temp_min_c OR t.temp_c > p.temp_max_c))`);
      const snapshot = await this.loadSnapshotWith(client);
      const byShipment = await this.telemetryHistory(client);
      const detection = detectAll(snapshot, byShipment);
      for (const incident of detection.incidents) await this.upsertIncident(client, incident);
      await this.appendEvent(client, {
        id: `evt:telemetry:${events.map((e) => e.eventId).join(',')}`.slice(0, 180),
        type: 'telemetry.ingested',
        aggregate: { type: 'telemetry', id: events[0].shipmentId },
        version: 1,
        occurredAt: new Date().toISOString(),
        payload: { accepted, duplicates, incidents: detection.incidents.map((i) => i.id) },
      } as unknown as DomainEvent);
      await client.query('COMMIT');
      return { accepted, duplicates, incidentIds: detection.incidents.map((i) => i.id) };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async acknowledgeIncident(id: string, actor: Actor): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      const result = await client.query("UPDATE incidents SET status='investigating' WHERE id=$1", [id]);
      if (result.rowCount === 0) {
        await client.query('ROLLBACK');
        return false;
      }
      await this.auditWith(client, actor, 'incident.acknowledged', id, {});
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async audit(actor: Actor, action: string, subject: string, detail: Record<string, unknown>): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT version FROM network_revision FOR UPDATE');
      await this.auditWith(client, actor, action, subject, detail);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async auditEntries() {
    return this.q(
      this.pool,
      'SELECT at,actor,role,action,subject,detail,prev_hash AS "prevHash",hash FROM audit_log ORDER BY id DESC LIMIT 100',
    );
  }

  private async auditWith(
    client: Client,
    actor: Actor,
    action: string,
    subject: string,
    detail: Record<string, unknown>,
  ): Promise<void> {
    await client.query('LOCK TABLE audit_log IN EXCLUSIVE MODE');
    const last = await this.q(client, 'SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1');
    const prevHash = (last[0]?.hash as string) ?? 'GENESIS';
    const at = new Date().toISOString();
    const body = { at, actor: actor.id, role: actor.role, action, subject, detail, prevHash };
    const hash = stableHash(body);
    await client.query(
      'INSERT INTO audit_log (at, actor, role, action, subject, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [at, actor.id, actor.role, action, subject, json(detail), prevHash, hash],
    );
  }

  private async appendEvent(client: Client, event: DomainEvent): Promise<void> {
    await client.query('INSERT INTO outbox (topic, key, payload) VALUES ($1,$2,$3)', [
      'sc.events',
      `${event.aggregate.type}:${event.aggregate.id}`,
      json({
        id: event.id,
        type: event.type,
        aggregate: event.aggregate,
        version: event.version,
        occurredAt: event.occurredAt,
        payload: event.payload,
      }),
    ]);
  }

  private async upsertIncident(client: Client, incident: Incident): Promise<void> {
    await client.query(
      `INSERT INTO incidents (id, kind, severity, cause, status, detected_at, shipment_id, location_id, product_id, affected_requirement_ids, evidence_ids, summary, closure)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, summary=EXCLUDED.summary, evidence_ids=EXCLUDED.evidence_ids`,
      [
        incident.id,
        incident.kind,
        incident.severity,
        incident.cause,
        incident.status,
        incident.detectedAt,
        incident.shipmentId ?? null,
        incident.locationId ?? null,
        incident.productId ?? null,
        json(incident.affectedRequirementIds),
        json(incident.evidenceIds),
        incident.summary,
        incident.closure,
      ],
    );
  }

  private async upsertPlan(client: Client, plan: RecoveryPlan): Promise<void> {
    await client.query(
      `INSERT INTO plans (id, incident_id, version, status, snapshot_version, signature, plan, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status, plan=EXCLUDED.plan, snapshot_version=EXCLUDED.snapshot_version, updated_at=now()`,
      [plan.id, plan.incidentId, plan.version, plan.status, plan.snapshotVersion, plan.signature, json(plan)],
    );
  }

  private async persistSnapshot(client: Client, snapshot: NetworkSnapshot): Promise<void> {
    for (const location of snapshot.locations) {
      await client.query(
        `INSERT INTO locations (id,name,kind,lat,lon,region,capacity_kg,docks) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, capacity_kg=EXCLUDED.capacity_kg, docks=EXCLUDED.docks`,
        [
          location.id,
          location.name,
          location.kind,
          location.lat,
          location.lon,
          location.region,
          location.capacityKg,
          location.docks,
        ],
      );
    }
    for (const product of snapshot.products) {
      await client.query(
        `INSERT INTO products (id,name,unit,category,temp_min_c,temp_max_c,shelf_life_hours,unit_value,substitute_for)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO NOTHING`,
        [
          product.id,
          product.name,
          product.unit,
          product.category,
          product.tempMinC,
          product.tempMaxC,
          product.shelfLifeHours,
          product.unitValue,
          json(product.substituteFor),
        ],
      );
    }
    for (const batch of snapshot.batches) {
      await client.query(
        `INSERT INTO batches (id,product_id,lot,qty,location_id,produced_at,expires_at,state,unit_cost,latest_temp_c,last_temp_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (id) DO UPDATE SET qty=EXCLUDED.qty, state=EXCLUDED.state, location_id=EXCLUDED.location_id, latest_temp_c=EXCLUDED.latest_temp_c`,
        [
          batch.id,
          batch.productId,
          batch.lot,
          batch.qty,
          batch.locationId,
          batch.producedAt,
          batch.expiresAt,
          batch.state,
          batch.unitCost,
          batch.latestTempC ?? null,
          batch.lastTempAt ?? null,
        ],
      );
    }
    for (const holding of snapshot.holdings) {
      await client.query(
        `INSERT INTO holdings (batch_id, location_id, on_hand, encumbered, reserved, unavailable)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (batch_id, location_id) DO UPDATE SET on_hand=EXCLUDED.on_hand, encumbered=EXCLUDED.encumbered, reserved=EXCLUDED.reserved, unavailable=EXCLUDED.unavailable`,
        [
          holding.batchId,
          holding.locationId,
          holding.onHand,
          holding.encumbered,
          holding.reserved,
          holding.unavailable,
        ],
      );
    }
    for (const shipment of snapshot.shipments) {
      await client.query(
        `INSERT INTO shipments (id,vehicle_id,origin_location_id,destination_location_id,depart_at,eta_at,arrived_at,status,reefer,quality_hold,temperature_c,last_ping_at,distance_km,driver,source,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         ON CONFLICT (id) DO UPDATE SET eta_at=EXCLUDED.eta_at, arrived_at=EXCLUDED.arrived_at, status=EXCLUDED.status, quality_hold=EXCLUDED.quality_hold, temperature_c=EXCLUDED.temperature_c, last_ping_at=EXCLUDED.last_ping_at`,
        [
          shipment.id,
          shipment.vehicleId,
          shipment.originLocationId,
          shipment.destinationLocationId,
          shipment.departAt,
          shipment.etaAt,
          shipment.arrivedAt ?? null,
          shipment.status,
          shipment.reefer,
          Boolean(shipment.qualityHold),
          shipment.temperatureC ?? null,
          shipment.lastPingAt ?? null,
          shipment.distanceKm,
          shipment.driver,
          shipment.source,
          shipment.notes ?? null,
        ],
      );
      for (const line of shipment.cargo) {
        await client.query(
          `INSERT INTO shipment_cargo (shipment_id,batch_id,product_id,qty,verified_qty) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (shipment_id,batch_id) DO UPDATE SET qty=EXCLUDED.qty, verified_qty=EXCLUDED.verified_qty`,
          [shipment.id, line.batchId, line.productId, line.qty, line.verifiedQty],
        );
      }
    }
    for (const req of snapshot.requirements) {
      await client.query(
        `INSERT INTO requirements (id,demand_owner,customer,location_id,product_id,qty_requested,earliest_at,latest_at,priority,protected,served_qty,late_served_qty,historical_miss_qty,backlog_qty,status,allowed_substitute_product_ids,source,unit_value,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
         ON CONFLICT (id) DO UPDATE SET qty_requested=EXCLUDED.qty_requested, served_qty=EXCLUDED.served_qty, late_served_qty=EXCLUDED.late_served_qty, historical_miss_qty=EXCLUDED.historical_miss_qty, backlog_qty=EXCLUDED.backlog_qty, status=EXCLUDED.status, latest_at=EXCLUDED.latest_at`,
        [
          req.id,
          req.demandOwner,
          req.customer,
          req.locationId,
          req.productId,
          req.qtyRequested,
          req.earliestAt,
          req.latestAt,
          req.priority,
          req.protected,
          req.servedQty,
          req.lateServedQty,
          req.historicalMissQty,
          req.backlogQty,
          req.status,
          json(req.allowedSubstituteProductIds),
          req.source,
          req.unitValue,
          req.notes ?? null,
        ],
      );
    }
    for (const resource of snapshot.resources) {
      await client.query(
        `INSERT INTO resources (id,kind,name,location_id,capacity_kg,reefer,cost_per_km,supplies,available_from,available_to)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          resource.id,
          resource.kind,
          resource.name,
          resource.locationId ?? null,
          resource.capacityKg ?? null,
          resource.reefer ?? null,
          resource.costPerKm ?? null,
          json(resource.supplies ?? []),
          resource.availableFrom,
          resource.availableTo,
        ],
      );
    }
    for (const claim of snapshot.claims) {
      await client.query(
        `INSERT INTO resource_claims (id,resource_id,start_at,end_at,plan_id,action_id,status) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (id) DO UPDATE SET status=EXCLUDED.status`,
        [claim.id, claim.resourceId, claim.start, claim.end, claim.planId, claim.actionId, claim.status],
      );
    }
    for (const ev of snapshot.evidence) {
      await client.query(
        `INSERT INTO evidence (id,kind,subject_id,subject_type,recorded_at,effective_at,payload,source,confidence,supersedes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
        [
          ev.id,
          ev.kind,
          ev.subjectId,
          ev.subjectType,
          ev.recordedAt,
          ev.effectiveAt,
          json(ev.payload),
          ev.source,
          ev.confidence,
          ev.supersedes ?? null,
        ],
      );
    }
    for (const incident of snapshot.incidents) await this.upsertIncident(client, incident);
    if (snapshot.readings) {
      let seq = 1;
      for (const [shipmentId, samples] of Object.entries(snapshot.readings)) {
        for (const sample of samples) {
          await client.query(
            `INSERT INTO telemetry (event_id, shipment_id, observed_at, recorded_at, temp_c, lat, lon, seq, source)
             VALUES ($1,$2,$3,$3,$4,$5,$6,$7,'device') ON CONFLICT (event_id) DO NOTHING`,
            [
              `seed:${shipmentId}:${sample.observedAt}:${seq}`,
              shipmentId,
              sample.observedAt,
              sample.tempC,
              sample.lat ?? 10.0159,
              sample.lon ?? 76.3419,
              seq++,
            ],
          );
        }
      }
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

function mapLocation(row: Row): Location {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    lat: num(row.lat),
    lon: num(row.lon),
    region: row.region,
    capacityKg: num(row.capacity_kg),
    docks: num(row.docks),
  };
}
function mapProduct(row: Row): Product {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    category: row.category,
    tempMinC: num(row.temp_min_c),
    tempMaxC: num(row.temp_max_c),
    shelfLifeHours: num(row.shelf_life_hours),
    unitValue: num(row.unit_value),
    substituteFor: row.substitute_for,
  };
}
function mapBatch(row: Row): Batch {
  return {
    id: row.id,
    productId: row.product_id,
    lot: row.lot,
    qty: num(row.qty),
    locationId: row.location_id,
    producedAt: iso(row.produced_at),
    expiresAt: iso(row.expires_at),
    state: row.state,
    unitCost: num(row.unit_cost),
    latestTempC: row.latest_temp_c == null ? undefined : num(row.latest_temp_c),
    lastTempAt: row.last_temp_at ? iso(row.last_temp_at) : undefined,
  };
}
function mapHolding(row: Row): Holding {
  return {
    batchId: row.batch_id,
    locationId: row.location_id,
    onHand: num(row.on_hand),
    encumbered: num(row.encumbered),
    reserved: num(row.reserved),
    unavailable: num(row.unavailable),
  };
}
function mapShipment(row: Row, cargo: Row[]): Shipment {
  return {
    id: row.id,
    vehicleId: row.vehicle_id,
    originLocationId: row.origin_location_id,
    destinationLocationId: row.destination_location_id,
    departAt: iso(row.depart_at),
    etaAt: iso(row.eta_at),
    arrivedAt: row.arrived_at ? iso(row.arrived_at) : undefined,
    status: row.status,
    cargo: cargo
      .filter((c) => c.shipment_id === row.id)
      .map((c) => ({
        batchId: c.batch_id,
        productId: c.product_id,
        qty: num(c.qty),
        verifiedQty: num(c.verified_qty),
      })),
    qualityHold: row.quality_hold,
    reefer: row.reefer,
    temperatureC: row.temperature_c == null ? undefined : num(row.temperature_c),
    lastPingAt: row.last_ping_at ? iso(row.last_ping_at) : undefined,
    distanceKm: num(row.distance_km),
    driver: row.driver,
    source: row.source,
    notes: row.notes ?? undefined,
  };
}
function mapRequirement(row: Row): Requirement {
  return {
    id: row.id,
    demandOwner: row.demand_owner,
    customer: row.customer,
    locationId: row.location_id,
    productId: row.product_id,
    qtyRequested: num(row.qty_requested),
    earliestAt: iso(row.earliest_at),
    latestAt: iso(row.latest_at),
    priority: row.priority,
    protected: row.protected,
    servedQty: num(row.served_qty),
    lateServedQty: num(row.late_served_qty),
    historicalMissQty: num(row.historical_miss_qty),
    backlogQty: num(row.backlog_qty),
    status: row.status,
    allowedSubstituteProductIds: row.allowed_substitute_product_ids,
    source: row.source,
    unitValue: num(row.unit_value),
    notes: row.notes ?? undefined,
  };
}
function mapResource(row: Row): Resource {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    locationId: row.location_id ?? undefined,
    capacityKg: row.capacity_kg == null ? undefined : num(row.capacity_kg),
    reefer: row.reefer ?? undefined,
    costPerKm: row.cost_per_km == null ? undefined : num(row.cost_per_km),
    supplies: row.supplies,
    availableFrom: iso(row.available_from),
    availableTo: iso(row.available_to),
  };
}
function mapClaim(row: Row): ResourceClaim {
  return {
    id: row.id,
    resourceId: row.resource_id,
    start: iso(row.start_at),
    end: iso(row.end_at),
    planId: row.plan_id,
    actionId: row.action_id,
    status: row.status,
  };
}
function mapEvidence(row: Row): Evidence {
  return {
    id: row.id,
    kind: row.kind,
    subjectId: row.subject_id,
    subjectType: row.subject_type,
    recordedAt: iso(row.recorded_at),
    effectiveAt: iso(row.effective_at),
    payload: row.payload,
    source: row.source,
    confidence: num(row.confidence),
    supersedes: row.supersedes ?? undefined,
  };
}
function mapIncident(row: Row): Incident {
  return {
    id: row.id,
    kind: row.kind,
    severity: row.severity,
    cause: row.cause,
    status: row.status,
    detectedAt: iso(row.detected_at),
    shipmentId: row.shipment_id ?? undefined,
    locationId: row.location_id ?? undefined,
    productId: row.product_id ?? undefined,
    affectedRequirementIds: row.affected_requirement_ids,
    evidenceIds: row.evidence_ids,
    summary: row.summary,
    closure: row.closure,
  };
}
