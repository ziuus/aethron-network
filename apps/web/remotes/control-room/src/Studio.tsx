import { Selection } from './selection';
import { useContext } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense } from 'react';
const Graph = lazy(() => import('./Graph'));
const Analysis = lazy(() => import('./Analysis'));
import { useState, useEffect, useRef } from 'react';
import type { NetworkSnapshot } from '@sc/contracts';
import Geo from './Geo';
import { utc, stock } from '@sc/ui';

export default function Studio({ snapshot, open }: { snapshot: NetworkSnapshot; open: (id: string) => void }) {
  const [paused, pause] = useState<NetworkSnapshot>(),
    s = paused ?? snapshot;
  const target = useContext(Selection);
  const [selected, select] = useState(target?.id ?? s.shipments[0]?.id ?? ''),
    [q, search] = useState(''),
    [pid, choose] = useState(''),
    [rid, demand] = useState(''),
    [panel, view] = useState<string>(target?.panel ?? 'Network');
  useEffect(() => {
    if (target) {
      focus(target.id);
      view(target.panel);
      search('');
    }
  }, [target]);
  const root = useRef<HTMLDivElement>(null);
  const [dark, theme] = useState(document.documentElement.dataset.mode === 'dark');
  useEffect(() => {
    const obs = new MutationObserver(() => theme(document.documentElement.dataset.mode === 'dark'));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    return () => obs.disconnect();
  }, []);
  const sh =
    s.shipments.find((x) => x.id === selected) ??
    s.shipments.find((x) => [x.destinationLocationId, x.originLocationId].includes(selected)) ??
    s.shipments[0];
  const candidates = s.plans
    .filter((p) => p.snapshotVersion === s.version)
    .sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended));
  const plan =
    candidates.find((p) => p.id === pid) ??
    (rid
      ? candidates.find((p) => p.expectedService.some((e) => e.requirementId === rid))
      : (candidates.find((p) => p.actions.some((a) => a.kind === 'reallocate' && a.fromLocationId === selected)) ??
        candidates[0]));
  const req =
    s.requirements.find((r) => r.id === rid) ??
    s.requirements.find((r) => r.id === plan?.expectedService[0]?.requirementId) ??
    s.requirements[0];
  function focus(id: string) {
    select(id);
    choose('');
    demand('');
  }
  const site = s.locations.find((l) => l.id === selected);
  const entities = [
    ...s.shipments.map((x) => ({ id: x.id, label: x.vehicleId + ' · ' + x.id })),
    ...s.locations.map((l) => ({ id: l.id, label: l.name })),
  ].filter((x) => (x.label + x.id).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="studio" ref={root}>
      <div className="tools studio-status" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>{panel}</h2>
        <div className="tools">
          <small>
            {paused ? 'Paused' : 'Updating'} · {utc(s.now)} UTC · v{s.version}
          </small>
          <button onClick={() => pause(paused ? undefined : snapshot)}>{paused ? 'Resume' : 'Pause updates'}</button>
          {document.fullscreenEnabled && (
            <button
              onClick={() =>
                document.fullscreenElement ? document.exitFullscreen() : root.current?.requestFullscreen()
              }
            >
              Full screen
            </button>
          )}
        </div>
      </div>
      <div className="tools views">
        {['Network', 'Temperature', 'Incidents', 'Graph', 'Flow', 'Compare', 'Stock', 'Timeline'].map((t) => (
          <button key={t} aria-pressed={panel === t} onClick={() => view(t)}>
            {/* Animate UI MotionHighlight, child mode (animate-ui.LICENSE) */}
            <AnimatePresence initial={false}>
              {panel === t && (
                <motion.i
                  data-slot="motion-highlight"
                  layoutId="active-view"
                  transition={{ type: 'spring', stiffness: 350, damping: 35 }}
                />
              )}
            </AnimatePresence>
            {t}
          </button>
        ))}
      </div>
      <div className="split">
        <section className="surface">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={panel}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: 10 }}
            >
              {panel === 'Incidents' && (
            <>
              <h3>Incident queue</h3>
              {!s.incidents.length && <p>No recorded incidents</p>}
              {s.incidents.map((x) => (
                <div key={x.id} style={{ padding: '14px 0', borderBottom: '1px solid var(--borderSoft)' }}>
                  <strong>
                    {x.severity} · {x.kind.replaceAll('_', ' ')}
                  </strong>
                  <p>{x.summary}</p>
                  <small>
                    {utc(x.detectedAt)} UTC ·{' '}
                    {Math.max(0, Math.floor((Date.parse(s.now) - Date.parse(x.detectedAt)) / 60000))} min · {x.status}
                  </small>
                  <div className="tools">
                    {x.shipmentId && (
                      <button
                        onClick={() => {
                          focus(x.shipmentId!);
                          view('Network');
                        }}
                      >
                        {x.shipmentId} ↗
                      </button>
                    )}
                    {x.affectedRequirementIds.map((id) => (
                      <button
                        key={id}
                        onClick={() => {
                          demand(id);
                          choose(
                            candidates.find(
                              (p) => p.incidentId === x.id && p.expectedService.some((e) => e.requirementId === id),
                            )?.id ?? '',
                          );
                          view('Compare');
                        }}
                      >
                        {id} →
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </>
          )}
          {panel === 'Graph' && req && (
            <Suspense fallback={<p>Loading graph…</p>}>
              <Graph {...{ s, req, plan }} />
            </Suspense>
          )}
          {!['Network', 'Graph', 'Incidents'].includes(panel) && req && (
            <Suspense fallback={<p>Loading analysis…</p>}>
              <Analysis
                key={panel}
                {...{ s, sh, req, plan, panel, dark, focus }}
                pick={(id) => {
                  choose(id);
                  view('Graph');
                }}
              />
            </Suspense>
          )}
              {panel === 'Network' && <Geo s={s} sh={sh} plan={plan} selected={selected} select={focus} dark={dark} />}
            </motion.div>
          </AnimatePresence>
        </section>
        <aside className="surface">
          {site && (
            <div className="site">
              <h3>{site.name}</h3>
              <p>{site.capacityKg.toLocaleString()} kg capacity</p>
              {stock(s)
                .filter((h) => h.locationId === site.id)
                .map((h) => (
                  <p key={h.batchId}>
                    {h.product} · {h.donor} transferable
                  </p>
                ))}
            </div>
          )}
          <h3>
            {sh?.vehicleId ?? 'Facilities'} · {sh?.qualityHold ? 'Quality hold' : sh?.status.replaceAll('_', ' ')}
          </h3>
          {sh && (
            <p>
              {sh.originLocationId} → {sh.destinationLocationId}
              <br />
              {sh.temperatureC ?? '—'} °C · ETA {utc(sh.etaAt)} UTC
            </p>
          )}
          <input
            style={{ width: '100%' }}
            aria-label="Find entity"
            placeholder="Find a vehicle or site"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {entities.map((x) => (
            <button key={x.id} className="item" aria-pressed={selected === x.id} onClick={() => focus(x.id)}>
              {x.label}
            </button>
          ))}
          {!entities.length && <p>No results</p>}
          {req && (
            <select
              aria-label="Requirement"
              className="item"
              value={req.id}
              onChange={(e) => {
                const id = e.target.value;
                demand(id);
                choose(candidates.find((p) => p.expectedService.some((v) => v.requirementId === id))?.id ?? '');
              }}
            >
              {s.requirements.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.customer} · {r.productId}
                </option>
              ))}
            </select>
          )}
          {plan && (
            <>
              <select
                aria-label="Alternative"
                className="item"
                value={plan.id}
                onChange={(e) => {
                  choose(e.target.value);
                  demand('');
                }}
              >
                {candidates.map((p, i) => (
                  <option key={p.id} value={p.id}>
                    {i + 1} · {p.actions[0]?.kind} · {p.status}
                  </option>
                ))}
              </select>
              {!paused && (
                <button className="item" onClick={() => open(plan.id)}>
                  Review plan →
                </button>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
