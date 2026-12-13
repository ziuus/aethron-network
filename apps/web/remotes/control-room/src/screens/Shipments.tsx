import { useMemo, useState } from 'react';
import type { NetworkSnapshot, Product, Shipment } from '@sc/contracts';
import { clockTime, relative, titleCase, utc } from '@sc/ui';
import { ArrowRight, Gauge, MapPin, Snowflake, Thermometer, Truck, UserRound } from 'lucide-react';
import { Card, Chip, Empty, Meter, PageHead, Segmented, Spark, Stat, productTone } from './parts';
import type { ScreenContext } from '@sc/ui';

const activeStatus = new Set(['in_transit', 'delayed', 'planned']);

function breach(shipment: Shipment, products: Product[]): boolean {
  if (shipment.temperatureC == null) return false;
  const product = products.find((p) => shipment.cargo.some((line) => line.productId === p.id));
  if (!product) return false;
  return shipment.temperatureC > product.tempMaxC || shipment.temperatureC < product.tempMinC;
}

function exception(shipment: Shipment, products: Product[]): boolean {
  return Boolean(shipment.qualityHold) || shipment.status === 'delayed' || breach(shipment, products);
}

type Filter = 'active' | 'exception' | 'all';

export function ShipmentsScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [filter, setFilter] = useState<Filter>('active');
  const [selectedId, setSelectedId] = useState<string | undefined>();

  const rows = useMemo(() => {
    const list = s.shipments.filter((shipment) =>
      filter === 'active'
        ? activeStatus.has(shipment.status)
        : filter === 'exception'
          ? exception(shipment, s.products)
          : true,
    );
    return list.sort(
      (a, b) =>
        Number(exception(b, s.products)) - Number(exception(a, s.products)) ||
        Date.parse(a.etaAt) - Date.parse(b.etaAt),
    );
  }, [s.shipments, s.products, filter]);

  const selected = rows.find((shipment) => shipment.id === selectedId) ?? rows[0];
  const active = s.shipments.filter((shipment) => activeStatus.has(shipment.status));
  const exceptions = s.shipments.filter((shipment) => exception(shipment, s.products));
  const holds = s.shipments.filter((shipment) => shipment.qualityHold);
  const inTransit = s.shipments.filter((shipment) => shipment.status === 'in_transit');

  return (
    <div className="screen">
      <PageHead
        title="Fleet status"
        aside={
          <Segmented
            label="Shipment filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: 'Active', count: active.length },
              { value: 'exception', label: 'Exceptions', count: exceptions.length },
              { value: 'all', label: 'All', count: s.shipments.length },
            ]}
          />
        }
      />

      <div className="stat-row">
        <Stat
          label="Active shipments"
          value={active.length}
          hint="Planned, loading or moving"
          icon={<Truck size={14} />}
        />
        <Stat label="In transit" value={inTransit.length} hint="Live vehicle positions" tone="brand" />
        <Stat
          label="Temperature breaches"
          value={s.shipments.filter((shipment) => breach(shipment, s.products)).length}
          hint="Outside product limits"
          tone={s.shipments.some((shipment) => breach(shipment, s.products)) ? 'bad' : 'good'}
        />
        <Stat
          label="Quality holds"
          value={holds.length}
          hint="Cargo excluded from verified service"
          tone={holds.length ? 'warn' : 'good'}
        />
      </div>

      <div className="ship-layout">
        <div className="ship-list">
          {rows.length === 0 ? <Empty>No shipment matches this view.</Empty> : null}
          {rows.map((shipment) => (
            <ShipmentCard
              key={shipment.id}
              shipment={shipment}
              snapshot={s}
              selected={selected?.id === shipment.id}
              onSelect={() => setSelectedId(shipment.id)}
            />
          ))}
        </div>
        {selected ? <ShipmentDetail shipment={selected} snapshot={s} ctx={ctx} /> : <div />}
      </div>
    </div>
  );
}

