import { lazy, Suspense, useEffect, useState } from 'react';
import type { NetworkSnapshot, RecoveryAction, RecoveryPlan } from '@sc/contracts';
import { recommended, nextPlanAction, clockTime, titleCase } from '@sc/ui';
import { ArrowRight, Check, ChevronRight, GitBranch, ShieldCheck, X } from 'lucide-react';
import { Card, Chip, Empty, PageHead, Segmented, Stat } from './parts';
import type { ScreenContext } from '@sc/ui';

const NetworkReconfigGraph = lazy(() => import('../NetworkReconfigGraph'));

const skillTone: Record<string, string> = {
  reallocate: 'brand',
  reroute: 'info',
  reschedule: 'info',
  acquire: 'brand',
  split_combine: 'good',
  protect_restrict: 'bad',
  reconcile: 'neutral',
  investigate_verify: 'neutral',
};

export function RecoveryScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [history, setHistory] = useState(false);
  const [selectedId, setSelectedId] = useState(ctx.focusPlanId);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (ctx.focusPlanId) setSelectedId(ctx.focusPlanId);
  }, [ctx.focusPlanId]);

  const priorityWeight: Record<string, number> = { life_safety: 0, critical: 1, essential: 2, standard: 3 };
  const planRank = (plan: (typeof s.plans)[number]) => {
    const priorities = plan.expectedService.map(
      (e) => priorityWeight[s.requirements.find((r) => r.id === e.requirementId)?.priority ?? 'standard'] ?? 3,
    );
    return priorities.length ? Math.min(...priorities) : 4;
  };
  const plans = s.plans
    .filter((plan) => history || plan.snapshotVersion === s.version)
    .sort(
      (a, b) =>
        b.snapshotVersion - a.snapshotVersion ||
        Number(!!b.recommended) - Number(!!a.recommended) ||
        Number(a.actions[0]?.kind === 'investigate_verify') - Number(b.actions[0]?.kind === 'investigate_verify') ||
        Number(a.actions.some((x) => x.kind === 'acquire')) - Number(b.actions.some((x) => x.kind === 'acquire')) ||
        planRank(a) - planRank(b) ||
        Number(!a.validation?.passed) - Number(!b.validation?.passed),
    );
  const selected = plans.find((plan) => plan.id === selectedId) ?? plans[0];
  const shown = showAll ? plans : plans.slice(0, 6);

  const pending = plans.filter((p) => p.status === 'proposed').length;
  const ready = plans.filter((plan) => plan.validation?.passed && !plan.actions.some((a) => a.kind === 'acquire'));
  const dispatched = plans.filter((plan) => plan.dispatch?.length);

  return (
    <div className="screen">
      <PageHead
        title="Plan comparison"
        aside={
          <Segmented
            label="Plan revision"
            value={history ? 'history' : 'current'}
            onChange={(value) => setHistory(value === 'history')}
            options={[
              {
                value: 'current',
                label: 'Current',
                count: s.plans.filter((p) => p.snapshotVersion === s.version).length,
              },
              { value: 'history', label: 'History', count: s.plans.length },
            ]}
          />
        }
      />

      <div className="stat-row">
        <Stat
          label="Candidate plans"
          value={plans.length}
          hint={history ? 'All snapshot revisions' : `Revision v${s.version}`}
          icon={<GitBranch size={14} />}
        />
        <Stat
          label="Validator clear"
          value={ready.length}
          hint="No violating gates"
          tone={ready.length ? 'good' : 'warn'}
        />
        <Stat label="Awaiting validation" value={pending} hint="Proposed plans" tone={pending ? 'brand' : 'neutral'} />
        <Stat
          label="Dispatched"
          value={dispatched.length}
          hint={s.mode==='live'?'External dispatch not connected':'Simulated external sends'}
          tone="brand"
          icon={<ShieldCheck size={14} />}
        />
      </div>

      {selected && (
        <Card
          title="Adaptive network reconfiguration"
          meta={`Plan ${selected.id} · ${selected.actions.map((a) => titleCase(a.kind)).join(' + ')}`}
        >
          <Suspense fallback={<p style={{ color: 'var(--muted)', padding: 12 }}>Loading network graph…</p>}>
            <NetworkReconfigGraph snapshot={s} selectedPlan={selected} allPlans={plans} />
          </Suspense>
        </Card>
      )}

      <div className="recovery-layout">
        <Card
          className="plan-list"
          title="Plan selection"
          meta={`${plans.length} options · recommended first`}
          action={
            <button
              className="mini-button"
              type="button"
              onClick={() => ctx.replan()}
              disabled={ctx.busy || !ctx.permissions.includes('plan:replan')}
            >
              Replan
            </button>
          }
        >
          {plans.length === 0 ? <Empty>No plans yet. Run a recovery cycle from the overview.</Empty> : null}
          <ul>
            {shown.map((plan) => {
              const outline = plan.actions[0]?.kind ?? 'review';
              const acquisition = plan.actions.some((action) => action.kind === 'acquire');
              return (
                <li key={plan.id}>
                  <button
                    type="button"
                    className={`plan-row ${selected?.id === plan.id ? 'on' : ''}`}
                    onClick={() => setSelectedId(plan.id)}
                  >
                    <span className={`plan-icon ${skillTone[outline] ?? 'neutral'}`}>
                      {acquisition ? 'D' : recommended(plan, s.version) ? 'R' : 'P'}
                    </span>
                    <span className="plan-row-main">
                      <span className="plan-row-top">
                        <b>{titleCase(outline)}</b>
                        <Chip
                          tone={
                            acquisition
                              ? 'brand'
                              : plan.validation?.passed
                                ? 'good'
                                : plan.status === 'rejected'
                                  ? 'bad'
                                  : 'neutral'
                          }
                        >
                          {acquisition ? 'Draft' : titleCase(plan.status)}
                        </Chip>
                      </span>
                      <span className="plan-row-sub">
                        {plan.expectedService
                          .map((entry) => {
                            const req = s.requirements.find((r) => r.id === entry.requirementId);
                            const product = s.products.find((p) => p.id === req?.productId);
                            return `${Math.round(entry.qty)} ${product?.unit ?? 'units'}`;
                          })
                          .join(' + ') || plan.incidentId}
                      </span>
                      <span className="plan-row-meta">
                        v{plan.snapshotVersion} · {clockTime(plan.createdAt)}
                      </span>
                    </span>
                    <ChevronRight size={16} className="plan-chev" />
                  </button>
                </li>
              );
            })}
          </ul>
          {plans.length > 6 ? (
            <button className="link-button" type="button" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `All ${plans.length} options`}
            </button>
          ) : null}
        </Card>

        {selected ? (
          <PlanDetail ctx={ctx} plan={selected} />
        ) : (
          <Card>
            <Empty>Select a plan.</Empty>
          </Card>
        )}
      </div>
    </div>
  );
}

