import { Topology } from './Topology';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { recommended, nextPlanAction, clockTime, createHttpClient, titleCase } from '@sc/ui';
import type { PlanAction } from '@sc/ui';
import { AlertTriangle, ArrowRight, Check, ChevronRight, FileCheck2, GitBranch, ShieldCheck, X } from 'lucide-react';

interface Session {
  token: string;
  user: { permissions: readonly string[]; name: string; role: string };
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
  const [selectedId, setSelectedId] = useState<string>();
  const client = useMemo(() => createHttpClient(apiBase, () => session?.token), [apiBase, session?.token]);

  const refresh = useCallback(async () => {
    if (!session || session.user.role === 'driver') return;
    try {
      setSnapshot(await client.snapshot());
      setMessage(undefined);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Snapshot failed');
    }
  }, [client, session]);

  useEffect(() => {
    void refresh();
    if (!session || session.user.role === 'driver') return;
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

  if (session?.user.role === 'driver') return <a href="?remote=control-room">My delivery</a>;
  if (!session) {
    return (
      <div className="assurance-auth">
        <div className="card assurance-auth-card">
          <span className="assurance-kicker">
            <ShieldCheck size={14} /> Independent assurance
          </span>
          <h1>Authenticate first</h1>
          <p>
            This microfrontend verifies plans against the authoritative ledger. Sign in through the control room, then
            reopen assurance — the session token is shared at the shell boundary, never copied into the remote bundle.
          </p>
          <button
            className="primary-button"
            type="button"
            onClick={() => (window.location.search = '?remote=control-room')}
          >
            Open control room <ArrowRight size={15} />
          </button>
        </div>
      </div>
    );
  }

  const plans =
    snapshot?.plans
      .filter((p) => p.snapshotVersion === snapshot.version)
      .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended)) ?? [];
  const validated = plans.filter((p) => p.validation);
  const passRate = validated.length ? validated.filter((p) => p.validation?.passed).length / validated.length : 1;
  const gateFailures = plans.reduce((sum, p) => sum + (p.validation?.gates.filter((g) => !g.passed).length ?? 0), 0);
  const selected = plans.find((p) => p.id === selectedId) ?? plans.find((p) => p.recommended) ?? plans[0];

