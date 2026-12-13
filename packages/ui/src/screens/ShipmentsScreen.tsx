/**
 * Premium Shipments Screen — Cold-Chain Tracking & Fleet Management
 *
 * Real-time shipment tracking with temperature monitoring
 */

import { useMemo, useState } from 'react';
import { ScrollView, View, useWindowDimensions, Pressable } from 'react-native';
import type { NetworkSnapshot, Shipment } from '@sc/contracts';
import { H1, H4, Body, Small, Caption, Label } from '../design-system/typography';
import { Card, MetricCard } from '../design-system/Card';
import { Badge, StatusBadge } from '../design-system/Badge';
import { colors, spacing, radius } from '../design-system/tokens';
import { clockTime, kg, relative } from '../format';

export function ShipmentsScreen({ snapshot }: { snapshot: NetworkSnapshot }) {
  const { width } = useWindowDimensions();
  const wide = width > 900;
  const [filter, setFilter] = useState<'active' | 'all' | 'exception'>('active');

  const shipments = useMemo(
    () =>
      snapshot.shipments.filter((s) => {
        if (filter === 'active') return ['planned', 'loading', 'in_transit', 'delayed'].includes(s.status);
        if (filter === 'exception') return s.qualityHold || s.status === 'delayed' || temperatureBreach(s, snapshot);
        return true;
      }),
    [snapshot, filter],
  );

  const activeCount = snapshot.shipments.filter((s) => ['in_transit', 'loading'].includes(s.status)).length;
  const breachCount = snapshot.shipments.filter((s) => temperatureBreach(s, snapshot)).length;
  const delayedCount = snapshot.shipments.filter((s) => s.status === 'delayed').length;
  const onHoldCount = snapshot.shipments.filter((s) => s.qualityHold).length;

  return (
    <ScrollView
      contentContainerStyle={{
        gap: spacing['2xl'],
        padding: wide ? 22 : 14,
        paddingBottom: spacing['5xl'],
        width: '100%',
        alignSelf: 'center',
        backgroundColor: colors.bg,
      }}
    >
      {/* Header */}
      <View style={{ gap: spacing.sm }}>
        <H1 style={{ fontSize: wide ? 25 : 22 }}>Fleet status</H1>
        <Body style={{ color: colors.textMuted }}>{snapshot.mode==='live'?'Live Operations':'Simulation'} · {clockTime(snapshot.now)}</Body>
      </View>

      {/* Metrics */}
      <View style={{ flexDirection: 'row', gap: spacing.lg, flexWrap: wide ? 'nowrap' : 'wrap' }}>
        <MetricCard style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}>
          <Label style={{ color: colors.textMuted }}>Active</Label>
          <H1 style={{ fontSize: 32, color: colors.info }}>{activeCount}</H1>
          <Small style={{ color: colors.textMuted }}>In transit or loading</Small>
        </MetricCard>

        <MetricCard highlight={breachCount > 0} style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}>
          <Label style={{ color: colors.textMuted }}>Temperature</Label>
          <H1 style={{ fontSize: 32, color: breachCount > 0 ? colors.error : colors.success }}>{breachCount}</H1>
          <Small style={{ color: colors.textMuted }}>Excursions detected</Small>
        </MetricCard>

        <MetricCard highlight={delayedCount > 0} style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}>
          <Label style={{ color: colors.textMuted }}>Delayed</Label>
          <H1 style={{ fontSize: 32, color: delayedCount > 0 ? colors.warning : colors.text }}>{delayedCount}</H1>
          <Small style={{ color: colors.textMuted }}>Behind schedule</Small>
        </MetricCard>

        <MetricCard highlight={onHoldCount > 0} style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}>
          <Label style={{ color: colors.textMuted }}>On Hold</Label>
          <H1 style={{ fontSize: 32, color: onHoldCount > 0 ? colors.warning : colors.text }}>{onHoldCount}</H1>
          <Small style={{ color: colors.textMuted }}>Quality review</Small>
        </MetricCard>
      </View>

      {/* Filters */}
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        {(
          [
            {
              id: 'active',
              label: 'Active Shipments',
              count: snapshot.shipments.filter((s) =>
                ['planned', 'loading', 'in_transit', 'delayed'].includes(s.status),
              ).length,
            },
            {
              id: 'exception',
              label: 'Exceptions Only',
              count: snapshot.shipments.filter(
                (s) => s.qualityHold || s.status === 'delayed' || temperatureBreach(s, snapshot),
              ).length,
            },
            { id: 'all', label: 'All Shipments', count: snapshot.shipments.length },
          ] as const
        ).map(({ id, label, count }) => (
          <Pressable key={id} onPress={() => setFilter(id)}>
            <Card
              variant={filter === id ? 'elevated' : 'flat'}
              padding="md"
              style={{
                borderWidth: 0,
                borderColor: filter === id ? colors.orange500 : 'transparent',
                backgroundColor: filter === id ? colors.orange50 : colors.panel,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Body style={{ fontWeight: '600' }}>{label}</Body>
                <Badge variant={filter === id ? 'orange' : 'default'} size="sm">
                  {count}
                </Badge>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>

      {/* Shipments Grid */}
      {shipments.length === 0 ? (
        <Card variant="flat" padding="xl" style={{ alignItems: 'center' }}>
          <Body style={{ color: colors.textMuted }}>No shipments in this view</Body>
        </Card>
      ) : (
        <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', gap: spacing.lg }}>
          {shipments.map((shipment) => (
            <ShipmentCard key={shipment.id} shipment={shipment} snapshot={snapshot} wide={wide} />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function ShipmentCard({ shipment, snapshot, wide }: { shipment: Shipment; snapshot: NetworkSnapshot; wide: boolean }) {
  const products = snapshot.products.filter((p) => shipment.cargo.some((c) => c.productId === p.id));
  const product = products.length
    ? { tempMinC: Math.max(...products.map((p) => p.tempMinC)), tempMaxC: Math.min(...products.map((p) => p.tempMaxC)) }
    : undefined;
  const breach = temperatureBreach(shipment, snapshot);
  const departed = new Date(shipment.departAt).getTime();
  const eta = new Date(shipment.etaAt).getTime();
  const progress = eta === departed ? 0 : (new Date(snapshot.now).getTime() - departed) / (eta - departed);
  const qty = shipment.cargo.reduce((sum, c) => sum + c.qty, 0);
  const verified = shipment.cargo.reduce((sum, c) => sum + c.verifiedQty, 0);

  const tempStatus =
    shipment.temperatureC == null
      ? 'unknown'
      : breach
        ? 'critical'
        : shipment.temperatureC > (product?.tempMaxC ?? 8) - 1
          ? 'warning'
          : 'normal';

  return (
    <Card
      variant="elevated"
      padding="lg"
      style={{
        width: wide && snapshot.shipments.length > 1 ? '48%' : '100%',
        gap: spacing.md,
        borderLeftWidth: 1,
        borderLeftColor: breach
          ? colors.error
          : shipment.status === 'delayed'
            ? colors.warning
            : shipment.qualityHold
              ? colors.warning
              : colors.success,
      }}
    >
      {/* Status Row */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: spacing.md,
          flexWrap: 'wrap',
        }}
      >
        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          <StatusBadge status={shipment.status} size="sm" />
          {shipment.qualityHold && (
            <Badge variant="warning" size="sm">
              Quality Hold
            </Badge>
          )}
          {shipment.reefer && !shipment.qualityHold && !breach && shipment.temperatureC != null && (
            <Badge variant="success" size="sm">
              In Range
            </Badge>
          )}
          {breach && (
            <Badge variant="error" size="sm" dot>
              Excursion
            </Badge>
          )}
        </View>
        <Caption style={{ color: colors.textMuted }}>{shipment.vehicleId}</Caption>
      </View>

      {/* Route */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Caption style={{ color: colors.textMuted }}>From</Caption>
          <Body style={{ fontWeight: '600' }}>{shipment.originLocationId.replace(/^loc-/, '')}</Body>
          <View style={{ height: 20, justifyContent: 'center' }}>
            <View style={{ height: 2, backgroundColor: colors.orange300, borderRadius: 1 }} />
          </View>
          <Caption style={{ color: colors.textMuted }}>To</Caption>
          <H4 style={{ fontSize: 17 }}>{shipment.destinationLocationId.replace(/^loc-/, '')}</H4>
        </View>

        {/* Temperature Display */}
        {shipment.reefer && (
          <Card
            variant="flat"
            padding="md"
            style={{
              alignItems: 'center',
              backgroundColor:
                tempStatus === 'critical'
                  ? colors.errorBg
                  : tempStatus === 'warning'
                    ? colors.warningBg
                    : colors.successBg,
              borderWidth: 0,
              borderColor:
                tempStatus === 'critical' ? colors.error : tempStatus === 'warning' ? colors.warning : colors.success,
            }}
          >
            <H1
              style={{
                fontSize: 28,
                color:
                  tempStatus === 'critical' ? colors.error : tempStatus === 'warning' ? colors.warning : colors.success,
              }}
            >
              {shipment.temperatureC !== undefined ? `${shipment.temperatureC.toFixed(1)}°C` : '—'}
            </H1>
            <Caption style={{ color: colors.textMuted }}>
              Target: {product ? `${product.tempMinC}-${product.tempMaxC}°C` : 'N/A'}
            </Caption>
          </Card>
        )}
      </View>

      {/* Progress Bar */}
      <View style={{ gap: spacing.xs }}>
        <View style={{ height: 6, backgroundColor: colors.slate200, borderRadius: radius.full, overflow: 'hidden' }}>
          <View
            style={{
              width: `${Math.max(0, Math.min(1, progress)) * 100}%`,
              height: '100%',
              backgroundColor: breach ? colors.error : shipment.status === 'delayed' ? colors.warning : colors.success,
              borderRadius: radius.full,
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Caption>{clockTime(shipment.departAt)}</Caption>
          <Caption style={{ color: shipment.status === 'delayed' ? colors.warning : colors.textMuted }}>
            ETA {clockTime(shipment.etaAt)} · {relative(shipment.etaAt, snapshot.now)}
          </Caption>
        </View>
      </View>

      {!!snapshot.readings?.[shipment.id]?.length && (
        <View style={{ gap: 6 }}>
          <Caption>Recent readings · °C</Caption>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {snapshot.readings[shipment.id].slice(-6).map((r, i) => (
              <View key={i} style={{ gap: 4 }}>
                <Body
                  style={{
                    color: temperatureBreach({ ...shipment, temperatureC: r.tempC }, snapshot)
                      ? colors.error
                      : colors.text,
                  }}
                >
                  {r.tempC}°
                </Body>
                <Caption>{r.observedAt.slice(11, 16)} UTC</Caption>
              </View>
            ))}
          </View>
        </View>
      )}
      {/* GPS Position */}
      {shipment.position && (
        <View style={{ paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSoft }}>
          <Caption style={{ color: colors.textMuted }}>
            GPS: {shipment.position.lat.toFixed(4)}, {shipment.position.lon.toFixed(4)} ·{' '}
            {clockTime(shipment.position.observedAt)}
          </Caption>
        </View>
      )}

      {/* Cargo & Details */}
      <View style={{ gap: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.borderSoft }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm }}>
          <View style={{ gap: 2 }}>
            <Caption style={{ color: colors.textMuted }}>Cargo</Caption>
            <Body style={{ fontWeight: '600' }}>{kg(qty)}</Body>
          </View>
          <View style={{ gap: 2 }}>
            <Caption style={{ color: colors.textMuted }}>Verified</Caption>
            <Body style={{ fontWeight: '600', color: verified === qty ? colors.success : colors.warning }}>
              {kg(verified)}
            </Body>
          </View>
          <View style={{ gap: 2 }}>
            <Caption style={{ color: colors.textMuted }}>Distance</Caption>
            <Body style={{ fontWeight: '600' }}>{shipment.distanceKm} km</Body>
          </View>
          <View style={{ gap: 2 }}>
            <Caption style={{ color: colors.textMuted }}>Driver</Caption>
            <Body style={{ fontWeight: '600' }}>{shipment.driver}</Body>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap' }}>
          {shipment.cargo.map((c) => (
            <Badge key={c.batchId} variant="default" size="sm">
              {kg(c.qty)} {c.productId.replace(/^prod-/, '')}
            </Badge>
          ))}
        </View>
      </View>
    </Card>
  );
}

function temperatureBreach(shipment: Shipment, snapshot: NetworkSnapshot): boolean {
  if (shipment.temperatureC === undefined) return false;
  return shipment.cargo.some((cargo) => {
    const product = snapshot.products.find((p) => p.id === cargo.productId);
    return product ? shipment.temperatureC! > product.tempMaxC || shipment.temperatureC! < product.tempMinC : false;
  });
}
