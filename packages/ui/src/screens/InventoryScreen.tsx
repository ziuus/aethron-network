import { ScrollView, View } from 'react-native';
import type { NetworkSnapshot } from '@sc/contracts';
import { Divider, Panel, Row, T } from '../components';
import { colors } from '../theme';

export function InventoryScreen({ snapshot: s }: { snapshot: NetworkSnapshot }) {
  const drafts = new Map(
    s.plans
      .filter((p) => p.snapshotVersion === s.version)
      .flatMap((p) => p.actions)
      .filter((a) => a.kind === 'acquire')
      .map((a) => [a.id, a]),
  );
  return (
    <ScrollView contentContainerStyle={{ padding: 24, gap: 18 }}>
      <T variant="title">Inventory</T>
      <Panel style={{ gap: 16 }}>
        {s.holdings.map((h, i) => {
          const batch = s.batches.find((b) => b.id === h.batchId);
          const product = s.products.find((p) => p.id === batch?.productId);
          const free =
            batch?.state === 'available' && batch.expiresAt > s.now
              ? h.onHand - h.encumbered - h.reserved - h.unavailable
              : 0;
          return (
            <View key={h.batchId + h.locationId} style={{ gap: 16 }}>
              {i > 0 && <Divider />}
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ gap: 4 }}>
                  <T style={{ fontWeight: '600' }}>{product?.name}</T>
                  <T variant="small">
                    {s.locations.find((l) => l.id === h.locationId)?.name} · {batch?.lot}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <T style={{ color: free ? colors.text : colors.red }}>
                    {free} {product?.unit} available
                  </T>
                  <T variant="small">
                    {h.onHand} on hand · {h.reserved} reserved
                  </T>
                </View>
              </Row>
              <View
                style={{
                  height: 6,
                  borderRadius: 4,
                  backgroundColor: colors.borderSoft,
                  flexDirection: 'row',
                  overflow: 'hidden',
                }}
              >
                {[free, h.reserved, h.encumbered, Math.max(0, h.onHand - free - h.reserved - h.encumbered)].map(
                  (v, i) => (
                    <View
                      key={i}
                      style={{
                        width: `${(100 * v) / Math.max(1, h.onHand)}%`,
                        backgroundColor: [colors.teal, colors.limeDim, colors.muted, colors.red][i],
                      }}
                    />
                  ),
                )}
              </View>
              <T variant="small">
                {h.encumbered} committed · {Math.max(0, h.onHand - free - h.reserved - h.encumbered)} unavailable ·{' '}
                {free ? (s.transferable?.[h.batchId + '@' + h.locationId] ?? '—') : 0} transferable
              </T>
            </View>
          );
        })}
      </Panel>
      <T variant="heading">Reorder drafts</T>
      {s.restocks?.map((d) => {
        const req = s.requirements.find((r) => r.id === d.requirementId);
        return (
          <Panel key={d.requirementId} style={{ gap: 6 }}>
            <T>
              {req?.customer} · {req?.productId}
            </T>
            <T variant="small">
              {d.source ? d.source + ' · ' + d.km + ' km · ' + d.qty + ' units · Approval required' : 'No eligible hub'}
            </T>
            {!!d.skipped.length && <T variant="small">{d.skipped.join('  /  ')}</T>}
          </Panel>
        );
      })}
      <T variant="heading">Supplier options</T>
      {!drafts.size && <T variant="small">No pending drafts.</T>}
      {[...drafts.values()].map((a) => (
        <Panel key={a.id} style={{ gap: 5 }}>
          <T>
            {a.qty ? a.qty + ' × ' + a.productId : 'Lead time exceeds deadline'} · {a.supplierId.replace('sup:', '')} →{' '}
            {a.hubId}
          </T>
          <T variant="small">Buyer review required · No order sent</T>
        </Panel>
      ))}
    </ScrollView>
  );
}
