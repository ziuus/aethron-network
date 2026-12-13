import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { H1, H3, Body, Small, Caption } from '../design-system/typography';
import { Button } from '../design-system/Button';
import { Card } from '../design-system/Card';
import { useState } from 'react';
import { colors } from '../design-system/tokens';
import { time, titleCase } from '../format';

interface Props {
  snapshot: NetworkSnapshot;
  busy: boolean;
  onReplan?: () => void;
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

  const atRiskCount = demand.filter((r) => (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0).length;
  const inTransitCount = s.shipments.filter((x) => x.status === 'in_transit').length;
  const onHoldCount = held.length;
  const [expanded, expand] = useState('');
  const metrics = [
    ['At risk', atRiskCount],
    ['In transit', inTransitCount],
    ['On hold', onHoldCount],
    ['Open alerts', open.length],
  ] as const;
  const primary = plans[0];
  return (
    <ScrollView
      contentContainerStyle={{
        padding: wide ? 32 : 16,
        gap: 22,
        maxWidth: 1200,
        width: '100%',
        alignSelf: 'center',
        paddingBottom: 64,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ gap: 4 }}>
          <H1 style={{ fontSize: wide ? 32 : 25, letterSpacing: -1 }}>Overview</H1>
          <Small color={colors.textMuted}>{s.mode==='live'?'Live Operations':'Simulation'} · {time(s.now)}</Small>
        </View>
        {onReplan && (
          <Button onPress={onReplan} disabled={busy} loading={busy} size="md">
            {busy ? 'Checking…' : 'Run recovery'}
          </Button>
        )}
      </View>
      <Card padding="md" style={{ flexDirection: 'row', flexWrap: 'wrap', borderColor: colors.borderSoft }}>
        {metrics.map(([name, value], i) => (
          <View
            key={name}
            style={{
              width: wide ? '25%' : '50%',
              gap: 5,
              paddingHorizontal: wide ? 16 : 8,
              paddingVertical: 9,
              borderLeftWidth: i % (wide ? 4 : 2) ? 1 : 0,
              borderColor: colors.borderSoft,
            }}
          >
            <Small color={colors.textMuted}>{name}</Small>
            <Body style={{ fontWeight: '600', fontSize: 28, lineHeight: 34, letterSpacing: -1 }}>{value}</Body>
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 18, alignItems: 'flex-start' }}>
        <View style={{ flex: wide ? 1.8 : undefined, width: wide ? undefined : '100%', minWidth: 0 }}>
          <Card padding="xl" style={{ borderColor: colors.borderSoft }}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14, alignItems: 'center' }}
            >
              <H3>Deliveries</H3>
              <Small color={colors.textMuted}>{demand.length} open</Small>
            </View>
            {!demand.length && <Body>No open deliveries</Body>}
            {demand.map((r) => {
              const product = s.products.find((p) => p.id === r.productId);
              const projection = s.outlook?.[r.id],
                gap = projection?.gapAtDeadline;
              const active = expanded === r.id;
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: active }}
                  onPress={() => expand(active ? '' : r.id)}
                  style={{ borderTopWidth: 1, borderColor: colors.borderSoft, paddingVertical: 15, gap: 9 }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Body style={{ fontWeight: '600' }}>{product?.name ?? r.productId}</Body>
                      <Small color={colors.textMuted}>{r.customer}</Small>
                    </View>
                    {wide && (
                      <View style={{ width: '25%', gap: 4 }}>
                        <Body>
                          {r.qtyRequested} {product?.unit}
                          {r.qtyRequested !== 1 && ['dose', 'vial'].includes(product?.unit ?? '') ? 's' : ''}
                        </Body>
                        <Small color={colors.textMuted}>Due {time(r.latestAt)}</Small>
                      </View>
                    )}
                    <View style={{ alignItems: 'flex-end', gap: 5 }}>
                      <Small color={gap == null ? colors.textMuted : gap ? colors.error : colors.success}>
                        {gap == null ? 'Unassessed' : gap ? gap + ' short' : 'On track'}
                      </Small>
                      <Small color={colors.textMuted}>{r.servedQty} verified</Small>
                    </View>
                    <Body color={colors.textMuted}>{active ? '−' : '+'}</Body>
                  </View>
                  {active && (
                    <View style={{ gap: 8, backgroundColor: colors.panelAlt, padding: 12, borderRadius: 8 }}>
                      <Small>
                        {r.id} · {r.qtyRequested} {product?.unit}
                        {r.qtyRequested !== 1 && ['dose', 'vial'].includes(product?.unit ?? '') ? 's' : ''} due{' '}
                        {time(r.latestAt)}
                      </Small>
                      <Small>
                        {projection?.onTimeQty ?? '—'} expected · {r.lateServedQty} late
                      </Small>
                      <View
                        style={{
                          height: 5,
                          backgroundColor: colors.border,
                          flexDirection: 'row',
                          borderRadius: 3,
                          overflow: 'hidden',
                        }}
                      >
                        <View
                          style={{
                            width: `${(100 * r.servedQty) / Math.max(1, r.qtyRequested)}%`,
                            backgroundColor: colors.success,
                          }}
                        />
                        <View
                          style={{
                            width: `${(100 * (projection?.onTimeQty ?? 0)) / Math.max(1, r.qtyRequested)}%`,
                            backgroundColor: colors.orange400,
                          }}
                        />
                      </View>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </Card>
        </View>
        <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', gap: 18, minWidth: 0 }}>
          <Card padding="xl" style={{ gap: 16, borderColor: colors.borderSoft }}>
            <H3>Cold chain</H3>
            {!s.shipments.some((x) => x.reefer) && <Small>No refrigerated shipments</Small>}
            {s.shipments
              .filter((x) => x.reefer)
              .map((x) => {
                const cargo = s.products.filter((p) => x.cargo.some((c) => c.productId === p.id)),
                  min = Math.max(...cargo.map((p) => p.tempMinC)),
                  max = Math.min(...cargo.map((p) => p.tempMaxC));
                const breach =
                  x.temperatureC != null && cargo.length > 0 && (x.temperatureC > max || x.temperatureC < min);
                return (
                  <View key={x.id} style={{ gap: 10 }}>
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <Body style={{ fontWeight: '600' }}>
                          {s.locations.find((l) => l.id === x.destinationLocationId)?.name ?? x.destinationLocationId}
                        </Body>
                        <Small color={x.qualityHold ? colors.error : colors.textMuted}>
                          {x.id} · {x.qualityHold ? 'Quality hold' : titleCase(x.status)}
                        </Small>
                      </View>
                      <Body
                        color={breach ? colors.error : colors.text}
                        style={{ fontSize: 23, lineHeight: 30, fontWeight: '600' }}
                      >
                        {x.temperatureC ?? '—'}°C
                      </Body>
                    </View>
                    <Caption color={colors.textMuted}>
                      {cargo.length ? 'Target ' + min + '–' + max + ' °C' : 'No band'}
                      {s.readings?.[x.id]?.length
                        ? '    ·    ' +
                          s.readings[x.id]
                            .slice(-4)
                            .map((e) => e.tempC + '°')
                            .join(' → ')
                        : ''}
                    </Caption>
                  </View>
                );
              })}
          </Card>
          <Card padding="xl" style={{ gap: 16, borderColor: colors.borderSoft }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <H3>Alerts</H3>
              {!!open.length && (
                <Pressable accessibilityRole="button" onPress={onOpenAlerts}>
                  <Small color={colors.orange600}>View all →</Small>
                </Pressable>
              )}
            </View>
            {!open.length && <Small color={colors.textMuted}>No open alerts</Small>}
            {open
              .sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'))
              .slice(0, 3)
              .map((i) => (
                <Pressable
                  key={i.id}
                  accessibilityRole="button"
                  onPress={onOpenAlerts}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <View
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: i.severity === 'critical' ? colors.error : colors.warning,
                    }}
                  />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Body>{titleCase(i.kind)}</Body>
                    <Small color={colors.textMuted}>
                      {i.shipmentId ?? i.locationId} · {i.severity}
                    </Small>
                  </View>
                </Pressable>
              ))}
            {primary && (
              <Button variant="outline" onPress={() => onOpenPlan(primary)}>
                Review recovery →
              </Button>
            )}
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}
