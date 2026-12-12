import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { NetworkSnapshot, Shipment } from '@sc/contracts';
import { Badge, Bar, Button, Panel, Pill, Row, T } from '../components';
import { colors, space } from '../theme';
import { clockTime, kg, relative, titleCase } from '../format';

export function ShipmentsScreen({ snapshot }: { snapshot: NetworkSnapshot }) {
  const { width } = useWindowDimensions();
  const wide = width > 900;
  const [network, setNetwork] = useState(false);
  const [filter, setFilter] = useState<'active' | 'all' | 'exception'>('active');
  const shipments = useMemo(
    () =>
      snapshot.shipments.filter((s) => {
        if (filter === 'active') return ['planned', 'loading', 'in_transit', 'delayed'].includes(s.status);
        if (filter === 'exception') return s.status === 'delayed' || temperatureBreach(s, snapshot);
        return true;
      }),
    [snapshot, filter],
  );

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={{ gap: 4 }}>
        <T variant="title">Shipments</T>
      </View>
      <Row style={{ gap: 6, flexWrap: 'wrap' }}>
        {(['active', 'exception', 'all'] as const).map((f) => (
          <Pill key={f} label={titleCase(f)} active={filter === f} onPress={() => setFilter(f)} />
        ))}
      </Row>

      <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', gap: space.sm }}>
        {shipments.map((shipment) => (
          <ShipmentCard key={shipment.id} shipment={shipment} snapshot={snapshot} width={wide ? '49%' : '100%'} />
        ))}
      </View>
      <Button
        label={network ? 'Hide network' : 'Facility network'}
        variant="quiet"
        onPress={() => setNetwork(!network)}
      />
      {network && (
        <Panel style={{ gap: 16 }}>
          {snapshot.locations.map((l) => (
            <View key={l.id} style={{ gap: 4 }}>
              <T style={{ fontWeight: '600' }}>{l.name}</T>
              {snapshot.shipments
                .filter((s) => s.originLocationId === l.id || s.destinationLocationId === l.id)
                .map((s) => (
                  <T key={s.id} variant="small">
                    {s.originLocationId} → {s.destinationLocationId} · {s.vehicleId}
                  </T>
                ))}
              <T variant="small">
                {l.docks} docks ·{' '}
                {
                  snapshot.resources.filter(
                    (r) =>
                      r.locationId === l.id &&
                      r.kind === 'vehicle' &&
                      r.availableFrom <= snapshot.now &&
                      r.availableTo > snapshot.now &&
                      !snapshot.claims.some(
                        (c) =>
                          c.resourceId === r.id &&
                          c.status !== 'released' &&
                          c.start <= snapshot.now &&
                          c.end > snapshot.now,
                      ) &&
                      !snapshot.shipments.some((s) => s.vehicleId === r.id && s.status === 'in_transit'),
                  ).length
                }{' '}
                idle vehicles
              </T>
            </View>
          ))}
        </Panel>
      )}
      {shipments.length === 0 ? (
        <Panel tone="quiet">
          <T variant="small">No shipments in this view.</T>
        </Panel>
      ) : null}
    </ScrollView>
  );
}

function ShipmentCard({ shipment, snapshot, width }: { shipment: Shipment; snapshot: NetworkSnapshot; width: string }) {
  const product = snapshot.products.find((p) => shipment.cargo.some((c) => c.productId === p.id));
  const breach = temperatureBreach(shipment, snapshot);
  const departed = new Date(shipment.departAt).getTime();
  const eta = new Date(shipment.etaAt).getTime();
  const progress = eta === departed ? 0 : (new Date(snapshot.now).getTime() - departed) / (eta - departed);
  const qty = shipment.cargo.reduce((sum, c) => sum + c.qty, 0);
  const verified = shipment.cargo.reduce((sum, c) => sum + c.verifiedQty, 0);

  return (
    <Panel style={{ width, gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: space.sm }}>
          {shipment.qualityHold ? <Badge label="Quality hold" tone="red" /> : <Badge label={shipment.status} />}
          {shipment.reefer && !breach && !shipment.qualityHold && shipment.temperatureC != null ? (
            <Badge label="In range" tone="teal" subtle />
          ) : null}
          {breach ? <Badge label="excursion" tone="red" /> : null}
        </Row>
        <T variant="small">{shipment.vehicleId}</T>
      </Row>

      <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="small">{shipment.originLocationId.replace(/^loc-/, '')}</T>
          <T variant="heading">→ {shipment.destinationLocationId.replace(/^loc-/, '')}</T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <T variant="monoStrong" style={{ color: breach ? colors.red : colors.text }}>
            {shipment.temperatureC !== undefined ? `${shipment.temperatureC.toFixed(1)}°C` : '—'}
          </T>
          <T variant="small">band {product ? `${product.tempMinC}…${product.tempMaxC}°C` : 'unknown'}</T>
        </View>
      </Row>

      {!!snapshot.readings?.[shipment.id]?.length && (
        <T variant="small">{snapshot.readings[shipment.id].map((p) => p.tempC + '°C').join('  →  ')}</T>
      )}
      {shipment.position && (
        <T variant="small">
          GPS · {shipment.position.lat.toFixed(3)}, {shipment.position.lon.toFixed(3)} ·{' '}
          {clockTime(shipment.position.observedAt)}
        </T>
      )}
      <Bar
        value={Math.max(0, Math.min(1, progress))}
        tone={breach ? 'red' : shipment.status === 'delayed' ? 'amber' : 'lime'}
        height={5}
      />
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="small">
          {clockTime(shipment.departAt)} → {clockTime(shipment.etaAt)}
        </T>
        <T variant="small" style={{ color: shipment.status === 'delayed' ? colors.amber : colors.muted }}>
          {relative(shipment.etaAt, snapshot.now)}
        </T>
      </Row>

      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
        <T variant="small">
          {kg(qty)} cargo · {kg(verified)} verified
        </T>
        <T variant="small">
          {shipment.distanceKm} km · {shipment.driver}
        </T>
      </Row>
      <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
        {shipment.cargo.map((c) => (
          <Badge key={c.batchId} label={`${kg(c.qty)} ${c.productId.replace(/^prod-/, '')}`} tone="muted" subtle />
        ))}
      </Row>
    </Panel>
  );
}

function temperatureBreach(shipment: Shipment, snapshot: NetworkSnapshot): boolean {
  if (shipment.temperatureC === undefined) return false;
  return shipment.cargo.some((cargo) => {
    const product = snapshot.products.find((p) => p.id === cargo.productId);
    return product ? shipment.temperatureC! > product.tempMaxC || shipment.temperatureC! < product.tempMinC : false;
  });
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 44 },
});
