import { useState, type ReactNode } from 'react';
import { clockTime, titleCase } from '@sc/ui';
import {
  Activity,
  AlertTriangle,
  FlaskConical,
  RotateCcw,
  Snowflake,
  TimerReset,
  TrendingDown,
  Truck,
} from 'lucide-react';
import type { DemoResult } from '@sc/ui';
import { Card, Chip, Empty, Meter, PageHead, Stat } from './parts';
import type { ScreenContext } from '@sc/ui';

const stageLabel: Record<string, string> = {
  initial: 'Original plan',
  backup: 'With backup',
  short: 'Without reserve',
};

export function DemoScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [stage, setStage] = useState('initial');
  const [busy, setBusy] = useState(false);
  const [replace,setReplace]=useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<DemoResult['results']>();
  const [audit, setAudit] = useState<Awaited<ReturnType<ScreenContext['client']['audit']>>['entries']>([]);

  async function run(name: string) {
    setReplace(false);setConfirm(false);
    setBusy(true);
    setMessage('');
    try {
      if (name === 'audit') {
        const { entries } = await ctx.client.audit();
        setAudit(entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12));
        if (!entries.length) setMessage('No recorded actions yet.');
        return;
      }
      const result = await ctx.client.scenario(name);
      setResults(result.results);
      setStage('initial');
      setAudit([]);
      if (!result.results) {
        setMessage(
          result.now&&!result.reset? 'Sandbox updated · '+clockTime(result.now)+' UTC':result.reset
            ? 'Demo reset. Baseline restored.'
            : result.accepted
              ? 'Readings received. Review alerts and recovery.'
              : 'Already received. No duplicate readings added.',
        );
      }
      await ctx.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not run demo');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen">
      <PageHead
        title="Scenario lab"
        aside={
          <Chip tone="brand" dot>
            Simulation · v{s.version}
          </Chip>
        }
      />

      <div className="sandbox-clock">
        <TimerReset size={19}/><strong>{clockTime(s.now)} UTC</strong>
        <span>
          {s.simulationRunning
            ? `Running (${s.simulationSpeed ?? 1}×) · +${(s.simulationSpeed ?? 1) * 15} min tick`
            : `Paused (${s.simulationSpeed ?? 1}×)`}
        </span>
        {s.simulationRunning?<button disabled={busy} onClick={()=>run('pause')}>Pause</button>:<button disabled={busy} onClick={()=>run(s.version>2?'resume':'start')}>{s.version>2?'Resume':'Start simulation'}</button>}
        <button disabled={busy} onClick={()=>run('advance')}>+{(s.simulationSpeed ?? 1) * 15} min</button>
        <div className="speed-pills" role="group" aria-label="Simulation speed">
          {([1, 2, 5] as const).map((spd) => (
            <button
              key={spd}
              type="button"
              disabled={busy}
              aria-pressed={(s.simulationSpeed ?? 1) === spd}
              onClick={() => run(`speed-${spd}`)}
            >
              {spd}×
            </button>
          ))}
        </div>
      </div>
      <div className="stat-row">
        <Stat
          label="Snapshot version"
          value={`v${s.version}`}
          hint={clockTime(s.now)}
          icon={<FlaskConical size={14} />}
        />
        <Stat
          label="Shipments"
          value={s.shipments.length}
          hint={`${s.shipments.filter((item) => item.status === 'in_transit').length} in transit`}
        />
        <Stat
          label="Open incidents"
          value={s.incidents.filter((item) => item.status === 'open').length}
          hint="Injected faults surface here"
          tone="warn"
        />
        <Stat
          label="Candidate plans"
          value={s.plans.filter((plan) => plan.snapshotVersion === s.version).length}
          hint="Current revision"
          tone="brand"
        />
      </div>

      <div className="demo-grid">
        <Card
          title="Disruptions"
          meta="Reefers, GPS and dispatch telemetry"
          action={<Chip tone="neutral">Ingest path</Chip>}
        >
          <div className="scenario-grid">
            <Scenario icon={<Activity size={18}/>} title="Normal operations" text="Restore nominal Kerala routes and green cold-chain baselines." onRun={()=>run('normal')} busy={busy} tone="neutral"/>
            <Scenario icon={<FlaskConical size={18}/>} title={replace?'Confirm replacement':'Hospital disruption'} text="Replace sandbox with the compound case. Review plans in Recovery." onRun={()=>replace?run('hospital'):setReplace(true)} busy={busy} tone="brand"/>
            <Scenario icon={<TimerReset size={18}/>} title="Shipment delay" text="Push an active ETA past deadline." onRun={()=>run('delay')} busy={busy} tone="warn"/>
            <Scenario icon={<TrendingDown size={18}/>} title="Stock shortage" text="Block uncommitted stock." onRun={()=>run('shortage')} busy={busy} tone="warn"/>
            <Scenario icon={<TrendingDown size={18}/>} title="Demand surge" text="Raise critical regional hospital demand across Kerala." onRun={()=>run('surge')} busy={busy} tone="warn"/>
            <Scenario icon={<Truck size={18}/>} title="Vehicle breakdown" text="Withdraw transport fleet capacity." onRun={()=>run('failure')} busy={busy} tone="bad"/>
            <Scenario
              icon={<Snowflake size={18} />}
              title="Temperature rise"
              text="Simulate a cold-chain breach."
              onRun={() => run('cold')}
              busy={busy}
              tone="bad"
            />
            <Scenario
              icon={<TimerReset size={18} />}
              title="Stationary GPS"
              text="Simulate a stopped vehicle."
              onRun={() => run('stall')}
              busy={busy}
              tone="warn"
            />
            <Scenario
              icon={<AlertTriangle size={18} />}
              title="Partial / infeasible demand"
              text="Surge clinic demand beyond stock ceiling and hold original cargo."
              onRun={() => run('infeasible')}
              busy={busy}
              tone="bad"
            />
            <Scenario
              icon={<Truck size={18} />}
              title="Compound recovery"
              text="Isolated comparison · does not change the ledger."
              onRun={() => run('compound')}
              busy={busy}
              tone="brand"
            />
            <Scenario
              icon={<RotateCcw size={18} />}
              title={confirm ? 'Confirm reset' : 'Reset demo'}
              text={
                confirm
                  ? 'Clears the simulation ledger. Audit history stays available.'
                  : `Restore the baseline snapshot${s.demoReset ? '' : ' (unavailable on this dataset)'}.`
              }
              onRun={() => (confirm ? run('reset') : setConfirm(true))}
              busy={busy}
              tone="neutral"
              disabled={!s.demoReset}
            />
          </div>
          {message ? <p className="demo-message">{message}</p> : null}
        </Card>

        <Card title="Compound outcome" meta="Isolated comparison · 500 doses">
          {results?.length ? (
            <>
              <div className="stage-tabs">
                {results.map((result) => (
                  <button
                    key={result.stage}
                    type="button"
                    className={result.stage === stage ? 'on' : ''}
                    onClick={() => setStage(result.stage)}
                  >
                    {stageLabel[result.stage] ?? result.stage}
                  </button>
                ))}
              </div>
              {results
                .filter((result) => result.stage === stage)
                .map((result) => (
                  <div key={result.stage} className="stage-result">
                    <div className="stage-nums">
                      <div>
                        <span>Verified</span>
                        <b className="good">{result.verified}</b>
                      </div>
                      <div>
                        <span>Outstanding</span>
                        <b className={result.outstanding ? 'bad' : ''}>{result.outstanding}</b>
                      </div>
                      <div>
                        <span>Held cargo</span>
                        <b>{result.held ? 'Yes' : 'No'}</b>
                      </div>
                    </div>
                    <Meter value={result.verified / Math.max(1, result.verified + result.outstanding)} height={10} />
                    <ul className="transfer-list">
                      {result.transfers.map(([id, qty, at]) => (
                        <li key={id}>
                          <span>{id}</span>
                          <b>{qty} doses</b>
                          <span>{at.slice(11, 16)} UTC</span>
                        </li>
                      ))}
                    </ul>
                    <div className="stage-flags">
                      <Chip tone={result.held ? 'warn' : 'neutral'} dot>
                        {result.held ? 'Original shipment held' : 'Cargo checked'}
                      </Chip>
                      <Chip tone={result.donorsProtected ? 'good' : 'bad'} dot>
                        {result.donorsProtected ? 'Donor demand protected' : 'Donor shortage'}
                      </Chip>
                    </div>
                  </div>
                ))}
            </>
          ) : (
            <Empty>Run the compound scenario to compare original, backup and no-reserve outcomes.</Empty>
          )}
        </Card>

        <Card
          title="Recent activity"
          meta="Audit trail of simulated commands"
          action={
            <button className="mini-button" type="button" disabled={busy} onClick={() => run('audit')}>
              <Activity size={13} /> Refresh
            </button>
          }
        >
          {audit.length ? (
            <ul className="audit-list">
              {audit.map((entry, index) => (
                <li key={`${entry.at}-${index}`}>
                  <span className={`audit-dot ${index === 0 ? 'live' : ''}`} />
                  <div>
                    <strong>{titleCase(entry.action.replace(/[._]/g, ' '))}</strong>
                    <span>
                      {entry.actor} · {entry.subject}
                    </span>
                  </div>
                  <time>{clockTime(entry.at)}</time>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Request recent activity to read the audit trail.</Empty>
          )}
        </Card>

        <Card title="What the lab proves" meta="Evidence, not narrative">
          <ul className="proof-list">
            <li>
              <AlertTriangle size={15} />
              <div>
                <strong>Faults are detected, not scripted</strong>
                <span>Telemetry enters through the same ingestion path as production.</span>
              </div>
            </li>
            <li>
              <TrendingDown size={15} />
              <div>
                <strong>Held cargo earns nothing</strong>
                <span>Physical arrival alone never becomes verified service.</span>
              </div>
            </li>
            <li>
              <Truck size={15} />
              <div>
                <strong>Donor floors stay protected</strong>
                <span>Reallocation cannot strip a donor requirement below its floor.</span>
              </div>
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Scenario({
  icon,
  title,
  text,
  onRun,
  busy,
  tone,
  disabled,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  onRun: () => void;
  busy: boolean;
  tone: 'bad' | 'warn' | 'brand' | 'neutral';
  disabled?: boolean;
}) {
  return (
    <div className={`scenario tone-${tone}`}>
      <div className="scenario-icon">{icon}</div>
      <div>
        <strong>{title}</strong>
        <p>{text}</p>
      </div>
      <button className="mini-button" type="button" disabled={busy || disabled} onClick={onRun}>
        Run
      </button>
    </div>
  );
}
