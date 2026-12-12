import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { NetworkSnapshot, RecoveryAction, RecoveryPlan } from '@sc/contracts';
import type { PlanAction } from '../client';
import { Badge, Bar, Button, Divider, Empty, Panel, Row, T } from '../components';
import { colors, space } from '../theme';
import { clockTime, kg, titleCase } from '../format';

interface Props {
  snapshot: NetworkSnapshot;
  busyPlanId?: string;
  focusPlanId?: string;
  onAction: (planId: string, action: PlanAction) => void;
}

export function PlansScreen({ snapshot, busyPlanId, focusPlanId, onAction }: Props) {
  const { width } = useWindowDimensions();
  const wide = width > 1000;
  const [history, setHistory] = useState(false);
  const plans = snapshot.plans
    .filter((p) => history || p.snapshotVersion === snapshot.version)
    .sort(
      (a, b) =>
        b.snapshotVersion - a.snapshotVersion ||
        Number(!!b.recommended) - Number(!!a.recommended) ||
        Number(!a.validation?.passed) - Number(!b.validation?.passed),
    );
  const [selectedId, setSelectedId] = useState(focusPlanId);
  useEffect(() => setSelectedId(focusPlanId), [focusPlanId]);
  const [showAll, setShowAll] = useState(false);
  const selected = plans.find((p) => p.id === selectedId) ?? plans[0];

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="title">Plan selection</T>
        <Button
          label={history ? 'Current only' : 'Show history'}
          variant="quiet"
          compact
          onPress={() => setHistory(!history)}
        />
      </Row>
      <View style={[styles.columns, { flexDirection: wide ? 'row' : 'column-reverse' }]}>
        <View style={[styles.list, { flex: wide ? 0.85 : undefined }]}>
          {plans.length === 0 ? <Empty text="No plans yet. Run a recovery cycle from the overview." /> : null}
          {(showAll ? plans : plans.slice(0, 5)).map((plan) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: plan.id === selected?.id }}
              key={plan.id}
              onPress={() => setSelectedId(plan.id)}
            >
              <Panel style={{ borderColor: plan.id === selected?.id ? colors.limeDim : colors.borderSoft, gap: 6 }}>
                <Row style={{ justifyContent: 'space-between', gap: 8 }}>
                  <T style={{ flex: 1, fontWeight: '600' }}>{titleCase(plan.actions[0]?.kind ?? 'Review')}</T>
                  <T variant="small">
                    {plan.actions.some((a) => a.kind === 'acquire') ? 'Draft' : titleCase(plan.status)}
                  </T>
                </Row>
                <T variant="small">
                  {plan.expectedService.map((e) => e.requirementId).join(', ') || plan.incidentId} ·{' '}
                  {plan.expectedService
                    .map((e) => {
                      const r = snapshot.requirements.find((r) => r.id === e.requirementId);
                      return e.qty + ' ' + (snapshot.products.find((p) => p.id === r?.productId)?.unit ?? 'units');
                    })
                    .join(' + ')}
                </T>
              </Panel>
            </Pressable>
          ))}
          {plans.length > 5 && (
            <Button
              label={showAll ? 'Show fewer' : `All ${plans.length} options`}
              variant="quiet"
              onPress={() => setShowAll(!showAll)}
            />
          )}
        </View>

        {selected ? (
          <View style={[styles.detail, { flex: wide ? 1.5 : undefined }]}>
            <PlanDetail plan={selected} snapshot={snapshot} busy={busyPlanId === selected.id} onAction={onAction} />
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

function PlanDetail({
  plan,
  snapshot,
  busy,
  onAction,
}: {
  plan: RecoveryPlan;
  snapshot: NetworkSnapshot;
  busy: boolean;
  onAction: Props['onAction'];
}) {
  const requirementById = new Map(snapshot.requirements.map((r) => [r.id, r]));
  const [details, setDetails] = useState(false);
  const gate = gateAvailability(plan);
  const stale = plan.snapshotVersion !== snapshot.version;
  const next = (Object.keys(gate) as PlanAction[]).find((action) => gate[action]);
  const rejectedGates = plan.validation?.gates.filter((g) => !g.passed) ?? [];

  return (
    <View style={{ gap: space.md }}>
      <Panel style={{ gap: 16 }}>
        <Row style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <T style={{ fontSize: 21, lineHeight: 29, fontWeight: '600' }}>
            {plan.recommended ? 'Recommended · ' : ''}
            {titleCase(plan.status)}
          </T>
          {stale ? (
            <T variant="small">Earlier revision</T>
          ) : (
            next && <Button label={titleCase(next)} onPress={() => onAction(plan.id, next)} disabled={busy} />
          )}
        </Row>
        {plan.actions.map((action) => (
          <View key={action.id} style={{ gap: 5 }}>
            <Divider />
            <T>{titleCase(action.kind)}</T>
            {action.kind === 'reallocate' && (
              <T variant="small">
                {action.fromLocationId} → {action.toLocationId} · {action.qty} units
              </T>
            )}
            {action.kind === 'acquire' && <T variant="small">Draft only · Buyer review required</T>}
            {action.expectedService.map((e, i) => (
              <T key={i} variant="small">
                {requirementById.get(e.requirementId)?.customer} · {e.qty} units
              </T>
            ))}
          </View>
        ))}
        {plan.reports?.map((r) => (
          <T key={r.actionId}>
            {r.verifiedQty} verified · {clockTime(r.at)} · {r.outcome}
          </T>
        ))}
        <Button
          variant="quiet"
          label={details ? 'Hide details' : 'Decision details'}
          onPress={() => setDetails(!details)}
        />
        {details && (
          <>
            <T variant="small">
              {clockTime(plan.evidenceCut)} · {plan.id.slice(-10)}
            </T>
            {plan.actions.map((a) => (
              <View key={a.id} style={{ gap: 4 }}>
                <T variant="small">Approval · {a.authorityRole}</T>
                {a.kind === 'reallocate' && (
                  <T>
                    {a.vehicleId} · Usable {clockTime(a.arriveAt)} · Donor surplus after transfer {a.donorFloor}
                  </T>
                )}
                {a.expectedService.map((item, i) => {
                  const req = requirementById.get(item.requirementId);
                  if (!req) return null;
                  const gap = snapshot.outlook?.[req.id]?.gapAtDeadline;
                  return (
                    <T key={i} variant="small">
                      {req.productId} · {gap ?? '—'} short
                      {a.kind === 'reallocate'
                        ? ` · ${Math.floor((Date.parse(req.latestAt) - Date.parse(a.arriveAt)) / 60000)} min to spare`
                        : ''}
                    </T>
                  );
                })}
              </View>
            ))}
            <View style={styles.objectiveGrid}>
              <Objective label="T1 harm" value={plan.worstObjective.imminentSevereHarm} />
              <Objective label="T2 critical" value={plan.worstObjective.prospectiveCritical} />
              <Objective label="T3 protected" value={plan.worstObjective.protectedBreach} />
              <Objective label="T4 unmet" value={plan.worstObjective.unmetDemand} />
              <Objective label="T5 OTIF" value={plan.worstObjective.otifMiss} />
              <Objective label="T6 exposure" value={plan.worstObjective.exposure} />
              <Objective label="T7 cost" value={plan.worstObjective.cost} />
              <Objective label="T8 churn" value={plan.worstObjective.churn} />
            </View>

            <Divider />
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
              <T variant="small">
                Coverage: {plan.coverage.temporal.replace(/_/g, ' ')} / {plan.coverage.spatial.replace(/_/g, ' ')} /
                evidence {plan.coverage.evidence}
              </T>
              <T variant="small">Authority: {plan.coverage.authority.replace(/_/g, ' ')}</T>
            </Row>
            {plan.coverage.notes.map((note) => (
              <T key={note} variant="small">
                · {note}
              </T>
            ))}
          </>
        )}
        {rejectedGates.length ? (
          <View style={{ gap: 4, marginTop: 4 }}>
            {rejectedGates.map((g) => (
              <T key={g.predicate} variant="small" style={{ color: colors.red }}>
                ✕ {g.predicate}: {g.detail}
              </T>
            ))}
          </View>
        ) : null}
        {plan.reservation?.status === 'rejected' ? (
          <T variant="small" style={{ color: colors.red }}>
            Reservation: {plan.reservation.reason}
          </T>
        ) : null}
        {plan.authorization?.decision === 'denied' ? (
          <T variant="small" style={{ color: colors.red }}>
            Authorization: {plan.authorization.reason}
          </T>
        ) : null}
        {plan.dispatch?.length ? (
          <T variant="small" style={{ color: colors.teal }}>
            {plan.dispatch.length} dispatch intents issued · {plan.dispatch[0]?.channel}
          </T>
        ) : null}
      </Panel>

      {details && (
        <Panel style={{ gap: space.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="label">Action graph</T>
            <T variant="small">{plan.actions.length} typed skills</T>
          </Row>
          {plan.actions.map((action) => (
            <ActionRow key={action.id} action={action} requirementById={requirementById} />
          ))}
          {plan.actions.length === 0 ? <T variant="small">No actions.</T> : null}
        </Panel>
      )}
    </View>
  );
}

function Objective({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.objective}>
      <T variant="label">{label}</T>
      <T variant="monoStrong">{Math.round(value * 10) / 10}</T>
    </View>
  );
}

function ActionRow({
  action,
  requirementById,
}: {
  action: RecoveryAction;
  requirementById: Map<string, { qtyRequested: number; locationId: string }>;
}) {
  const qty = 'qty' in action ? action.qty : action.expectedService.reduce((s, e) => s + e.qty, 0);
  const service = action.expectedService.map(
    (e) => requirementById.get(e.requirementId)?.locationId.replace(/^loc-/, '') ?? e.requirementId.slice(-6),
  );
  return (
    <View style={{ gap: 7 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
          <Badge
            label={action.kind}
            tone={action.kind === 'protect_restrict' ? 'red' : action.kind === 'acquire' ? 'violet' : 'blue'}
          />
          <T variant="body" style={{ flexShrink: 1 }}>
            {action.summary}
          </T>
        </Row>
        <T variant="mono">{kg(qty)}</T>
      </Row>
      <Row style={{ gap: space.md, flexWrap: 'wrap' }}>
        <T variant="small">risk {action.risk}</T>
        <T variant="small">cost {action.cost}</T>
        <T variant="small">to {[...new Set(service)].join(', ') || '—'}</T>
        <T variant="small">{action.resourceClaims.length} resource claims</T>
        <T variant="small">{action.evidenceIds.length} evidence refs</T>
      </Row>
      <Bar
        value={action.risk === 'high' ? 1 : action.risk === 'medium' ? 0.55 : 0.2}
        tone={action.risk === 'high' ? 'red' : action.risk === 'medium' ? 'amber' : 'teal'}
        height={3}
      />
    </View>
  );
}

function gateAvailability(plan: RecoveryPlan) {
  const validationPassed = plan.validation?.passed === true && !plan.actions.some((a) => a.kind === 'acquire');
  const reserved = plan.reservation?.status === 'reserved';
  const authorized = plan.authorization?.decision === 'authorized';
  return {
    validate: plan.status === 'proposed' || plan.status === 'rejected',
    reserve: validationPassed && !reserved,
    authorize: validationPassed && reserved && !authorized,
    dispatch: validationPassed && reserved && authorized && !plan.dispatch?.length,
    execute: plan.status === 'dispatched',
  };
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.lg, paddingBottom: 44 },
  columns: { gap: space.lg },
  list: { gap: space.sm, minWidth: 0 },
  detail: { gap: space.md, minWidth: 0 },
  objectiveGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  objective: {
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 78,
    gap: 2,
  },
});
