import { useMemo, useState } from 'react';
import type { NetworkSnapshot, Requirement } from '@sc/contracts';
import { clockTime, relative, titleCase } from '@sc/ui';
import { ArrowRight, Clock3, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import {
  Card,
  Chip,
  Donut,
  Empty,
  Meter,
  PageHead,
  SearchField,
  Segmented,
  Stat,
  priorityTone,
  productTone,
} from './parts';
import type { ScreenContext } from '@sc/ui';

const priorityRank: Record<string, number> = { life_safety: 0, critical: 1, essential: 2, standard: 3 };

type PriorityFilter = 'all' | 'life_safety' | 'critical' | 'essential' | 'standard';
type StatusFilter = 'open' | 'all';

export function DemandScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [priority, setPriority] = useState<PriorityFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('open');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | undefined>();

  const location = (id: string) => s.locations.find((l) => l.id === id);
  const product = (id: string) => s.products.find((p) => p.id === id);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return s.requirements
      .filter((r) => (status === 'all' ? true : r.status === 'open' || r.status === 'partially_served'))
      .filter((r) => (priority === 'all' ? true : r.priority === priority))
      .filter((r) =>
        needle
          ? [
              r.id,
              r.customer,
              r.demandOwner,
              r.locationId,
              r.productId,
              location(r.locationId)?.name ?? '',
              product(r.productId)?.name ?? '',
              r.notes ?? '',
            ]
              .join(' ')
              .toLowerCase()
              .includes(needle)
          : true,
      )
      .sort(
        (a, b) =>
          Number(b.protected) - Number(a.protected) ||
          (priorityRank[a.priority] ?? 9) - (priorityRank[b.priority] ?? 9) ||
          Date.parse(a.latestAt) - Date.parse(b.latestAt),
      );
  }, [s.requirements, status, priority, query, s.locations, s.products]);

  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0];
  const open = s.requirements.filter((r) => r.status === 'open' || r.status === 'partially_served');
  const fulfilled = s.requirements.filter((r) => r.status !== 'cancelled' && r.servedQty >= r.qtyRequested).length;
  const active = s.requirements.filter((r) => r.status !== 'cancelled').length;
  const atRisk = open.filter((r) => (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0);
  const protectedOpen = open.filter((r) => r.protected);
  const coverage = selected?.qtyRequested ? selected.servedQty / selected.qtyRequested : 0;
  const unit = s.products.find((p) => p.id === selected?.productId)?.unit ?? 'units';

  return (
    <div className="screen">
      <PageHead
        title="Delivery commitments"
        aside={
          <Segmented
            label="Requirement status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'open', label: 'Open', count: open.length },
              { value: 'all', label: 'All', count: s.requirements.length },
            ]}
          />
        }
      />

      <div className="stat-row">
        <Stat
          label="Open requirements"
          value={open.length}
          hint={`${s.requirements.length} on the ledger`}
          icon={<Sparkles size={14} />}
        />
        <Stat label="Fully served on time" value={fulfilled} hint={`Of ${active} active or completed requirements`} />
        <Stat
          label="At deadline risk"
          value={atRisk.length}
          hint="Projected shortfall"
          tone={atRisk.length ? 'bad' : 'good'}
        />
        <Stat label="Protected" value={protectedOpen.length} hint="Protected commitments" />
      </div>

      <div className="demand-layout">
        <Card
          className="demand-list"
          title="Requirement ledger"
          meta={`${filtered.length} shown`}
          action={<SearchField value={query} onChange={setQuery} placeholder="Customer, product, site" />}
        >
          <div className="filters">
            <Segmented
              label="Priority"
              value={priority}
              onChange={setPriority}
              options={[
                { value: 'all', label: 'All' },
                { value: 'life_safety', label: 'Life safety' },
                { value: 'critical', label: 'Critical' },
                { value: 'essential', label: 'Essential' },
                { value: 'standard', label: 'Standard' },
              ]}
            />
          </div>
          {filtered.length === 0 ? (
            <Empty>No requirement matches this view.</Empty>
          ) : (
            <ul className="req-list">
              {filtered.map((r) => {
                const outlook = s.outlook?.[r.id];
                const verified = r.servedQty;
                const ratio = r.qtyRequested ? verified / r.qtyRequested : 0;
                const late = relative(r.latestAt, s.now);
                const overdue = Date.parse(r.latestAt) < Date.parse(s.now);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      className={`req ${selected?.id === r.id ? 'on' : ''} prio-${r.priority}`}
                      onClick={() => setSelectedId(r.id)}
                    >
                      <span className="req-rail" />
                      <div className="req-main">
                        <div className="req-top">
                          <strong>{r.customer}</strong>
                          <span className="req-id">{r.id}</span>
                          <Chip tone={priorityTone[r.priority]} dot>
                            {titleCase(r.priority)}
                          </Chip>
                          {r.protected ? (
                            <Chip tone="neutral">
                              <ShieldCheck size={11} /> Protected
                            </Chip>
                          ) : null}
                          {outlook && outlook.gapAtDeadline > 0 ? (
                            <Chip tone="bad">Gap {Math.round(outlook.gapAtDeadline)}</Chip>
                          ) : null}
                        </div>
                        <div className="req-sub">
                          <span className={`dot ${productTone(r.productId)}`} />
                          {product(r.productId)?.name ?? r.productId}
                          <span className="sep">·</span>
                          <MapPin size={12} />
                          {location(r.locationId)?.name ?? r.locationId}
                          <span className="sep">·</span>
                          <Clock3 size={12} />
                          {clockTime(r.latestAt)}
                          <em className={overdue ? 'late' : ''}>{late}</em>
                        </div>
                        <div className="req-bar">
                          <Meter value={ratio} height={6} label={`${Math.round(ratio * 100)} percent served`} />
                          <span className="req-qty">
                            <b>{Math.round(verified)}</b> / {Math.round(r.qtyRequested)}{' '}
                            {s.products.find((p) => p.id === r.productId)?.unit}
                          </span>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="demand-rail">
          {selected && (
            <Card title="Coverage" meta={selected.customer + ' · ' + selected.productId}>
              <div className="coverage">
                <Donut value={coverage} size={148} stroke={13}>
                  <strong>{Math.round(coverage * 100)}%</strong>
                  <span>on time</span>
                </Donut>
                <dl className="kv">
                  <div>
                    <dt>Requested</dt>
                    <dd>
                      {selected.qtyRequested} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Verified on time</dt>
                    <dd>
                      {selected.servedQty} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Projected gap</dt>
                    <dd>{s.outlook?.[selected.id] ? s.outlook[selected.id].gapAtDeadline + ' ' + unit : '—'}</dd>
                  </div>
                </dl>
              </div>
            </Card>
          )}
          <Card title="Priority mix" meta="Open requirements">
            <div className="mix">
              {(['life_safety', 'critical', 'essential', 'standard'] as const).map((key) => {
                const rows = open.filter((r) => r.priority === key);
                const share = open.length ? rows.length / open.length : 0;
                return (
                  <div key={key}>
                    <div className="mix-top">
                      <Chip tone={priorityTone[key]} dot>
                        {titleCase(key)}
                      </Chip>
                      <span>{rows.length}</span>
                    </div>
                    <Meter value={share} height={6} label={`${titleCase(key)} share`} />
                  </div>
                );
              })}
            </div>
          </Card>

          {selected ? <RequirementDetail ctx={ctx} requirement={selected} /> : null}
        </div>
      </div>
    </div>
  );
}

function RequirementDetail({ ctx, requirement }: { ctx: ScreenContext; requirement: Requirement }) {
  const s: NetworkSnapshot = ctx.snapshot;
  const product = s.products.find((p) => p.id === requirement.productId);
  const site = s.locations.find((l) => l.id === requirement.locationId);
  const outlook = s.outlook?.[requirement.id];
  const restocks = (s.restocks ?? []).filter((r) => r.requirementId === requirement.id);
  const outstanding = Math.max(0, requirement.qtyRequested - requirement.servedQty - requirement.lateServedQty);
  return (
    <Card className="req-detail" title={requirement.customer} meta={`${requirement.id} · ${requirement.demandOwner}`}>
      <div className="detail-grid">
        <div>
          <span>Product</span>
          <b>{product?.name ?? requirement.productId}</b>
        </div>
        <div>
          <span>Site</span>
          <b>{site?.name ?? requirement.locationId}</b>
        </div>
        <div>
          <span>Window opens</span>
          <b>{clockTime(requirement.earliestAt)}</b>
        </div>
        <div>
          <span>Window closes</span>
          <b>{clockTime(requirement.latestAt)}</b>
        </div>
        <div>
          <span>Outstanding</span>
          <b>
            {Math.round(outstanding)} {product?.unit}
          </b>
        </div>
        <div>
          <span>Projected gap</span>
          <b className={outlook && outlook.gapAtDeadline > 0 ? 'bad' : ''}>
            {outlook ? `${Math.round(outlook.gapAtDeadline)} ${product?.unit}` : '—'}
          </b>
        </div>
      </div>
      {requirement.notes ? <p className="note">{requirement.notes}</p> : null}
      {restocks.length ? (
        <div className="restock">
          <span className="mini-label">Restock options</span>
          {restocks.map((r) => (
            <div key={r.requirementId + r.source} className="restock-row">
              <span>{r.source}</span>
              <span>
                {Math.round(r.qty)} {product?.unit}
              </span>
              <span>{Math.round(r.km)} km</span>
            </div>
          ))}
        </div>
      ) : null}
      <button className="wide-button" type="button" onClick={() => ctx.openTab('plans')}>
        Open recovery workspace <ArrowRight size={15} />
      </button>
    </Card>
  );
}
