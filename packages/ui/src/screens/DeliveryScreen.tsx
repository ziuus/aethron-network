import { useState, useEffect, useCallback } from 'react';
import { Modal, Platform, ScrollView, View, Pressable } from 'react-native';
import { DELIVERY_ISSUES, type DeliveryIssue } from '@sc/contracts';
import type { UiClient } from '../client';
import { T, Panel, Row } from '../components';
import { colors } from '../theme';
import { clockTime, titleCase } from '../format';

function Action({
  label,
  run,
  primary = false,
  disabled = false,
}: {
  label: string;
  run: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={run}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 16,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: primary ? '#ff8041' : colors.panelAlt,
        opacity: pressed || disabled ? 0.6 : 1,
      })}
    >
      <T style={{ fontWeight: '700', color: primary ? '#27170e' : colors.text }}>{label}</T>
    </Pressable>
  );
}
export function DeliveryScreen({ client, name, logout,modeLabel }: { modeLabel:string;client: UiClient; name: string; logout: () => void }) {
  const [state, set] = useState<Awaited<ReturnType<UiClient['delivery']>>>(),
    [selected, pick] = useState(''),
    [issue, choose] = useState<DeliveryIssue>(),
    [reporting, show] = useState(false),
    [fullMap, setFullMap] = useState(false),
    [busy, save] = useState(false),
    [message, say] = useState(''),
    [error, fail] = useState('');
  const refresh = useCallback(async () => {
    try {
      set(await client.delivery());
      fail('');
    } catch (e) {
      set(undefined);
      fail(e instanceof Error ? e.message : 'Delivery unavailable');
    }
  }, [client]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => clearInterval(timer);
  }, [refresh]);
  const job = state?.deliveries.find((x) => x.id === selected) ?? state?.deliveries[0];
  useEffect(() => {
    show(false);
    choose(undefined);
    say('');
  }, [job?.id]);
  const temp = job?.temperatureC;
  const hot = temp != null && job?.cargo.some((c) => temp < c.min || temp > c.max);
  async function report() {
    if (!job || !issue || busy) return;
    save(true);
    say('');
    try {
      await client.report(job.id, issue);
      say(issue + ' recorded for supervisor review.');
      show(false);
      choose(undefined);
    } catch (e) {
      say(e instanceof Error ? e.message : 'Report failed');
    } finally {
      save(false);
    }
  }
  const visibleIssues = DELIVERY_ISSUES.filter((x) => x !== 'Vehicle problem');
  const transition = async (action: 'start_trip' | 'mark_arrived') => {
    if (!job || busy) return;
    save(true);
    say('');
    try {
      const res = await client.deliveryStatus(job.id, action);
      say(res.status === 'arrived' ? 'Arrival recorded. Receiving inspection pending for verified credit.' : 'Trip started and marked in transit.');
      await refresh();
    } catch (e) {
      say(e instanceof Error ? e.message : 'Status update failed');
    } finally {
      save(false);
    }
  };
  return (
    <ScrollView
      testID="delivery"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ alignItems: 'center', padding: 16, paddingBottom: 44 }}
    >
      <View style={{ width: '100%', maxWidth: 590, gap: 15 }}>
        <Row style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <Row style={{ alignItems: 'center', gap: 10 }}>
            <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: '#EA580C', alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>A</T>
            </View>
            <T variant="heading" style={{ fontWeight: '700' }}>Aethron</T>
          </Row>
          <Row style={{ gap: 8 }}>
            {Platform.OS === 'web' && (
              <Action
                label="Theme"
                run={() => {
                  const mode = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark';
                  document.documentElement.dataset.mode = mode;
                  localStorage.setItem('sentinel.mode', mode);
                }}
              />
            )}
            <Action label="Sign out" run={logout} />
          </Row>
        </Row>
        <View style={{ gap: 5, paddingVertical: 7 }}>
          <T variant="small">{name} · Driver · {modeLabel}</T>
          <T variant="title" style={{ fontSize: 32, lineHeight: 40, letterSpacing: -1 }}>
            My delivery
          </T>
        </View>
        {error ? (
          <>
            <T>{error}</T>
            <Action label="Retry" run={refresh} />
          </>
        ) : !state ? (
          <T>Loading delivery…</T>
        ) : !job ? (
          <T>No assigned delivery</T>
        ) : (
          <>
            {state.deliveries.length > 1 && (
              <Row style={{ gap: 8, flexWrap: 'wrap' }}>
                {state.deliveries.map((x) => (
                  <Action key={x.id} label={x.id} primary={job.id === x.id} run={() => pick(x.id)} />
                ))}
              </Row>
            )}
            <View
              testID="delivery-route"
              style={{ backgroundColor: '#222724', borderRadius: 24, padding: 23, gap: 18 }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <T style={{ color: '#fff', fontWeight: '600' }}>
                  {job.vehicle} · {job.id}
                </T>
                <T style={{ color: '#ffab77' }}>{titleCase(job.status)}</T>
              </Row>
              <View style={{ gap: 6 }}>
                <T style={{ color: '#d8ddd9' }}>{job.origin}</T>
                <T style={{ color: '#ff8847' }}>↓ {job.distanceKm} km</T>
                <T style={{ fontSize: 26, lineHeight: 34, letterSpacing: -0.7, fontWeight: '600', color: '#fff' }}>
                  {job.destination}
                </T>
              </View>
              <T style={{ color: '#d8ddd9' }}>ETA · {clockTime(job.etaAt)} UTC</T>
              {job.instructions && <T style={{ color: '#c4ccc8', fontSize: 13 }}>{job.instructions}</T>}
              {job.position && (
                <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <T style={{ color: '#9ca8a2', fontSize: 12 }}>
                    GPS · {job.position.lat.toFixed(3)}, {job.position.lon.toFixed(3)}
                  </T>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setFullMap(true)}
                    style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: '#EA580C' }}
                  >
                    <T style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Fullscreen route map</T>
                  </Pressable>
                </Row>
              )}
            </View>
            <Modal visible={fullMap} animationType="slide" onRequestClose={() => setFullMap(false)}>
              <View style={{ flex: 1, backgroundColor: '#141210', paddingTop: 48, paddingHorizontal: 20, paddingBottom: 24, gap: 16 }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={{ color: '#FAFAF9', fontSize: 18, fontWeight: '700' }}>{job.vehicle} · Route Map</T>
                    <T style={{ color: '#A8A29E', fontSize: 12 }} numberOfLines={1}>{job.origin} → {job.destination}</T>
                  </View>
                  <Action label="Close" run={() => setFullMap(false)} />
                </Row>
                <View style={{ flex: 1, borderRadius: 20, backgroundColor: '#1F1C19', padding: 18, justifyContent: 'space-between' }}>
                  {(() => {
                    const o = job.originCoords ?? { lat: 9.93, lon: 76.26 };
                    const d = job.destinationCoords ?? { lat: 11.25, lon: 75.78 };
                    const p = job.position ?? o;
                    const lons = [o.lon, d.lon, p.lon];
                    const lats = [o.lat, d.lat, p.lat];
                    const px = (v: number) => 12 + (76 * (v - Math.min(...lons))) / (Math.max(...lons) - Math.min(...lons) || 1);
                    const py = (v: number) => 12 + (76 * (Math.max(...lats) - v)) / (Math.max(...lats) - Math.min(...lats) || 1);
                    const seg = (a: typeof o, b: typeof o, n: number) =>
                      Array.from({ length: n }, (_, idx) => {
                        const t = (idx + 1) / (n + 1);
                        return { lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t };
                      });
                    return (
                      <View style={{ flex: 1 }}>
                        {seg(o, p, 6).map((pt, idx) => (
                          <View key={`g${idx}`} style={{ position: 'absolute', left: `${px(pt.lon)}%`, top: `${py(pt.lat)}%`, width: 6, height: 6, borderRadius: 3, backgroundColor: '#22C55E', opacity: 0.7 }} />
                        ))}
                        {seg(p, d, 8).map((pt, idx) => (
                          <View key={`b${idx}`} style={{ position: 'absolute', left: `${px(pt.lon)}%`, top: `${py(pt.lat)}%`, width: 6, height: 6, borderRadius: 3, backgroundColor: '#3B82F6', opacity: 0.7 }} />
                        ))}
                        <View style={{ position: 'absolute', left: `${px(o.lon)}%`, top: `${py(o.lat)}%`, marginLeft: -24, marginTop: -14, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: '#292524' }}>
                          <T style={{ color: '#FAFAF9', fontSize: 11, fontWeight: '700' }}>Origin</T>
                        </View>
                        <View style={{ position: 'absolute', left: `${px(d.lon)}%`, top: `${py(d.lat)}%`, marginLeft: -36, marginTop: -14, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: '#EA580C' }}>
                          <T style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Destination</T>
                        </View>
                        <View style={{ position: 'absolute', left: `${px(p.lon)}%`, top: `${py(p.lat)}%`, marginLeft: -28, marginTop: -16, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: job.held ? '#DC2626' : '#22C55E', borderWidth: 2, borderColor: '#FFFFFF' }}>
                          <T style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>{job.vehicle}</T>
                        </View>
                      </View>
                    );
                  })()}
                  <Row style={{ justifyContent: 'space-between', paddingTop: 12, borderTopWidth: 1, borderTopColor: '#292524' }}>
                    <T style={{ color: '#D6D3D1', fontSize: 13 }}>ETA {clockTime(job.etaAt)} UTC · {job.distanceKm} km</T>
                    <T style={{ color: hot ? '#F87171' : '#4ADE80', fontSize: 14, fontWeight: '700' }}>{job.temperatureC ?? '—'} °C</T>
                  </Row>
                </View>
              </View>
            </Modal>
            {(job.held || hot) && (
              <View
                accessibilityRole="alert"
                style={{ gap: 4, padding: 17, borderRadius: 16, backgroundColor: colors.panel }}
              >
                <T style={{ color: colors.red, fontWeight: '700' }}>
                  {job.held ? 'Quality hold · Do not hand over' : 'Temperature outside range'}
                </T>
                <T>Contact your supervisor before handover.</T>
              </View>
            )}
            <Row style={{ gap: 10, flexWrap: 'wrap' }}>
              {job.status === 'planned' && (
                <Action primary label={busy ? 'Updating…' : 'Start trip'} disabled={busy} run={() => transition('start_trip')} />
              )}
              {(job.status === 'in_transit' || job.status === 'delayed') && (
                <Action
                  primary={!job.held}
                  label={job.held ? 'Handover blocked (Quality hold)' : busy ? 'Updating…' : 'Mark arrived'}
                  disabled={busy || job.held}
                  run={() => transition('mark_arrived')}
                />
              )}
            </Row>
            <Panel style={{ gap: 13, padding: 20 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="heading">Cargo</T>
                <T variant="title" style={{ color: hot ? colors.red : colors.text }}>
                  {job.temperatureC ?? '—'} °C
                </T>
              </Row>
              {job.cargo.map((c, i) => (
                <Row key={i} style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 }}>
                  <T>
                    {c.name} · {c.qty} {c.unit}
                    {c.qty !== 1 && ['dose', 'vial'].includes(c.unit) ? 's' : ''}
                  </T>
                  <T variant="small">
                    {c.min}–{c.max} °C
                  </T>
                </Row>
              ))}
              <T variant="small">
                {job.lastPingAt ? 'Last ping · ' + clockTime(job.lastPingAt) + ' UTC' : 'No recent ping'}
              </T>
            </Panel>
            {reporting ? (
              <Panel style={{ gap: 10 }}>
                <T variant="heading">Report an issue</T>
                {visibleIssues.map((i) => (
                  <Action key={i} label={i} primary={issue === i} run={() => choose(i)} disabled={busy} />
                ))}
                <Action label={busy ? 'Sending…' : 'Send report'} disabled={!issue || busy} run={report} />
                <Action label="Cancel" disabled={busy} run={() => show(false)} />
              </Panel>
            ) : (
              <Action
                primary={job.status === 'arrived' || job.held}
                label="Report an issue"
                run={() => {
                  say('');
                  show(true);
                }}
              />
            )}
            {message && (
              <View accessibilityLiveRegion="polite">
                <T>{message}</T>
              </View>
            )}
          </>
        )}
      </View>
    </ScrollView>
  );
}