function ShipmentCard({
  shipment,
  snapshot,
  selected,
  onSelect,
}: {
  shipment: Shipment;
  snapshot: NetworkSnapshot;
  selected: boolean;
  onSelect: () => void;
}) {
  const from = snapshot.locations.find((l) => l.id === shipment.originLocationId);
  const to = snapshot.locations.find((l) => l.id === shipment.destinationLocationId);
  const hot = breach(shipment, snapshot.products);
  const total = Date.parse(shipment.etaAt) - Date.parse(shipment.departAt);
  const elapsed = Date.parse(snapshot.now) - Date.parse(shipment.departAt);
  const progress = total > 0 ? Math.max(0, Math.min(1, elapsed / total)) : 1;
  const complete = shipment.cargo.filter((line) => line.verifiedQty >= line.qty).length;
  return (
    <button
      type="button"
      className={`ship ${selected ? 'on' : ''} ${hot || shipment.qualityHold ? 'alert' : ''}`}
      onClick={onSelect}
    >
      <div className="ship-head">
        <div className="ship-badges">
          <Chip
            tone={shipment.status === 'delayed' ? 'warn' : shipment.status === 'in_transit' ? 'info' : 'neutral'}
            dot
          >
            {titleCase(shipment.status)}
          </Chip>
          {shipment.qualityHold ? <Chip tone="bad">Quality hold</Chip> : null}
          {hot ? (
            <Chip tone="bad">
              <Thermometer size={11} /> Excursion
            </Chip>
          ) : null}
          {shipment.reefer && !hot ? (
            <Chip tone="good">
              <Snowflake size={11} /> Reefer nominal
            </Chip>
          ) : null}
        </div>
        <span className="ship-vehicle">{shipment.vehicleId}</span>
      </div>
      <div className="route">
        <div>
          <span>From</span>
          <strong>{from?.name ?? shipment.originLocationId}</strong>
        </div>
        <i className={`route-line ${hot ? 'hot' : ''}`} style={{ ['--progress' as string]: `${progress * 100}%` }} />
        <div className="right">
          <span>To</span>
          <strong>{to?.name ?? shipment.destinationLocationId}</strong>
        </div>
      </div>
      <div className="ship-progress">
        <span style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="ship-times">
        <span>{clockTime(shipment.departAt)}</span>
        <span>
          {relative(shipment.etaAt, snapshot.now)} · {Math.round(shipment.distanceKm)} km
        </span>
      </div>
      <div className="ship-foot">
        {shipment.cargo.map((line) => {
          const product = snapshot.products.find((p) => p.id === line.productId);
          return (
            <span key={line.batchId} className="cargo">
              <i className={`dot ${productTone(line.productId)}`} />
              {Math.round(line.qty)} <small>{product?.name ?? line.productId}</small>
            </span>
          );
        })}
        <span className="ship-verified">
          {complete} of {shipment.cargo.length} lines verified
        </span>
      </div>
    </button>
  );
}