function PlanDetail({ ctx, plan }: { ctx: ScreenContext; plan: RecoveryPlan }) {
  const s = ctx.snapshot;
  const [details, setDetails] = useState(false);

  const stale = plan.snapshotVersion !== s.version;
  const next = nextPlanAction(plan, s.version, ctx.permissions);
  const busy = ctx.busyPlanId === plan.id;
  const rejected = plan.validation?.gates.filter((item) => !item.passed) ?? [];
  const requirementById = new Map(s.requirements.map((r) => [r.id, r]));

  return (
    <div className="plan-detail">
      <Card
        className={recommended(plan, s.version) ? 'plan-hero recommended' : 'plan-hero'}
        meta={`${plan.id} · evidence cut ${clockTime(plan.evidenceCut)}`}
        title={
          <span className="hero-title">
            {recommended(plan, s.version) ? <Chip tone="brand">Recommended</Chip> : null}
            {titleCase(plan.status)}
          </span>
        }
        action={stale ? <Chip tone="neutral">Earlier revision</Chip> : null}
      >
        <div className="plan-facts">
          <div>
            <span>Validated by</span>
            <b>{plan.validation?.validatorVersion ?? 'Pending'}</b>
          </div>
          <div>
            <span>Search</span>
            <b>
              {plan.searchStats.nodes} nodes · {plan.searchStats.hops} hops
            </b>
          </div>
          <div>
            <span>Deferral</span>
            <b>{plan.deferralHours}h</b>
          </div>
          <div>
            <span>Tie-break</span>
            <b className="mono">{plan.tieBreakKey}</b>
          </div>
        </div>
        <GateStepper plan={plan} />
        <div className="gate-action">
          {stale ? (
            <p className="note">This plan belongs to an earlier snapshot. Replan before acting.</p>
          ) : next ? (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => ctx.planAction(plan.id, next)}
            >
              {busy ? 'Working…' : titleCase(next)} <ArrowRight size={15} />
            </button>
          ) : (
            <p className="note">{s.mode==='live' && plan.status==='authorized' ? 'Approved. No physical dispatch adapter is connected.' : 'No action available for this role and plan state.'}</p>
          )}
          <button className="link-button" type="button" onClick={() => setDetails(!details)}>
            {details ? 'Hide decision details' : 'Decision details'}
          </button>
        </div>
        {rejected.length ? (
          <div className="rejections">
            {rejected.map((item) => (
              <p key={item.predicate}>
                <X size={13} /> <b>{item.predicate}</b> {item.detail}
              </p>
            ))}
          </div>
        ) : null}
        {plan.reservation?.status === 'rejected' ? (
          <p className="reject">
            <X size={13} /> Reservation: {plan.reservation.reason}
          </p>
        ) : null}
        {plan.authorization?.decision === 'denied' ? (
          <p className="reject">
            <X size={13} /> Authorization: {plan.authorization.reason}
          </p>
        ) : null}
        {plan.dispatch?.length ? (
          <p className="accept">
            <Check size={13} /> {plan.dispatch.length} dispatch intents issued · {plan.dispatch[0]?.channel}
          </p>
        ) : null}
      </Card>

      <div className="plan-cols">
        <Card title="Typed actions" meta={`${plan.actions.length} composable skills`}>
          {plan.actions.length === 0 ? <Empty>No actions.</Empty> : null}
          {plan.actions.map((action) => (
            <ActionCard key={action.id} action={action} snapshot={s} />
          ))}
        </Card>

        <Card title="Expected service" meta="What this plan claims to protect">
          <ul className="service-list">
            {plan.expectedService.map((entry) => {
              const requirement = requirementById.get(entry.requirementId);
              const product = s.products.find((p) => p.id === requirement?.productId);
              return (
                <li key={entry.requirementId}>
                  <div>
                    <strong>{requirement?.customer ?? entry.requirementId}</strong>
                    <span>
                      {product?.name} · {requirement?.locationId}
                    </span>
                  </div>
                  <b>
                    {Math.round(entry.qty)} <small>{product?.unit ?? 'units'}</small>
                  </b>
                </li>
              );
            })}
          </ul>
          <div className="coverage-chips">
            <Chip tone="neutral">Temporal · {plan.coverage.temporal.replace(/_/g, ' ')}</Chip>
            <Chip tone="neutral">Spatial · {plan.coverage.spatial.replace(/_/g, ' ')}</Chip>
            <Chip tone="neutral">Evidence · {plan.coverage.evidence}</Chip>
            <Chip tone="neutral">Authority · {plan.coverage.authority.replace(/_/g, ' ')}</Chip>
          </div>
          {plan.reports?.map((report) => (
            <div key={report.actionId} className="report">
              <Check size={13} /> {Math.round(report.verifiedQty)} verified · {titleCase(report.outcome)} ·{' '}
              {clockTime(report.at)}
            </div>
          ))}
        </Card>
      </div>

      {details ? (
        <div className="plan-cols">
          <Card title="Objective vector" meta="Lexicographic order — lower is better">
            <div className="objective-grid">
              {(
                [
                  ['T1 harm', plan.worstObjective.imminentSevereHarm],
                  ['T2 critical', plan.worstObjective.prospectiveCritical],
                  ['T3 protected', plan.worstObjective.protectedBreach],
                  ['T4 unmet', plan.worstObjective.unmetDemand],
                  ['T5 OTIF', plan.worstObjective.otifMiss],
                  ['T6 exposure', plan.worstObjective.exposure],
                  ['T7 cost', plan.worstObjective.cost],
                  ['T8 churn', plan.worstObjective.churn],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="objective">
                  <span>{label}</span>
                  <b>{Math.round(value * 10) / 10}</b>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Approval route" meta="Scoped authority per action">
            {plan.actions.map((action) => (
              <div key={action.id} className="approval">
                <Chip tone="neutral">{titleCase(action.authorityRole)}</Chip>
                <div>
                  <strong>{action.summary}</strong>
                  <span>
                    {action.evidenceIds.length} evidence refs · {action.resourceClaims.length} resource claims
                  </span>
                </div>
              </div>
            ))}
            {plan.coverage.notes.map((note) => (
              <p key={note} className="note">
                · {note}
              </p>
            ))}
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function GateStepper({ plan }: { plan: RecoveryPlan }) {
  const steps = [
    { key: 'validate', label: 'Validate', done: plan.validation?.passed === true, failed: plan.status === 'rejected' },
    {
      key: 'reserve',
      label: 'Reserve',
      done: plan.reservation?.status === 'reserved',
      failed: plan.reservation?.status === 'rejected',
    },
    {
      key: 'authorize',
      label: 'Authorize',
      done: plan.authorization?.decision === 'authorized',
      failed: plan.authorization?.decision === 'denied',
    },
    { key: 'dispatch', label: 'Dispatch', done: Boolean(plan.dispatch?.length), failed: false },
    {
      key: 'execute',
      label: 'Execute',
      done: Boolean(plan.reports?.length) || plan.status === 'verified',
      failed: plan.status === 'failed',
    },
  ];
  const activeIndex = steps.findIndex((step) => !step.done);
  return (
    <ol className="stepper">
      {steps.map((step, index) => (
        <li
          key={step.key}
          className={`${step.done ? 'done' : ''} ${step.failed ? 'failed' : ''} ${index === activeIndex ? 'active' : ''}`}
        >
          <span className="step-dot">
            {step.done ? <Check size={12} /> : step.failed ? <X size={12} /> : index + 1}
          </span>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

function ActionCard({ action, snapshot }: { action: RecoveryAction; snapshot: NetworkSnapshot }) {
  const quantity =
    'qty' in action
      ? String(action.qty)
      : action.expectedService
          .map((e) => {
            const product = snapshot.requirements.find((r) => r.id === e.requirementId)?.productId;
            return e.qty + ' ' + (snapshot.products.find((p) => p.id === product)?.unit ?? 'units');
          })
          .join(' · ');
  const requirementById = new Map(snapshot.requirements.map((r) => [r.id, r]));
  const destinations = [
    ...new Set(
      action.expectedService.map(
        (entry) =>
          requirementById.get(entry.requirementId)?.locationId.replace(/^loc-/, '') ?? entry.requirementId.slice(-6),
      ),
    ),
  ];
  const riskTone = action.risk === 'high' ? 'bad' : action.risk === 'medium' ? 'warn' : 'good';
  return (
    <div className="action-card">
      <div className="action-top">
        <Chip tone={(skillTone[action.kind] ?? 'neutral') as 'brand' | 'good' | 'bad' | 'neutral' | 'info'}>
          {titleCase(action.kind)}
        </Chip>
        <span className="action-qty">{quantity}</span>
      </div>
      <p>{action.summary}</p>
      {action.kind === 'reallocate' ? (
        <div className="action-route">
          <span>{action.fromLocationId.replace(/^loc-/, '')}</span>
          <ArrowRight size={13} />
          <span>{action.toLocationId.replace(/^loc-/, '')}</span>
          <em>{Math.round(action.qty)} units</em>
        </div>
      ) : null}
      {action.kind === 'acquire' ? (
        <div className="action-route">
          <span>Draft only</span>
          <em>Buyer review required</em>
        </div>
      ) : null}
      <div className="action-meta">
        <Chip tone={riskTone as 'bad' | 'warn' | 'good'}>{titleCase(action.risk)} risk</Chip>
        <span>cost {action.cost}</span>
        <span>{destinations.join(', ') || '—'}</span>
        <span>{action.resourceClaims.length} claims</span>
        <span>{action.evidenceIds.length} evidence</span>
      </div>
    </div>
  );
}
