import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { NetworkSnapshot, Priority } from '@sc/contracts';
import { Badge, Bar, Button, Field, Panel, Pill, Row, T } from '../components';
import { colors, space } from '../theme';
import { clockTime, relative, titleCase } from '../format';

const priorities: (Priority | 'all')[] = ['all', 'life_safety', 'critical', 'essential', 'standard'];
const statuses = ['all', 'open', 'partially_served', 'missed', 'fulfilled'] as const;

export function RequirementsScreen({ snapshot }: { snapshot: NetworkSnapshot }) {
  const [priority, setPriority] = useState<(typeof priorities)[number]>('all');
  const [status, setStatus] = useState<(typeof statuses)[number]>('all');
  const [filters, setFilters] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const rank: Record<Priority, number> = { life_safety: 0, critical: 1, essential: 2, standard: 3 };
    return snapshot.requirements
      .filter((r) => priority === 'all' || r.priority === priority)
      .filter((r) => status === 'all' || r.status === status)
      .filter((r) => {
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return [r.id, r.customer, r.demandOwner, r.locationId, r.productId, r.notes ?? ''].some((field) =>
          field.toLowerCase().includes(q),
        );
      })
      .sort(
        (a, b) =>
          Number(b.protected) - Number(a.protected) ||
          rank[a.priority] - rank[b.priority] ||
          a.latestAt.localeCompare(b.latestAt),
      );
  }, [snapshot, priority, status, query]);

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={{ gap: 4 }}>
        <T variant="title">Commitments</T>
      </View>

      <View style={{ gap: space.sm }}>
        <Row style={{ gap: 10 }}>
          <View style={{ flex: 1, maxWidth: 420 }}>
            <Field value={query} onChangeText={setQuery} placeholder="Search demand" />
          </View>
          <Button
            compact
            variant="quiet"
            label={filters ? 'Hide filters' : 'Filters'}
            onPress={() => setFilters(!filters)}
          />
        </Row>
        {filters && (
          <>
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {priorities.map((p) => (
                <Pill
                  key={p}
                  label={p === 'all' ? 'All priorities' : titleCase(p)}
                  active={priority === p}
                  onPress={() => setPriority(p)}
                />
              ))}
            </Row>
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {statuses.map((s) => (
                <Pill key={s} label={titleCase(s)} active={status === s} onPress={() => setStatus(s)} />
              ))}
            </Row>
          </>
        )}
      </View>

      <View testID="demand-grid" style={{ gap: space.sm }}>
        {filtered.map((requirement) => {
          const product = snapshot.products.find((p) => p.id === requirement.productId);
          const fill = requirement.qtyRequested ? requirement.servedQty / requirement.qtyRequested : 0;
          const projection = snapshot.outlook?.[requirement.id];
          const tone = !projection?.gapAtDeadline ? 'teal' : requirement.protected ? 'red' : 'amber';
          return (
            <Panel key={requirement.id} style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
                  <Badge
                    label={requirement.priority}
                    tone={
                      requirement.priority === 'life_safety'
                        ? 'red'
                        : requirement.priority === 'critical'
                          ? 'amber'
                          : 'blue'
                    }
                  />
                  {requirement.protected ? <Badge label="protected" tone="violet" subtle /> : null}
                  <T variant="heading">{requirement.customer}</T>
                </Row>
                <Badge label={requirement.status} />
              </Row>

              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                <View style={{ gap: 3 }}>
                  <T variant="small">
                    {product?.name ?? requirement.productId} · {requirement.locationId}
                  </T>
                  <T style={{ fontWeight: '600', fontSize: 29, lineHeight: 38, letterSpacing: -1 }}>
                    {requirement.qtyRequested} {product?.unit ?? 'units'}
                  </T>
                </View>
                <T variant="mono">
                  {requirement.servedQty} verified · {projection?.onTimeQty ?? '—'} expected ·{' '}
                  {projection?.gapAtDeadline ?? '—'} short
                </T>
              </Row>

              <Bar value={fill} tone={tone} />

              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
                <T variant="small">
                  Window {clockTime(requirement.earliestAt)} → {clockTime(requirement.latestAt)}
                </T>
                <T variant="small" style={{ color: requirement.backlogQty ? colors.amber : colors.teal }}>
                  {relative(requirement.latestAt, snapshot.now)}
                </T>
              </Row>
            </Panel>
          );
        })}
        {filtered.length === 0 ? (
          <Panel tone="quiet">
            <T variant="small">No requirements match this filter.</T>
          </Panel>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 44 },
});
