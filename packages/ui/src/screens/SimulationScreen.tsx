import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { NetworkSnapshot } from '@sc/contracts';
import type { DemoResult, UiClient } from '../client';
import { Button, Divider, Panel, Row, T } from '../components';
import { clockTime } from '../format';

export function SimulationScreen({
  client,
  refresh,
  snapshot,
}: {
  client: UiClient;
  refresh: () => Promise<void>;
  snapshot: NetworkSnapshot;
}) {
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<DemoResult['results']>();
  const [audit, setAudit] = useState<Awaited<ReturnType<UiClient['audit']>>['entries']>([]);
  async function run(name: string) {
    setConfirm(false);
    setBusy(true);
    setMessage('');
    try {
      if (name === 'audit') {
        const { entries } = await client.audit();
        setAudit(entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10));
        if (!entries.length) setMessage('No recorded actions yet.');
        return;
      }
      const result = await client.scenario(name);
      setResults(result.results);
      setAudit([]);
      if (!result.results)
        setMessage(
          result.reset
            ? 'Demo reset.'
            : result.accepted
              ? 'Readings received. Review alerts and recovery.'
              : 'Already received. No duplicate readings added.',
        );
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not run demo');
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 18 }}>
      <T variant="title">Simulation</T>
      <Panel style={{ gap: 16 }}>
        <T variant="heading">Shipment faults</T>
        <Row style={{ gap: 10, flexWrap: 'wrap' }}>
          <Button label="Temperature rise" disabled={busy} onPress={() => run('cold')} />
          <Button label="Stationary GPS" disabled={busy} variant="quiet" onPress={() => run('stall')} />
          {snapshot.demoReset && (
            <Button
              label={confirm ? 'Confirm reset' : 'Reset demo'}
              disabled={busy}
              variant="quiet"
              onPress={() => (confirm ? run('reset') : setConfirm(true))}
            />
          )}
        </Row>
        {confirm && <T variant="small">This clears the shared in-memory demo. The audit stays available.</T>}
      </Panel>
      {message ? <T>{message}</T> : null}
      <Panel style={{ gap: 16 }}>
        <T variant="heading">Hospital A</T>
        <T variant="small">Separate simulation · 500 doses due by 14:00 UTC · 100 on hand</T>
        <Button label="Compare backup options" variant="quiet" disabled={busy} onPress={() => run('compound')} />
        {results?.map((r) => (
          <View key={r.stage} style={{ gap: 8 }}>
            <Divider />
            <T style={{ fontWeight: '600' }}>
              {r.stage === 'initial'
                ? 'Before dispatch'
                : r.stage === 'backup'
                  ? 'With emergency supply'
                  : 'Without emergency supply'}
            </T>
            <T>
              {r.verified} verified · {r.outstanding} outstanding
            </T>
            {r.transfers.map(([id, qty, at]) => (
              <T key={id} variant="small">
                {id} · {qty} doses · {at.slice(11, 16)} UTC
              </T>
            ))}
            <T variant="small">
              {r.held ? 'Original shipment on hold' : 'Check cargo'} ·{' '}
              {r.donorsProtected ? 'Donor demand covered' : 'Donor shortage'}
            </T>
          </View>
        ))}
      </Panel>
      <Button label="Recent activity" variant="quiet" disabled={busy} onPress={() => run('audit')} />
      {audit.map((entry, i) => (
        <View key={i} style={{ gap: 4 }}>
          <T>
            {entry.action} · {entry.actor}
          </T>
          <T variant="small">
            {clockTime(entry.at)} · {entry.subject}
          </T>
        </View>
      ))}
    </ScrollView>
  );
}
