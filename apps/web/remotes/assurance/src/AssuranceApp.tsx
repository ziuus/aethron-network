import { Topology } from './Topology';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { NetworkSnapshot } from '@sc/contracts';
import {
  LegacyBadge as Badge,
  LegacyButton as Button,
  Metric,
  Panel,
  PlansScreen,
  Row,
  T,
  colors,
  createHttpClient,
  space,
} from '@sc/ui';
import type { PlanAction } from '@sc/ui';

interface Session {
  token: string;
  user: { name: string; role: string };
}

const STORAGE_KEY = 'sentinel.session';

function readSession(): Session | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : undefined;
  } catch {
    return undefined;
  }
}

export function AssuranceApp({ apiBase }: { apiBase: string }) {
  const [dark, setDark] = useState(document.documentElement.dataset.mode === 'dark');
  const [session] = useState<Session | undefined>(readSession);
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | undefined>();
  const [busyPlanId, setBusyPlanId] = useState<string | undefined>();
  const [message, setMessage] = useState<string | undefined>();
  const client = useMemo(() => createHttpClient(apiBase, () => session?.token), [apiBase, session?.token]);

  const refresh = useCallback(async () => {
    if (!session) return;
    try {
      setSnapshot(await client.snapshot());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Snapshot failed');
    }
  }, [client, session]);

  useEffect(() => {
    void refresh();
    if (!session) return;
    const timer = setInterval(() => void refresh(), 20_000);
    return () => clearInterval(timer);
  }, [refresh, session]);

  const act = async (planId: string, action: PlanAction) => {
    setBusyPlanId(planId);
    try {
      if (action === 'validate') {
        const result = await client.validate(planId);
        setMessage(
          `Validator ${result.validation?.passed ? 'passed' : 'rejected'} · ${result.validation?.violations?.length ?? 0} violations`,
        );
      } else if (action === 'reserve') {
        const result = await client.reserve(planId);
        setMessage(
          `Reservation ${result.reservation.status}${result.reservation.reason ? ` · ${result.reservation.reason}` : ''}`,
        );
      } else if (action === 'authorize') {
        const result = await client.authorize(planId);
        setMessage(`Authorization ${result.authorization.decision} · ${result.authorization.reason}`);
      } else if (action === 'dispatch') {
        const result = await client.dispatch(planId);
        setMessage(`${result.intents.length} dispatch intents`);
      } else {
        await client.execute(planId);
        setMessage('Execution recorded; usable service awaits reconciliation');
      }
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Command failed');
    } finally {
      setBusyPlanId(undefined);
    }
  };

  if (!session) {
    return (
      <View style={styles.unauth}>
        <Panel tone="raised" style={{ gap: space.md, maxWidth: 480 }}>
          <T variant="label">Independent assurance</T>
          <T variant="title">Authenticate first</T>
          <T variant="small">
            This microfrontend verifies plans against the authoritative ledger. Sign in through the control room, then
            reopen assurance — the session token is shared at the shell boundary, never copied into the remote bundle.
          </T>
          <Button
            label="Open control room"
            onPress={() => {
              window.location.search = '?remote=control-room';
            }}
          />
        </Panel>
      </View>
    );
  }

  const plans = snapshot?.plans.filter((p) => p.snapshotVersion === snapshot.version) ?? [];
  const validated = plans.filter((p) => p.validation);
  const passRate = validated.length ? validated.filter((p) => p.validation?.passed).length / validated.length : 1;
  const gateFailures = plans.reduce((sum, p) => sum + (p.validation?.gates.filter((g) => !g.passed).length ?? 0), 0);

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={{ gap: 2 }}>
          <T style={{ fontSize: 32, lineHeight: 42, fontWeight: '600', letterSpacing: -1 }}>Assurance</T>
        </View>
        <Row style={{ gap: space.sm, alignItems: 'center' }}>
          <Button
            label={dark ? 'Light theme' : 'Dark theme'}
            compact
            variant="quiet"
            onPress={() => {
              const mode = dark ? 'light' : 'dark';
              document.documentElement.dataset.mode = mode;
              localStorage.setItem('sentinel.mode', mode);
              setDark(!dark);
            }}
          />
          <Badge label={session.user.role} tone="violet" />
          <Badge label={`${plans.length} plans`} tone="blue" />
          <Button
            label="Control room"
            variant="quiet"
            compact
            onPress={() => {
              window.location.search = '?remote=control-room';
            }}
          />
        </Row>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <Topology base={apiBase} token={session.token} />
        <View style={styles.metrics}>
          <Metric
            label="Validator pass rate"
            value={validated.length ? `${Math.round(passRate * 100)}%` : '—'}
            tone={passRate === 1 ? 'teal' : 'amber'}
            hint={`${validated.length} checked plans`}
          />
          <Metric
            label="Open gate failures"
            value={gateFailures}
            tone={gateFailures ? 'red' : 'teal'}
            hint="across current snapshot"
          />
        </View>
        {message ? (
          <Panel tone="raised">
            <T variant="small">{message}</T>
          </Panel>
        ) : null}
        {snapshot ? (
          <PlansScreen snapshot={snapshot} busyPlanId={busyPlanId} onAction={act} />
        ) : (
          <Panel tone="quiet">
            <T variant="small">Loading the authoritative snapshot…</T>
          </Panel>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, minHeight: '100%' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.md,
    padding: space.lg,
    borderBottomWidth: 0,
    borderBottomColor: colors.borderSoft,
    backgroundColor: colors.bg,
  },
  content: { padding: space.lg, gap: space.lg },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  unauth: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.bg },
});
