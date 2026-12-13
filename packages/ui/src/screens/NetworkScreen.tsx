import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import type { NetworkSnapshot } from '@sc/contracts';
import { Button, Panel, Row, T } from '../components';
import { colors } from '../theme';
import { stock, trail, utc } from '../visual';

export function NetworkScreen({ s, open }: { s: NetworkSnapshot; open: (id: string) => void }) {
  const [site, select] = useState(s.locations[0]?.id);
  const [shipment, track] = useState(s.shipments[0]?.id);
  const [sample, seek] = useState<number>();
  const [full, setFull] = useState(false);
  const sh = s.shipments.find((x) => x.id === shipment);
  const points = trail(s, shipment);
  const cursor = Math.min(sample ?? points.length - 1, points.length - 1);
  const current = points[cursor];
  const gps = current ? { lat: current.xy[1], lon: current.xy[0] } : sh?.position;
  const all = [...s.locations, ...(gps ? [gps] : [])];
  const lat = all.map((x) => x.lat),
    lon = all.map((x) => x.lon);
  const x = (v: number) => 10 + (80 * (v - Math.min(...lon))) / (Math.max(...lon) - Math.min(...lon) || 1);
  const y = (v: number) => 8 + (76 * (Math.max(...lat) - v)) / (Math.max(...lat) - Math.min(...lat) || 1);
  const plan = s.plans.find(
    (p) =>
      p.snapshotVersion === s.version &&
      p.recommended &&
      p.actions.some((a) => a.kind === 'reallocate' && a.fromLocationId === site),
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 50 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <View>
          <T variant="title">Network</T>
          <T variant="small">{s.mode==='live'?'Live Operations':'Simulation'} · {utc(s.now)} UTC</T>
        </View>
        <Button label="Fullscreen map" variant="quiet" compact onPress={() => setFull(true)} />
      </Row>
      <Row style={{ flexWrap: 'wrap', gap: 8 }}>
        {s.shipments.map((t) => (
          <Button
            key={t.id}
            label={t.vehicleId}
            variant={shipment === t.id ? 'primary' : 'quiet'}
            onPress={() => {
              track(t.id);
              seek(undefined);
            }}
            compact
          />
        ))}
      </Row>
      <Panel>
        <View style={{ height: 268 }}>
          {s.locations.map((l) => (
            <Pressable
              key={l.id}
              accessibilityRole="button"
              onPress={() => select(l.id)}
              style={{
                position: 'absolute',
                left: `${x(l.lon)}%`,
                top: `${y(l.lat)}%`,
                marginLeft: -33,
                padding: 7,
                borderRadius: 7,
                backgroundColor: l.id === site ? colors.accentSoft : colors.panelAlt,
              }}
            >
              <T variant="small">{l.id}</T>
            </Pressable>
          ))}
          {gps && (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: `${x(gps.lon)}%`,
                top: `${y(gps.lat)}%`,
                marginTop: -12,
                width: 12,
                height: 12,
                borderRadius: 6,
                backgroundColor: sh?.qualityHold ? colors.red : colors.lime,
              }}
            />
          )}
        </View>
      </Panel>
      <T>
        {sh?.id} · {sh?.qualityHold ? 'On hold' : sh?.status} ·{' '}
        {current ? utc(current.at) + ' UTC · ' + current.temp + ' °C' : 'Latest'}
      </T>
      <T variant="small">{gps ? gps.lat.toFixed(4) + ', ' + gps.lon.toFixed(4) : 'No recorded GPS'}</T>
      {points.length > 1 && (
        <Row style={{ gap: 10 }}>
          <Button label="Earlier" compact disabled={cursor <= 0} onPress={() => seek(cursor - 1)} />
          <Button label="Later" compact disabled={cursor >= points.length - 1} onPress={() => seek(cursor + 1)} />
          <Button label="Latest" variant="quiet" compact onPress={() => seek(undefined)} />
        </Row>
      )}
      <Panel style={{ gap: 10 }}>
        <T variant="heading">{s.locations.find((l) => l.id === site)?.name}</T>
        {stock(s)
          .filter((h) => h.locationId === site)
          .map((h) => (
            <T key={h.batchId}>
              {h.product} · {h.free} free · {h.donor} transferable
            </T>
          ))}
        {plan && <Button label="Review recovery" onPress={() => open(plan.id)} />}
      </Panel>
      <Modal visible={full} animationType="slide" onRequestClose={() => setFull(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: 48, paddingHorizontal: 18, paddingBottom: 22, gap: 14 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T variant="heading">{sh?.vehicleId ?? 'Fleet'} · Fullscreen Map</T>
              <T variant="small" numberOfLines={1}>{sh?.originLocationId} → {sh?.destinationLocationId} · {current ? `${current.temp} °C` : 'Live'}</T>
            </View>
            <Button label="Close" compact onPress={() => setFull(false)} />
          </Row>
          <Panel style={{ flex: 1, justifyContent: 'center' }}>
            <View style={{ flex: 1, minHeight: 360 }}>
              {s.locations.map((l) => (
                <Pressable
                  key={l.id}
                  accessibilityRole="button"
                  onPress={() => select(l.id)}
                  style={{
                    position: 'absolute',
                    left: `${x(l.lon)}%`,
                    top: `${y(l.lat)}%`,
                    marginLeft: -33,
                    padding: 8,
                    borderRadius: 10,
                    backgroundColor: l.id === site ? colors.accentSoft : colors.panelAlt,
                  }}
                >
                  <T variant="small">{l.id}</T>
                </Pressable>
              ))}
              {points.slice(-8).map((pt, idx) => (
                <View
                  key={idx}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: `${x(pt.xy[0])}%`,
                    top: `${y(pt.xy[1])}%`,
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: '#EA580C',
                    opacity: 0.35 + idx * 0.08,
                  }}
                />
              ))}
              {gps && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: `${x(gps.lon)}%`,
                    top: `${y(gps.lat)}%`,
                    marginTop: -8,
                    marginLeft: -8,
                    width: 16,
                    height: 16,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: '#FFFFFF',
                    backgroundColor: sh?.qualityHold ? colors.red : colors.lime,
                  }}
                />
              )}
            </View>
          </Panel>
          {points.length > 1 && (
            <Row style={{ gap: 10 }}>
              <Button label="Earlier" compact disabled={cursor <= 0} onPress={() => seek(cursor - 1)} />
              <Button label="Later" compact disabled={cursor >= points.length - 1} onPress={() => seek(cursor + 1)} />
              <Button label="Latest" variant="quiet" compact onPress={() => seek(undefined)} />
            </Row>
          )}
        </View>
      </Modal>
    </ScrollView>
  );
}
