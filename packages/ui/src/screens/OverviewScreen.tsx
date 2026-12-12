import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { Button, Divider, Panel, Row, T } from '../components';
import { colors } from '../theme';
import { time, titleCase } from '../format';

interface Props {
  snapshot: NetworkSnapshot;
  busy: boolean;
  onReplan: () => void;
  onOpenPlan: (plan: RecoveryPlan) => void;
  onOpenAlerts: () => void;
}

export function OverviewScreen({ snapshot: s, busy, onReplan, onOpenPlan, onOpenAlerts }: Props) {
  const wide = useWindowDimensions().width > 860;
  const open = s.incidents.filter((i) => !['closed_unverified', 'resolved'].includes(i.status));
  const demand = s.requirements
    .filter((r) => !['cancelled', 'fulfilled'].includes(r.status))
    .sort((a, b) => a.latestAt.localeCompare(b.latestAt));
  const plans = s.plans
    .filter(
      (p) =>
        p.snapshotVersion === s.version &&
        ['authorized', 'dispatched', 'reserved', 'validated'].includes(p.status) &&
        !p.actions.some((a) => a.kind === 'acquire'),
    )
    .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
  const held = s.shipments.filter((x) => x.qualityHold);
  const stats = [
    ['At risk', demand.filter((r) => (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0).length],
    ['In transit', s.shipments.filter((x) => x.status === 'in_transit').length],
    ['On hold', held.length],
    ['Alerts', open.length],
  ] as const;
  return (
    <ScrollView
      contentContainerStyle={{
        gap: wide ? 32 : 22,
        padding: wide ? 36 : 18,
        paddingBottom: 64,
        width: '100%',
        maxWidth: 1210,
        alignSelf: 'center',
      }}
    >
      <Row style={{ justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <T variant="title" style={{ fontSize: wide ? 32 : 24, lineHeight: 40, letterSpacing: -1 }}>
          Overview
        </T>
        <Button label={busy ? 'Checking…' : 'Run recovery'} disabled={busy} onPress={onReplan} />
      </Row>
      <Row>
        {stats.map(([label, value], index) => (
          <View
            key={label}
            style={{
              flex: 1,
              gap: 6,
              borderLeftWidth: index ? 1 : 0,
              borderColor: colors.borderSoft,
              paddingLeft: index ? (wide ? 30 : 10) : 0,
            }}
          >
            <T variant="small">{label}</T>
            <T
              variant="title"
              style={{
                fontSize: wide ? 34 : 24,
                lineHeight: 40,
                color: index >= 2 && value ? colors.red : colors.text,
              }}
            >
              {value}
            </T>
          </View>
        ))}
      </Row>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 20, alignItems: 'stretch' }}>
        <Panel style={{ flex: wide ? 1.65 : undefined, padding: wide ? 26 : 16, gap: 16 }}>
          <T variant="heading">Upcoming deliveries</T>
          {demand.map((r) => {
            const product = s.products.find((p) => p.id === r.productId);
            return (
              <View key={r.id} style={{ gap: 15 }}>
                <Divider />
                <Row style={{ gap: 10 }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T style={{ fontWeight: '600' }}>{product?.name ?? r.productId}</T>
                    <T variant="small">{r.customer}</T>
                  </View>
                  <T variant="small" style={{ color: s.outlook?.[r.id]?.gapAtDeadline ? colors.amber : colors.muted }}>
                    {r.qtyRequested - r.servedQty - r.lateServedQty} {product?.unit}
                  </T>
                  <T style={{ fontWeight: '500', width: wide ? 85 : 55, textAlign: 'right' }}>{time(r.latestAt)}</T>
                </Row>
              </View>
            );
          })}
          {!demand.length && <T variant="small">All deliveries complete.</T>}
        </Panel>
        <View style={{ flex: wide ? 1 : undefined, gap: 18 }}>
          <Panel style={{ padding: 22, gap: 18 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="heading">Cold chain</T>
              <T variant="small">{time(s.now)}</T>
            </Row>
            {s.shipments
              .filter((x) => x.reefer)
              .slice(0, 3)
              .map((x) => (
                <Row key={x.id} style={{ justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T>{s.locations.find((l) => l.id === x.destinationLocationId)?.name ?? x.destinationLocationId}</T>
                    <T variant="small" style={{ color: x.qualityHold ? colors.red : colors.muted }}>
                      {x.id} · {x.qualityHold ? 'Quality hold' : titleCase(x.status)}
                    </T>
                  </View>
                  <T variant="title">{x.temperatureC == null ? '—' : x.temperatureC + '°C'}</T>
                </Row>
              ))}
          </Panel>
          <Panel style={{ padding: 22, gap: 16 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="heading">Alerts</T>
              {open.length > 0 && <Button label="View all" compact variant="quiet" onPress={onOpenAlerts} />}
            </Row>
            {open.slice(0, 3).map((i) => (
              <Pressable key={i.id} onPress={onOpenAlerts}>
                <Row style={{ gap: 10 }}>
                  <View
                    style={{
                      height: 7,
                      width: 7,
                      borderRadius: 4,
                      backgroundColor: i.severity === 'critical' ? colors.red : colors.limeDim,
                    }}
                  />
                  <T style={{ flex: 1 }}>{titleCase(i.kind)}</T>
                  <T variant="small">{i.shipmentId ?? i.locationId}</T>
                </Row>
              </Pressable>
            ))}
            {!open.length && <T variant="small">No open alerts.</T>}
            {plans.length > 0 && <Button label="Review recovery" onPress={() => onOpenPlan(plans[0])} />}
          </Panel>
        </View>
      </View>
    </ScrollView>
  );
}
