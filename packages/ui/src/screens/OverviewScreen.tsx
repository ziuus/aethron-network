/**
 * Premium Overview Screen — Real-time Supply Chain Intelligence
 * 
 * Key metrics, delivery timeline, cold-chain monitoring, alerts
 */

import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import type { NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { H1, H3, H4, Body, Small, Caption, Label, MetricValue } from '../design-system/typography';
import { Button } from '../design-system/Button';
import { Card, MetricCard } from '../design-system/Card';
import { Badge } from '../design-system/Badge';
import { colors, spacing } from '../design-system/tokens';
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
  
  const atRiskCount = demand.filter((r) => (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0).length;
  const inTransitCount = s.shipments.filter((x) => x.status === 'in_transit').length;
  const onHoldCount = held.length;
  const alertsCount = open.length;
  
  const criticalAlerts = open.filter(i => i.severity === 'critical').length;
  
  return (
    <ScrollView
      contentContainerStyle={{
        gap: spacing['2xl'],
        padding: wide ? spacing['3xl'] : spacing.xl,
        paddingBottom: spacing['5xl'],
        width: '100%',
        maxWidth: 1280,
        alignSelf: 'center',
        backgroundColor: colors.bg,
      }}
    >
      {/* Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' }}>
        <View style={{ gap: spacing.xs }}>
          <H1 style={{ fontSize: wide ? 36 : 28 }}>
            Overview
          </H1>
          <Body style={{ color: colors.textMuted }}>
            Simulation · {time(s.now)}
          </Body>
        </View>
        <Button 
          onPress={onReplan} 
          disabled={busy} 
          loading={busy}
          size={wide ? 'lg' : 'md'}
          variant={atRiskCount > 0 ? 'primary' : 'secondary'}
        >
          {busy ? 'Analyzing...' : 'Run recovery'}
        </Button>
      </View>

      {/* Key Metrics Grid */}
      <View 
        style={{ 
          flexDirection: 'row', 
          gap: spacing.lg,
          flexWrap: wide ? 'nowrap' : 'wrap',
        }}
      >
        <MetricCard 
          highlight={atRiskCount > 0}
          style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}
        >
          <View style={{ gap: spacing.sm }}>
            <Label style={{ color: colors.textMuted }}>At Risk</Label>
            <MetricValue style={{ color: atRiskCount > 0 ? colors.error : colors.text }}>
              {atRiskCount}
            </MetricValue>
            <Small style={{ color: colors.textMuted }}>
              {atRiskCount === 0 ? 'All deliveries covered' : 'Deliveries need attention'}
            </Small>
          </View>
        </MetricCard>

        <MetricCard style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}>
          <View style={{ gap: spacing.sm }}>
            <Label style={{ color: colors.textMuted }}>In Transit</Label>
            <MetricValue style={{ color: colors.info }}>
              {inTransitCount}
            </MetricValue>
            <Small style={{ color: colors.textMuted }}>
              Active shipments
            </Small>
          </View>
        </MetricCard>

        <MetricCard 
          highlight={onHoldCount > 0}
          style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}
        >
          <View style={{ gap: spacing.sm }}>
            <Label style={{ color: colors.textMuted }}>Quality Hold</Label>
            <MetricValue style={{ color: onHoldCount > 0 ? colors.warning : colors.text }}>
              {onHoldCount}
            </MetricValue>
            <Small style={{ color: colors.textMuted }}>
              {onHoldCount === 0 ? 'No holds' : 'Shipments under review'}
            </Small>
          </View>
        </MetricCard>

        <MetricCard 
          highlight={criticalAlerts > 0}
          style={{ flex: 1, minWidth: wide ? 'auto' : '45%' }}
        >
          <View style={{ gap: spacing.sm }}>
            <Label style={{ color: colors.textMuted }}>Alerts</Label>
            <MetricValue style={{ color: criticalAlerts > 0 ? colors.error : colors.text }}>
              {alertsCount}
            </MetricValue>
            <Small style={{ color: colors.textMuted }}>
              {criticalAlerts > 0 ? `${criticalAlerts} critical` : 'No critical alerts'}
            </Small>
          </View>
        </MetricCard>
      </View>

      {/* Main Content Grid */}
      <View 
        style={{ 
          flexDirection: wide ? 'row' : 'column', 
          gap: spacing.xl,
          alignItems: 'stretch',
        }}
      >
        {/* Upcoming Deliveries */}
        <Card 
          variant="elevated" 
          padding="xl" 
          style={{ flex: wide ? 1.6 : 1, gap: spacing.lg }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <H3>Upcoming Deliveries</H3>
            <Badge variant="default">{demand.length} Active</Badge>
          </View>
          
          {demand.length === 0 ? (
            <View style={{ paddingVertical: spacing['2xl'], alignItems: 'center' }}>
              <Body style={{ color: colors.textMuted }}>All deliveries complete</Body>
            </View>
          ) : (
            <View style={{ gap: spacing.md }}>
              {demand.slice(0, 5).map((r) => {
                const product = s.products.find((p) => p.id === r.productId);
                const hasGap = (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0;
                const remaining = r.qtyRequested - r.servedQty - r.lateServedQty;
                const expected=Math.max(0,remaining-(s.outlook?.[r.id]?.gapAtDeadline??remaining));
                
                return (
                  <Card 
                    key={r.id} 
                    variant="flat" 
                    padding="md"
                    style={{ 
                      borderLeftWidth: 3,
                      borderLeftColor: hasGap ? colors.error : colors.success,
                    }}
                  >
                    <View style={{ gap: spacing.sm }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md }}>
                        <View style={{ flex: 1, gap: 4 }}>
                          <H4 style={{ fontSize: 16 }}>{product?.name ?? r.productId}</H4>
                          <Small style={{ color: colors.textMuted }}>{r.customer}</Small>
                        </View>
                        <Badge variant={hasGap ? 'error' : 'success'} size="sm">
                          {hasGap ? 'At Risk' : 'On Track'}
                        </Badge>
                      </View>
                      
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Body style={{ fontWeight: '600', color: colors.orange600 }}>
                          {remaining} {product?.unit}
                        </Body>
                        <Caption style={{ color: colors.textMuted }}>
                          Due {time(r.latestAt)}
                        </Caption>
                      </View>
                    </View>
                    <View accessibilityLabel={r.servedQty+' verified, '+expected+' expected'} style={{height:4,backgroundColor:colors.slate100,flexDirection:'row',borderRadius:4,overflow:'hidden'}}>
                      <View style={{width:`${100*r.servedQty/r.qtyRequested}%`,backgroundColor:colors.success}}/>
                      <View style={{width:`${100*expected/r.qtyRequested}%`,backgroundColor:colors.orange400}}/>
                    </View>
                    <Caption>{r.servedQty} verified · {expected} expected</Caption>
                  </Card>
                );
              })}
            </View>
          )}
        </Card>

        {/* Right Column - Cold Chain & Alerts */}
        <View style={{ flex: wide ? 1 : undefined, gap: spacing.xl }}>
          {/* Cold Chain Monitoring */}
          <Card variant="elevated" padding="xl" style={{ gap: spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <H3>Cold Chain</H3>
              <Caption style={{ color: colors.textMuted }}>{time(s.now)}</Caption>
            </View>
            
            {s.shipments.filter((x) => x.reefer).length === 0 ? (
              <Body style={{ color: colors.textMuted, paddingVertical: spacing.lg }}>
                No refrigerated shipments
              </Body>
            ) : (
              <View style={{ gap: spacing.md }}>
                {s.shipments
                  .filter((x) => x.reefer)
                  .slice(0, 4)
                  .map((x) => {
                    const destination = s.locations.find((l) => l.id === x.destinationLocationId);
                    const cargo=s.products.filter(p=>x.cargo.some(c=>c.productId===p.id));
                    const min=Math.max(...cargo.map(p=>p.tempMinC)),max=Math.min(...cargo.map(p=>p.tempMaxC));
                    const tempStatus=x.temperatureC==null||!cargo.length?'unknown':x.qualityHold||x.temperatureC>max||x.temperatureC<min?'critical':x.temperatureC>=max-1?'warning':'normal';
                    return (
                      <View 
                        key={x.id} 
                        style={{ 
                          flexDirection: 'row', 
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          paddingVertical: spacing.sm,
                          borderBottomWidth: 1,
                          borderBottomColor: colors.borderSoft,
                          gap: spacing.md,
                        }}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <Body style={{ fontWeight: '500' }}>
                            {destination?.name ?? x.destinationLocationId}
                          </Body>
                          <Small style={{ color: x.qualityHold ? colors.error : colors.textMuted }}>
                            {x.id} · {x.qualityHold ? 'Quality hold' : titleCase(x.status)}
                          </Small>
                        </View>
                        
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <MetricValue style={{ 
                            fontSize: 24,
                            color: tempStatus === 'critical' ? colors.error :
                                   tempStatus === 'warning' ? colors.warning : 
                                   colors.success
                          }}>
                            {x.temperatureC == null ? '—' : `${x.temperatureC}°C`}
                          </MetricValue>
                          {x.temperatureC != null && (
                            <Caption style={{ color: colors.textMuted }}>{cargo.length?min+'–'+max+'°C':'Band unavailable'}</Caption>
                          )}
                        </View>
                      </View>
                    );
                  })}
              </View>
            )}
          </Card>

          {/* Active Alerts */}
          <Card variant="elevated" padding="xl" style={{ gap: spacing.lg }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <H3>Active Alerts</H3>
              {alertsCount > 0 && (
                <Button variant="ghost" size="sm" onPress={onOpenAlerts}>
                  View All
                </Button>
              )}
            </View>
            
            {open.length === 0 ? (
              <View style={{ paddingVertical: spacing.lg, alignItems: 'center' }}>
                <Badge variant="success" size="lg">No open alerts</Badge>
              </View>
            ) : (
              <View style={{ gap: spacing.sm }}>
                {open.slice(0, 4).map((i) => (
                  <Pressable key={i.id} onPress={onOpenAlerts}>
                    <Card 
                      variant="flat" 
                      padding="md"
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: spacing.md,
                        borderLeftWidth: 3,
                        borderLeftColor: i.severity === 'critical' ? colors.error : colors.warning,
                      }}
                    >
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: i.severity === 'critical' ? colors.error : colors.warning,
                        }}
                      />
                      <View style={{ flex: 1 }}>
                        <Body style={{ fontWeight: '500' }}>{titleCase(i.kind)}</Body>
                        <Caption style={{ color: colors.textMuted }}>
                          {i.shipmentId ?? i.locationId}
                        </Caption>
                      </View>
                      <Badge 
                        variant={i.severity === 'critical' ? 'error' : 'warning'}
                        size="sm"
                      >
                        {i.severity}
                      </Badge>
                    </Card>
                  </Pressable>
                ))}
              </View>
            )}
            
            {plans.length > 0 && (
              <Button 
                variant="primary" 
                fullWidth 
                onPress={() => onOpenPlan(plans[0])}
              >
                Review Recovery Plan
              </Button>
            )}
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}
