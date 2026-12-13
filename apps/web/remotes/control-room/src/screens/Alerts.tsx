import { useMemo, useState, type ReactNode } from 'react';
import type { Incident, NetworkSnapshot } from '@sc/contracts';
import { clockTime, relative, titleCase } from '@sc/ui';
import { BellRing, CheckCircle2, Clock3, FileSearch, ShieldAlert, Thermometer } from 'lucide-react';
import { Card, Chip, Empty, PageHead, Segmented, Stat, severityTone } from './parts';
import type { ScreenContext } from '@sc/ui';

const severityRank: Record<string, number> = { critical: 0, urgent: 1, warning: 2, info: 3 };
const kindIcon: Record<string, ReactNode> = {
  cold_excursion: <Thermometer size={15} />,
  delay: <Clock3 size={15} />,
  stockout_risk: <ShieldAlert size={15} />,
  invariant: <ShieldAlert size={15} />,
  evidence_gap: <FileSearch size={15} />,
  quality: <ShieldAlert size={15} />,
};

type Filter = 'active' | 'critical' | 'all';

export function AlertsScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [filter, setFilter] = useState<Filter>('active');
  const [selectedId, setSelectedId] = useState<string | undefined>();

  const incidents = useMemo(() => {
    const open = (incident: Incident) => incident.status === 'open' || incident.status === 'investigating';
    return s.incidents
      .filter((incident) =>
        filter === 'active' ? open(incident) : filter === 'critical' ? incident.severity === 'critical' : true,
      )
      .sort(
        (a, b) =>
          (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9) ||
          Date.parse(b.detectedAt) - Date.parse(a.detectedAt),
      );
  }, [s.incidents, filter]);

  const selected = incidents.find((incident) => incident.id === selectedId) ?? incidents[0];
  const open = s.incidents.filter((incident) => incident.status === 'open' || incident.status === 'investigating');
  const critical = s.incidents.filter(
    (incident) =>
      incident.severity === 'critical' && (incident.status === 'open' || incident.status === 'investigating'),
  );

  return (
    <div className="screen">
      <PageHead
        title="Incident queue"
        aside={
          <Segmented
            label="Incident filter"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'active', label: 'Active', count: open.length },
              { value: 'critical', label: 'Critical', count: critical.length },
              { value: 'all', label: 'All', count: s.incidents.length },
            ]}
          />
        }
      />

      <div className="stat-row">
        <Stat label="Open incidents" value={open.length} hint="Detected, not closed" icon={<BellRing size={14} />} />
        <Stat
          label="Critical"
          value={critical.length}
          hint="Supervisor review required"
          tone={critical.length ? 'bad' : 'good'}
        />
        <Stat
          label="Investigating"
          value={s.incidents.filter((incident) => incident.status === 'investigating').length}
          hint="Evidence collection in progress"
          tone="brand"
        />
        <Stat
          label="Resolved"
          value={
            s.incidents.filter((incident) => incident.status === 'resolved' || incident.status === 'closed_unverified')
              .length
          }
          hint="Closure is labelled, never implied"
          tone="good"
        />
      </div>

      <div className="alerts-layout">
        <Card
          className="alert-list"
          title="Incident queue"
          meta={`${incidents.length} in this view · newest critical first`}
        >
          {incidents.length === 0 ? <Empty>No incident in this view.</Empty> : null}
          <ul>
            {incidents.map((incident) => {
              const shipment = s.shipments.find((item) => item.id === incident.shipmentId);
              return (
                <li key={incident.id}>
                  <button
                    type="button"
                    className={`alert-row sev-${incident.severity} ${selected?.id === incident.id ? 'on' : ''}`}
                    onClick={() => setSelectedId(incident.id)}
                  >
                    <span className="alert-icon">{kindIcon[incident.kind] ?? <ShieldAlert size={15} />}</span>
                    <span className="alert-main">
                      <span className="alert-top">
                        <Chip tone={severityTone[incident.severity]} dot>
                          {titleCase(incident.severity)}
                        </Chip>
                        <Chip tone="neutral">{titleCase(incident.kind)}</Chip>
                        <span className="alert-id">{incident.id}</span>
                      </span>
                      <strong>{incident.summary}</strong>
                      <span className="alert-meta">
                        {clockTime(incident.detectedAt)}
                        <em>{relative(incident.detectedAt, s.now)}</em>
                        {shipment ? ` · ${shipment.id} ${shipment.vehicleId}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        {selected ? (
          <AlertDetail ctx={ctx} incident={selected} />
        ) : (
          <Card>
            <Empty>Select an incident.</Empty>
          </Card>
        )}
      </div>
    </div>
  );
}

function AlertDetail({ ctx, incident }: { ctx: ScreenContext; incident: Incident }) {
  const s: NetworkSnapshot = ctx.snapshot;
  const shipment = s.shipments.find((item) => item.id === incident.shipmentId);
  const location = s.locations.find((item) => item.id === incident.locationId);
  const product = s.products.find((item) => item.id === incident.productId);
  const evidence = incident.evidenceIds
    .map((id) => s.evidence.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const busy = ctx.busyIncidentId === incident.id;
  const canAck = incident.status === 'open'&&(incident.severity!=='critical'||['admin','supervisor'].includes(ctx.role));

  return (
    <div className="alert-rail">
      <Card className={`alert-detail-card sev-${incident.severity}`}>
        <div className="alert-detail-head">
          <div className="alert-big-icon">{kindIcon[incident.kind] ?? <ShieldAlert size={20} />}</div>
          <div>
            <Chip tone={severityTone[incident.severity]} dot>
              {titleCase(incident.severity)} · {titleCase(incident.cause)} cause
            </Chip>
            <h3>{incident.summary}</h3>
          </div>
        </div>
        <div className="detail-grid">
          <div>
            <span>Detected</span>
            <b>{clockTime(incident.detectedAt)}</b>
          </div>
          <div>
            <span>Status</span>
            <b>{titleCase(incident.status)}</b>
          </div>
          <div>
            <span>Closure label</span>
            <b>{titleCase(incident.closure)}</b>
          </div>
          <div>
            <span>Affected demand</span>
            <b>{incident.affectedRequirementIds.length || '—'}</b>
          </div>
          {shipment ? (
            <div>
              <span>Shipment</span>
              <b>
                {shipment.id} · {shipment.vehicleId}
              </b>
            </div>
          ) : null}
          {location ? (
            <div>
              <span>Site</span>
              <b>{location.name}</b>
            </div>
          ) : null}
          {product ? (
            <div>
              <span>Product</span>
              <b>{product.name}</b>
            </div>
          ) : null}
        </div>
        {incident.severity === 'critical' && (incident.status === 'open' || incident.status === 'investigating') ? (
          <p className="supervisor-note">
            <ShieldAlert size={14} /> Critical incidents require supervisor review.
          </p>
        ) : null}
        <div className="ack-row">
          <button
            className="primary-button"
            type="button"
            disabled={!canAck || busy}
            onClick={() => ctx.acknowledge(incident.id)}
          >
            <CheckCircle2 size={15} />{' '}
            {busy ? 'Acknowledging…' : canAck ? 'Acknowledge & investigate' : titleCase(incident.status)}
          </button>
          <button className="link-button" type="button" onClick={() => ctx.openTab('plans')}>
            View recovery plans
          </button>
        </div>
      </Card>

      <Card title="Evidence trail" meta={`${evidence.length} references · time-stamped`}>
        {evidence.length ? (
          <ul className="evidence-list">
            {evidence.map((item) => (
              <li key={item.id}>
                <span className="ev-kind">{titleCase(item.kind)}</span>
                <div>
                  <strong>{item.source}</strong>
                  <span>
                    {item.subjectType} · {item.subjectId}
                  </span>
                </div>
                <div className="ev-meta">
                  <span>{clockTime(item.effectiveAt)}</span>
                  <span>{Math.round(item.confidence * 100)}% confidence</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>Awaiting evidence.</Empty>
        )}
      </Card>

      <Card title="Affected demand" meta="Requirements this incident can cost">
        {incident.affectedRequirementIds.length ? (
          <ul className="service-list">
            {incident.affectedRequirementIds.map((id) => {
              const requirement = s.requirements.find((item) => item.id === id);
              return (
                <li key={id}>
                  <div>
                    <strong>{requirement?.customer ?? id}</strong>
                    <span>
                      {requirement?.productId} · {requirement?.locationId}
                    </span>
                  </div>
                  <b>{Math.round(requirement?.qtyRequested ?? 0)}</b>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>No requirement is bound to this incident.</Empty>
        )}
      </Card>
    </div>
  );
}
