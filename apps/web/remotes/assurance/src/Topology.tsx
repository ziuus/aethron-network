import { useEffect, useState } from 'react';
type Observation = {
  mode?: 'live' | 'simulation';
  store: string;
  metrics: Record<string, number>;
  hits: number;
  misses: number;
  cache: string;
  cdc: string;
  lag?: number;
  archive: boolean;
  clients: number;
  recent: { type: string; version: number; received: string }[];
  integrations?: {
    telemetryGateway: 'configured' | 'unconfigured';
    dispatchAdapter: 'simulated' | 'unavailable';
    receiptAdapter: 'simulated' | 'unavailable';
  };
};
export function Topology({ base, token }: { base: string; token: string }) {
  const [data, set] = useState<Observation>(),
    [selected, select] = useState('API'),
    [failed, fail] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    const poll = async () => {
      try {
        const res = await fetch(base + '/api/observations', {
          headers: { authorization: 'Bearer ' + token },
          signal: abort.signal,
        });
        if (!res.ok) throw Error();
        set(await res.json());
        fail(false);
      } catch {
        if (!abort.signal.aborted) fail(true);
      }
    };
    void poll();
    const interval = setInterval(poll, 5000);
    return () => {
      abort.abort();
      clearInterval(interval);
    };
  }, [base, token]);
  if (failed || !data)
    return (
      <div className="studio topology-fallback">
        <div className="surface topology">
          <h3>Service path</h3>
          <p>{failed ? 'Metrics endpoint unavailable in this session.' : 'Reading service metrics…'}</p>
          <small>
            {failed
              ? 'The ledger snapshot above remains authoritative. Live cache, CDC and projection telemetry is labelled unavailable rather than inferred.'
              : 'Polling the authoritative service every five seconds.'}
          </small>
        </div>
      </div>
    );
  const m = data.metrics,
    stream = data.cdc === 'debezium';
  const path = stream ? ['API', 'Ledger', 'Debezium', 'Redpanda', 'BFF'] : ['API', 'Ledger', 'BFF'];
  const nodes: Record<string, string> = {
    API: 'Ledger v' + m.sc_snapshot_version + ' · ' + m.sc_dispatch_intents_total + ' dispatch intents',
    Planner: m.sc_cycles_total + ' cycles · ' + (m.sc_planning_last_seconds * 1000).toFixed(2) + ' ms last cycle',
    Ledger: data.store,
    Debezium: stream ? 'Outbox connector configured' : 'Disabled in this session',
    Redpanda: stream ? 'Last observed lag · ' + (data.lag ?? 'unavailable') : 'Disabled in this session',
    BFF: data.hits + ' hits · ' + data.misses + ' misses since startup',
    Cache: data.cache,
    MongoDB: data.archive ? 'Event archive configured' : 'Archive disabled',
    WebSocket: data.clients + ' connected clients',
    Telemetry: data.integrations?.telemetryGateway === 'configured' ? 'Gateway enabled' : 'Gateway unconfigured',
    Dispatch: data.integrations?.dispatchAdapter === 'simulated' ? 'Simulated sandbox adapter' : 'Physical adapter unavailable',
    Receipts: data.integrations?.receiptAdapter === 'simulated' ? 'Simulated receipt adapter' : 'Physical adapter unavailable',
  };
  return (
    <div className="studio" style={{ height: 'auto', padding: 0 }}>
      <div className="surface topology">
        <h3>Service path</h3>
        <div className="tools">
          {path.map((name, i) => (
            <span key={name}>
              {i > 0 && (
                <svg width="44" height="18" viewBox="0 0 44 18" aria-hidden>
                  <path d="M0 9H42l-5 -4m5 4l-5 4" stroke="var(--muted)" fill="none" />
                </svg>
              )}
              <button aria-pressed={selected === name} onClick={() => select(name)}>
                {name === 'Ledger' ? data.store : name}
              </button>
            </span>
          ))}
        </div>
        <div className="tools">
          {['Planner', 'Cache', ...(data.archive ? ['MongoDB'] : []), 'WebSocket', 'Telemetry', 'Dispatch', 'Receipts'].map((name) => (
            <button key={name} aria-pressed={selected === name} onClick={() => select(name)}>
              {name === 'Cache' ? data.cache : name}
            </button>
          ))}
          {!stream && <small>CDC disabled</small>}
        </div>
        <p style={{ marginTop: 12 }}>
          {selected} · {nodes[selected]}
        </p>
        <details>
          <summary>Recent events · {data.recent.length}</summary>
          {data.recent.map((e) => (
            <div key={e.received + e.version + e.type}>
              {e.received.slice(11, 23)} UTC · {e.type} · v{e.version}
            </div>
          ))}
        </details>
      </div>
    </div>
  );
}