function ShipmentDetail({
  shipment,
  snapshot,
  ctx,
}: {
  shipment: Shipment;
  snapshot: NetworkSnapshot;
  ctx: ScreenContext;
}) {
  const readings = snapshot.readings?.[shipment.id] ?? [];
  const product = snapshot.products.find((p) => shipment.cargo.some((line) => line.productId === p.id));
  const from = snapshot.locations.find((l) => l.id === shipment.originLocationId);
  const to = snapshot.locations.find((l) => l.id === shipment.destinationLocationId);
  const hot = breach(shipment, snapshot.products);
  const low = product?.tempMinC ?? snapshot.policy.coldLowerC;
  const high = product?.tempMaxC ?? snapshot.policy.coldUpperC;
  const complete = shipment.cargo.filter((line) => line.verifiedQty >= line.qty).length;

  return (
    <div className="ship-rail">
      <Card className={hot ? 'temp-card hot' : 'temp-card'}>
        <div className="temp-top">
          <div>
            <span className="mini-label">Current cargo temperature</span>
            <div className={`temp-value ${hot ? 'bad' : ''}`}>
              {shipment.temperatureC != null ? shipment.temperatureC.toFixed(1) : '—'}
              <small>°C</small>
            </div>
          </div>
          <Chip tone={hot ? 'bad' : 'good'} dot>
            {hot ? 'Outside range' : 'In range'}
          </Chip>
        </div>
        <div className="temp-range">
          <span>
            Safe band {low}–{high}°C
          </span>
          <div className="temp-track">
            <span
              className="safe"
              style={{ left: `${((low + 5) / 40) * 100}%`, width: `${((high - low) / 40) * 100}%` }}
            />
            {shipment.temperatureC != null ? (
              <i style={{ left: `${Math.max(2, Math.min(98, ((shipment.temperatureC + 5) / 40) * 100))}%` }} />
            ) : null}
          </div>
          <div className="temp-scale">
            <span>-5°</span>
            <span>10°</span>
            <span>20°</span>
            <span>35°</span>
          </div>
        </div>
      </Card>

      <Card title="Telemetry trace" meta={`${readings.length} recorded readings · ${shipment.source} provenance`}>
        {readings.length ? (
          <>
            <Spark points={readings.map((reading) => reading.tempC)} height={84} tone={hot ? 'bad' : 'brand'} />
            <div className="reading-strip">
              {readings.slice(-6).map((reading) => (
                <span key={reading.observedAt}>
                  <b className={reading.tempC > high || reading.tempC < low ? 'bad' : ''}>
                    {reading.tempC.toFixed(0)}°
                  </b>
                  {utc(reading.observedAt)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <Empty>No device readings recorded for this shipment.</Empty>
        )}
        {shipment.position ? (
          <div className="gps">
            <MapPin size={13} /> GPS {shipment.position.lat.toFixed(4)}, {shipment.position.lon.toFixed(4)}
            <span>{clockTime(shipment.position.observedAt)}</span>
          </div>
        ) : null}
      </Card>

      <Card title="Manifest" meta={`${shipment.id} · ${titleCase(shipment.source)} sourcing`}>
        <div className="manifest">
          <div>
            <span>Route</span>
            <b>
              {from?.name} → {to?.name}
            </b>
          </div>
          <div>
            <span>Driver</span>
            <b>
              <UserRound size={13} /> {shipment.driver}
            </b>
          </div>
          <div>
            <span>Distance</span>
            <b>
              <Gauge size={13} /> {Math.round(shipment.distanceKm)} km
            </b>
          </div>
          <div>
            <span>Cargo</span>
            <b>
              {complete} / {shipment.cargo.length} lines verified
            </b>
          </div>
          <div>
            <span>ETA</span>
            <b>{clockTime(shipment.etaAt)}</b>
          </div>
          <div>
            <span>Vehicle</span>
            <b>
              {shipment.vehicleId}
              {shipment.reefer ? ' · reefer' : ''}
            </b>
          </div>
        </div>
        {shipment.cargo.map((line) => {
          const item = snapshot.products.find((p) => p.id === line.productId);
          const share = line.qty ? line.verifiedQty / line.qty : 0;
          return (
            <div key={line.batchId} className="cargo-row">
              <div>
                <i className={`dot ${productTone(line.productId)}`} />
                {item?.name ?? line.productId}
                <small>{line.batchId}</small>
              </div>
              <Meter value={share} height={5} label={`${Math.round(share * 100)} percent verified`} />
              <span>
                {Math.round(line.verifiedQty)} / {Math.round(line.qty)} {item?.unit}
              </span>
            </div>
          );
        })}
      </Card>

      <button type="button" className="wide-button" onClick={() => ctx.openTab('plans')}>
        Investigate in recovery <ArrowRight size={15} />
      </button>
    </div>
  );
}
