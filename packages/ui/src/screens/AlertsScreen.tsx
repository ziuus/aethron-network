import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { NetworkSnapshot } from '@sc/contracts';
import { Badge, Button, Panel, Pill, Row, T } from '../components';
import { colors, space } from '../theme';
import { clockTime, titleCase } from '../format';

interface Props {
  snapshot: NetworkSnapshot;
  busyId?: string;
  supervisor?:boolean;onAck: (incidentId: string) => void;
}

export function AlertsScreen({ snapshot, busyId, onAck,supervisor }: Props) {
  const [filter, setFilter] = useState<'active' | 'all' | 'critical'>('active');
  const incidents = useMemo(
    () =>
      [...snapshot.incidents]
        .filter((i) =>
          filter === 'critical'
            ? i.severity === 'critical' && !['resolved', 'closed_unverified'].includes(i.status)
            : filter === 'active'
              ? !['resolved', 'closed_unverified'].includes(i.status)
              : true,
        )
        .sort(
          (a, b) => severityRank(a.severity) - severityRank(b.severity) || b.detectedAt.localeCompare(a.detectedAt),
        ),
    [snapshot.incidents, filter],
  );
  const evidence = new Map(snapshot.evidence.map((e) => [e.id, e]));

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={{ gap: 4 }}>
        <T variant="title">Incident queue</T>
      </View>
      <Row style={{ gap: 6 }}>
        <Pill label="Active" active={filter === 'active'} onPress={() => setFilter('active')} />
        <Pill label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
        <Pill label="Critical" active={filter === 'critical'} onPress={() => setFilter('critical')} />
      </Row>

      <View testID="incident-grid" style={{ gap: space.sm }}>
        {incidents.map((incident) => {
          const closed = ['resolved', 'closed_unverified'].includes(incident.status);
          return (
            <Panel key={incident.id} style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                  <Badge
                    label={incident.severity}
                    tone={incident.severity === 'critical' ? 'red' : incident.severity === 'urgent' ? 'amber' : 'blue'}
                  />
                  <Badge label={titleCase(incident.kind)} tone="violet" subtle />
                </Row>
                <Badge label={incident.status} />
              </Row>
              <T variant="body">{incident.summary}</T>
              {incident.severity === 'critical' && !closed && (
                <T variant="small">
                  Supervisor review · {incident.status === 'investigating' ? 'Acknowledged' : 'Pending'}
                </T>
              )}
              <Row style={{ gap: space.md, flexWrap: 'wrap' }}>
                <T variant="small">detected {clockTime(incident.detectedAt)}</T>

                <T variant="small">{incident.affectedRequirementIds.join(' · ') || 'No impacted demand'}</T>
                {incident.shipmentId ? <T variant="small">shipment {incident.shipmentId.slice(-8)}</T> : null}
              </Row>
              <Row style={{ gap: space.sm, flexWrap: 'wrap', alignItems: 'center' }}>
                {incident.evidenceIds.slice(0, 3).map((id) => {
                  const record = evidence.get(id);
                  return (
                    <Badge
                      key={id}
                      label={record ? `${record.kind} · ${record.source}` : id.slice(-8)}
                      tone="muted"
                      subtle
                    />
                  );
                })}
                {incident.evidenceIds.length === 0 ? (
                  <T variant="small" style={{ color: colors.amber }}>
                    Awaiting evidence
                  </T>
                ) : null}
                {!closed && (supervisor||incident.severity!=='critical')&& incident.status !== 'investigating' ? (
                  <View style={{ marginLeft: 'auto' }}>
                    <Button
                      label={busyId === incident.id ? 'Acknowledging…' : 'Acknowledge'}
                      variant="ghost"
                      compact
                      disabled={busyId === incident.id}
                      onPress={() => onAck(incident.id)}
                    />
                  </View>
                ) : null}
              </Row>
            </Panel>
          );
        })}
        {incidents.length === 0 ? (
          <Panel tone="quiet">
            <T variant="small">No incidents in this view.</T>
          </Panel>
        ) : null}
      </View>
    </ScrollView>
  );
}

const severityRank = (severity: string): number => ({ critical: 0, urgent: 1, warning: 2, info: 3 })[severity] ?? 4;

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 44 },
});