  return (
    <div className="assurance-shell">
      <header className="assurance-top">
        <div className="assurance-brand">
          <span className="assurance-mark" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          <div>
            <b>Sentinel</b>
            <span>Assurance · {snapshot?.mode==='live'?'Live Operations':snapshot?'Simulation':'Connecting'}</span>
          </div>
        </div>
        <div className="assurance-actions">
          <span className="chip chip-neutral">
            <ShieldCheck size={12} /> {session.user.role}
          </span>
          <span className="chip chip-neutral">{plans.length} plans</span>
          <button
            className="mini-button"
            type="button"
            onClick={() => {
              const mode = dark ? 'light' : 'dark';
              document.documentElement.dataset.mode = mode;
              localStorage.setItem('sentinel.mode', mode);
              setDark(!dark);
            }}
          >
            {dark ? 'Light theme' : 'Dark theme'}
          </button>
          <button
            className="mini-button"
            type="button"
            onClick={() => (window.location.search = '?remote=control-room')}
          >
            Control room
          </button>
        </div>
      </header>

      <main className="screen assurance-screen">
        <div className="screen-head">
          <div>
            <h1 className="assurance-title">Independent assurance</h1>
            <p className="lede">
              Validation against the authoritative ledger, with the exact gates and evidence behind every dispatch
              decision.
            </p>
          </div>
          {snapshot ? (
            <div className="screen-tools">
              <span className="chip chip-neutral">Snapshot v{snapshot.version}</span>
              <span className="chip chip-brand">
                <GitBranch size={12} /> {clockTime(snapshot.now)} UTC
              </span>
            </div>
          ) : null}
        </div>

        <div className="stat-row">
          <div className="stat tone-neutral">
            <div className="stat-label">
              <FileCheck2 size={14} /> Checked plans
            </div>
            <div className="stat-value">{validated.length}</div>
            <div className="stat-hint">{plans.length} candidates in this revision</div>
          </div>
          <div className={`stat tone-${passRate === 1 ? 'good' : 'warn'}`}>
            <div className="stat-label">
              <ShieldCheck size={14} /> Validator pass rate
            </div>
            <div className="stat-value">
              {validated.length ? Math.round(passRate * 100) : '—'}
              <small>%</small>
            </div>
            <div className="stat-hint">
              {validated.filter((p) => p.validation?.passed).length} of {validated.length} passed
            </div>
          </div>
          <div className={`stat tone-${gateFailures ? 'bad' : 'good'}`}>
            <div className="stat-label">
              <AlertTriangle size={14} /> Open gate failures
            </div>
            <div className="stat-value">{gateFailures}</div>
            <div className="stat-hint">Across the current snapshot</div>
          </div>
          <div className="stat tone-brand">
            <div className="stat-label">
              <ArrowRight size={14} /> Dispatch intents
            </div>
            <div className="stat-value">{plans.reduce((sum, p) => sum + (p.dispatch?.length ?? 0), 0)}</div>
            <div className="stat-hint">{snapshot?.mode==='live'?'Physical adapter unavailable':'Simulated external sends'}</div>
          </div>
        </div>

        {message ? (
          <div className="assurance-message" role="status">
            {message}
          </div>
        ) : null}

        <div className="recovery-layout">
          <section className="card plan-list">
            <header className="card-head">
              <div>
                <h3>Validation queue</h3>
                <p className="card-meta">{plans.length} options · recommended first</p>
              </div>
            </header>
            {!snapshot ? <p className="empty">Loading the authoritative snapshot…</p> : null}
            <ul>
              {plans.slice(0, 7).map((plan) => {
                const outline = plan.actions[0]?.kind ?? 'review';
                const acquisition = plan.actions.some((action) => action.kind === 'acquire');
                return (
                  <li key={plan.id}>
                    <button
                      type="button"
                      className={`plan-row ${selected?.id === plan.id ? 'on' : ''}`}
                      onClick={() => setSelectedId(plan.id)}
                    >
                      <span
                        className={`plan-icon ${acquisition ? 'brand' : plan.validation?.passed ? 'good' : 'neutral'}`}
                      >
                        {acquisition ? 'D' : recommended(plan, snapshot?.version ?? -1) ? 'R' : 'P'}
                      </span>
                      <span className="plan-row-main">
                        <span className="plan-row-top">
                          <b>{titleCase(outline)}</b>
                          <span
                            className={`chip ${
                              acquisition
                                ? 'chip-brand'
                                : plan.validation?.passed
                                  ? 'chip-good'
                                  : plan.status === 'rejected'
                                    ? 'chip-bad'
                                    : 'chip-neutral'
                            }`}
                          >
                            {acquisition ? 'Draft' : titleCase(plan.status)}
                          </span>
                        </span>
                        <span className="plan-row-sub">
                          {plan.expectedService
                            .map((entry) => {
                              const req = snapshot?.requirements.find((r) => r.id === entry.requirementId);
                              const product = snapshot?.products.find((p) => p.id === req?.productId);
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
            {!plans.length && snapshot ? <p className="empty">No candidate plans in this revision.</p> : null}
          </section>

          {selected && snapshot ? (
            <AssuranceDetail
              permissions={session.user.permissions ?? []}
              plan={selected}
              snapshot={snapshot}
              busy={busyPlanId === selected.id}
              onAct={act}
            />
          ) : (
            <section className="card">
              <p className="empty">Select a plan to inspect its gates and evidence.</p>
            </section>
          )}
        </div>

        <section className="assurance-topology" aria-label="Distributed service path">
          <Topology base={apiBase} token={session.token} />
        </section>
      </main>
    </div>
  );
}

function AssuranceDetail({
  permissions,
  plan,
  snapshot,
  busy,
  onAct,
}: {
  plan: RecoveryPlan;
  permissions: readonly string[];
  snapshot: NetworkSnapshot;
  busy: boolean;
  onAct: (planId: string, action: PlanAction) => void;
}) {
  const next = nextPlanAction(plan, snapshot.version, permissions);
  const stale = plan.snapshotVersion !== snapshot.version;
  const rejected = plan.validation?.gates.filter((item) => !item.passed) ?? [];

  return (
    <div className="plan-detail">
      <section className={`card plan-hero ${recommended(plan, snapshot?.version ?? -1) ? 'recommended' : ''}`}>
        <header className="card-head">
          <div>
            <h3 className="hero-title">
              {recommended(plan, snapshot?.version ?? -1) ? <span className="chip chip-brand">Recommended</span> : null}
              {titleCase(plan.status)}
            </h3>
            <p className="card-meta">
              {plan.id} · evidence cut {clockTime(plan.evidenceCut)}
            </p>
          </div>
          {stale ? <span className="chip chip-neutral">Earlier revision</span> : null}
        </header>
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
        <ol className="stepper">
          {(['validate', 'reserve', 'authorize', 'dispatch', 'execute'] as const).map((action, index) => {
            const done =
              action === 'validate'
                ? !!plan.validation?.passed
                : action === 'reserve'
                  ? plan.reservation?.status === 'reserved'
                  : action === 'authorize'
                    ? plan.authorization?.decision === 'authorized'
                    : action === 'dispatch'
                      ? !!plan.dispatch?.length
                      : ['executed', 'verified', 'closed'].includes(plan.status);
            const active = next === action;
            return (
              <li key={action} className={done ? 'done' : active ? 'active' : ''}>
                <span className="step-dot">{done ? <Check size={11} /> : index + 1}</span>
                {titleCase(action)}
              </li>
            );
          })}
        </ol>
        <div className="gate-action">
          {stale ? (
            <p className="note">This plan belongs to an earlier snapshot. Replan before acting.</p>
          ) : next ? (
            <button className="primary-button" type="button" disabled={busy} onClick={() => onAct(plan.id, next)}>
              {busy ? 'Working…' : titleCase(next)} <ArrowRight size={15} />
            </button>
          ) : (
            <p className="note">No action available for this role and plan state.</p>
          )}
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
      </section>

      <div className="plan-cols">
        <section className="card">
          <header className="card-head">
            <div>
              <h3>Typed actions</h3>
              <p className="card-meta">{plan.actions.length} composable skills</p>
            </div>
          </header>
          {plan.actions.map((action) => (
            <div key={action.id} className="action-card">
              <div className="action-top">
                <span className="chip chip-neutral">{titleCase(action.kind)}</span>
                {'qty' in action ? <span className="action-qty">{Math.round(action.qty)}</span> : null}
              </div>
              <p>{action.summary}</p>
              <div className="action-meta">
                <span className="chip chip-neutral">{titleCase(action.authorityRole)}</span>
                <span>{action.evidenceIds.length} evidence</span>
                <span>{action.resourceClaims.length} claims</span>
              </div>
            </div>
          ))}
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h3>Expected service</h3>
              <p className="card-meta">What this plan claims to protect</p>
            </div>
          </header>
          <ul className="service-list">
            {plan.expectedService.map((entry) => {
              const requirement = snapshot.requirements.find((r) => r.id === entry.requirementId);
              const product = snapshot.products.find((p) => p.id === requirement?.productId);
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
            <span className="chip chip-neutral">Temporal · {plan.coverage.temporal.replace(/_/g, ' ')}</span>
            <span className="chip chip-neutral">Spatial · {plan.coverage.spatial.replace(/_/g, ' ')}</span>
            <span className="chip chip-neutral">Evidence · {plan.coverage.evidence}</span>
            <span className="chip chip-neutral">Authority · {plan.coverage.authority.replace(/_/g, ' ')}</span>
          </div>
          {plan.reports?.map((report) => (
            <div key={report.actionId} className="report">
              <Check size={13} /> {Math.round(report.verifiedQty)} verified · {titleCase(report.outcome)} ·{' '}
              {clockTime(report.at)}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
