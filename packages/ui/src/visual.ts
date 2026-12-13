import type { NetworkSnapshot, RecoveryPlan, Requirement } from '@sc/contracts';
export type XY = [number, number];
export const point = (p: { lon: number; lat: number }): XY => [p.lon, p.lat];
export function trail(s: NetworkSnapshot, id: string) {
  return (s.readings?.[id] ?? []).flatMap((r) =>
    r.lon != null && r.lat != null ? [{ xy: [r.lon, r.lat] as XY, at: r.observedAt, temp: r.tempC }] : [],
  );
}
export function allocation(r: Requirement, p?: RecoveryPlan) {
  const verified = r.servedQty + r.lateServedQty;
  const outstanding = Math.max(0, r.qtyRequested - verified);
  const proposed =
    p?.validation?.passed && !p.reports?.length && !p.actions.some((a) => a.kind === 'acquire' && a.draft)
      ? Math.min(
          outstanding,
          p.expectedService.filter((e) => e.requirementId === r.id).reduce((n, e) => n + e.qty, 0),
        )
      : 0;
  return { verified, outstanding, proposed, uncovered: outstanding - proposed };
}
export const utc = (t: string) => new Date(t).toISOString().slice(11, 16);
export function stock(s: NetworkSnapshot) {
  return s.holdings.map((h) => {
    const b = s.batches.find((b) => b.id === h.batchId);
    const usable = b?.state === 'available' && Date.parse(b.expiresAt) > Date.parse(s.now);
    const free = usable ? Math.max(0, h.onHand - h.encumbered - h.reserved - h.unavailable) : 0;
    return {
      ...h,
      free,
      blocked: h.onHand - h.encumbered - h.reserved - free,
      product: b?.productId,
      donor: usable ? (s.transferable?.[h.batchId + '@' + h.locationId] ?? 0) : 0,
    };
  });
}

// Presentation only. Commands still require the BFF and authoritative transaction checks.
export function recommended(plan: RecoveryPlan, version: number) {
  return Boolean(
    plan.recommended &&
    plan.snapshotVersion === version &&
    plan.validation?.passed &&
    !plan.validation.gates.some((g) => !g.passed) &&
    !plan.actions.some((a) => a.kind === 'acquire') &&
    ['validated', 'reserved', 'authorized', 'dispatched'].includes(plan.status),
  );
}

export function nextPlanAction(
  plan: RecoveryPlan,
  version: number,
  permissions: readonly string[],
): import('./client').PlanAction | undefined {
  if (plan.snapshotVersion !== version || plan.reports?.length) return;
  if (plan.status === 'proposed' || plan.status === 'rejected')
    return permissions.includes('plan:replan') ? 'validate' : undefined;
  if (
    !plan.validation?.passed ||
    plan.validation.gates.some((g) => !g.passed) ||
    plan.actions.some((a) => a.kind === 'acquire')
  )
    return;
  if (plan.status === 'validated' && !plan.dispatch?.length && plan.reservation?.status !== 'reserved')
    return permissions.includes('plan:authorize') ? 'reserve' : undefined;
  if (plan.reservation?.status !== 'reserved') return;
  if (plan.status === 'reserved' && !plan.dispatch?.length)
    return permissions.includes('plan:authorize') ? 'authorize' : undefined;
  if (!permissions.includes('plan:execute') || plan.authorization?.decision !== 'authorized') return;
  if (plan.status === 'authorized' && !plan.dispatch?.length) return 'dispatch';
  if (plan.status === 'dispatched' && plan.dispatch?.length) return 'execute';
}
