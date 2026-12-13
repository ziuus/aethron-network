import { useMemo, useState } from 'react';
import type { AcquireAction } from '@sc/contracts';
import { clockTime, stock, titleCase } from '@sc/ui';
import { Boxes, MapPin, PackagePlus, ShoppingCart, ShieldAlert } from 'lucide-react';
import { Card, Chip, Empty, Meter, PageHead, Segmented, Stat, productTone } from './parts';
import type { ScreenContext } from '@sc/ui';

type View = 'stock' | 'replenishment' | 'transfers';

export function InventoryScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [view, setView] = useState<View>('stock');
  const [verifyingId, setVerifyingId] = useState('');
  const rows = stock(s);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = map.get(row.locationId) ?? [];
      list.push(row);
      map.set(row.locationId, list);
    }
    return [...map.entries()];
  }, [rows]);

  const blocked = rows.filter((row) => row.blocked > 0).length;
  const drafts = useMemo(() => {
    const map = new Map<string, AcquireAction>();
    for (const plan of s.plans.filter((p) => p.snapshotVersion === s.version)) {
      for (const action of plan.actions) {
        if (action.kind === 'acquire') map.set(action.id, action);
      }
    }
    return [...map.values()];
  }, [s.plans, s.version]);

  const warehouse = ctx.role === 'buyer';
  const transfers = s.plans
    .filter(
      (p) =>
        p.snapshotVersion === s.version &&
        p.validation?.passed &&
        ['reserved', 'authorized', 'dispatched'].includes(p.status),
    )
    .flatMap((p) => p.actions.flatMap((a) => (a.kind === 'reallocate' ? [{ plan: p, action: a }] : [])));
  const moving = s.shipments.filter((x) => ['in_transit', 'planned', 'delayed'].includes(x.status));
  const arrived = s.shipments.filter((x) => x.status === 'arrived');
  const arrivedPending = arrived.filter((x) => x.cargo.some((c) => c.verifiedQty < c.qty));
  const shortages = s.incidents.filter(
    (i) => i.kind === 'stockout_risk' && !['resolved', 'closed_unverified'].includes(i.status),
  );
  const canReceive = ctx.permissions.includes('draft:commit');
  const siteName = (id: string) => s.locations.find((l) => l.id === id)?.name ?? id;
  const verifyReceipt = async (shipmentId: string) => {
    setVerifyingId(shipmentId);
    try {
      const res = await ctx.client.receiveShipment(shipmentId);
      await ctx.refresh();
      ctx.notify(`Verified ${res.verifiedQty} units across ${res.requirementUpdates} requirement(s) for ${shipmentId}.`);
    } catch (error) {
      ctx.notify(error instanceof Error ? error.message : 'Receipt verification failed');
    } finally {
      setVerifyingId('');
    }
  };
  return (
    <div className="screen">
      <PageHead
        title="Stock by location"
        aside={
          <Segmented
            label="Inventory view"
            value={view}
            onChange={setView}
            options={[
              { value: 'stock', label: 'Stock', count: rows.length },
              { value: 'transfers', label: 'Transfers', count: transfers.length + moving.length + arrivedPending.length },
              { value: 'replenishment', label: 'Replenishment', count: (s.restocks?.length ?? 0) + drafts.length },
            ]}
          />
        }
      />

      <div className="stat-row">
        <Stat
          label="Stock lines"
          value={rows.length}
          hint={`Across ${grouped.length} sites`}
          icon={<Boxes size={14} />}
        />
        <Stat
          label="Available"
          value={rows.filter((r) => r.free > 0).length}
          hint="Lines with free stock"
          tone="good"
        />
        <Stat
          label="Committed"
          value={rows.filter((r) => r.reserved > 0 || r.encumbered > 0).length}
          hint="Lines reserved or allocated"
          tone="brand"
        />
        <Stat
          label="Restricted"
          value={blocked}
          hint="Lines with blocked stock"
          tone={blocked ? 'warn' : 'neutral'}
          icon={<ShieldAlert size={14} />}
        />
      </div>

      {warehouse && view === 'stock' && (
        <div className="warehouse-queue">
          <button onClick={() => ctx.openTab('alerts')}>
            <ShieldAlert size={19} />
            <span>Low-stock alerts</span>
            <b>{shortages.length}</b>
          </button>
          <button onClick={() => setView('transfers')}>
            <Boxes size={19} />
            <span>Transfers & receipts</span>
            <b>{moving.length + transfers.length + arrivedPending.length}</b>
          </button>
          <button onClick={() => setView('replenishment')}>
            <PackagePlus size={19} />
            <span>Reorder drafts</span>
            <b>{s.restocks?.length ?? 0}</b>
          </button>
        </div>
      )}
      {view === 'transfers' ? (
        <>
          <Card title="Dock receipt verification" meta={`${arrivedPending.length} awaiting inspection`}>
            {!arrived.length && <Empty>No arrived shipments awaiting receiving inspection.</Empty>}
            {arrived.map((x) => {
              const unverified = x.cargo.reduce((sum, c) => sum + Math.max(0, c.qty - c.verifiedQty), 0);
              const total = x.cargo.reduce((sum, c) => sum + c.qty, 0);
              return (
                <div key={x.id} className="move-row">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <strong>
                      {x.id} · {siteName(x.originLocationId)} → {siteName(x.destinationLocationId)}
                    </strong>
                    <span>
                      {x.cargo
                        .map((c) => {
                          const prod = s.products.find((p) => p.id === c.productId);
                          return `${c.qty} ${prod?.unit ?? 'units'} ${prod?.name ?? c.productId}`;
                        })
                        .join(', ')}
                    </span>
                  </div>
                  {unverified === 0 ? (
                    <Chip tone="good" dot>
                      Verified ({total})
                    </Chip>
                  ) : x.qualityHold ? (
                    <Chip tone="bad" dot>
                      Quality hold blocks receipt
                    </Chip>
                  ) : canReceive ? (
                    <button
                      type="button"
                      className="mini-button"
                      disabled={verifyingId === x.id}
                      onClick={() => void verifyReceipt(x.id)}
                    >
                      {verifyingId === x.id ? 'Verifying…' : `Verify receipt (${unverified})`}
                    </button>
                  ) : (
                    <Chip tone="warn">Awaiting Warehouse / Supervisor</Chip>
                  )}
                </div>
              );
            })}
          </Card>

          <Card title="Incoming & outgoing">
            {!transfers.length && !moving.length && <Empty>No open movements</Empty>}
            {moving.map((x) => (
              <button key={x.id} className="move-row" onClick={() => ctx.openTab('shipments')}>
                <strong>
                  {siteName(x.originLocationId)} → {siteName(x.destinationLocationId)}
                </strong>
                <span>
                  {x.id} · {titleCase(x.status)}
                </span>
                <span>ETA {clockTime(x.etaAt)} UTC</span>
              </button>
            ))}
            {transfers.map(({ plan, action: a }) => (
              <button key={plan.id + a.id} className="move-row" onClick={() => ctx.openPlan(plan.id)}>
                <strong>
                  {siteName(a.fromLocationId)} → {siteName(a.toLocationId)}
                </strong>
                <span>
                  {a.batchId} · {titleCase(plan.status)}
                </span>
                <span>ETA {clockTime(a.arriveAt)} UTC</span>
              </button>
            ))}
          </Card>
        </>
      ) : view === 'stock' ? (
        <div className="stock-sites">
          {grouped.map(([locationId, list]) => {
            const site = s.locations.find((l) => l.id === locationId);
            const siteFree = list.filter((row) => row.free > 0).length;
            return (
              <Card
                key={locationId}
                className="site-card"
                title={site?.name ?? locationId}
                meta={`${titleCase(site?.kind ?? 'site')} · ${siteFree} of ${list.length} lines available`}
                action={
                  <Chip tone={siteFree > 0 ? 'good' : 'warn'} dot>
                    {siteFree > 0 ? 'In stock' : 'Constrained'}
                  </Chip>
                }
              >
                <div className="site-list">
                  {list.map((row) => {
                    const batch = s.batches.find((b) => b.id === row.batchId);
                    const product = s.products.find((p) => p.id === row.product);
                    const transferable = s.transferable?.[row.batchId + '@' + row.locationId];
                    return (
                      <div key={row.batchId} className="stock-row">
                        <div className="stock-top">
                          <div>
                            <span className="stock-name">
                              <i className={`dot ${productTone(row.product ?? '')}`} />
                              {product?.name ?? row.product}
                            </span>
                            <span className="stock-lot">
                              {batch?.lot} · {titleCase(batch?.state ?? 'unknown')} · expires{' '}
                              {clockTime(batch?.expiresAt)}
                            </span>
                          </div>
                          <div className="stock-qty">
                            <b className={row.free ? '' : 'bad'}>{Math.round(row.free)}</b>
                            <span>{product?.unit ?? 'units'} free</span>
                          </div>
                        </div>
                        <Meter
                          height={9}
                          label={`${product?.name ?? row.product} allocation`}
                          segments={[
                            { value: row.onHand ? row.free / row.onHand : 0, tone: 'teal', label: `${row.free} free` },
                            {
                              value: row.onHand ? row.reserved / row.onHand : 0,
                              tone: 'brand',
                              label: `${row.reserved} reserved`,
                            },
                            {
                              value: row.onHand ? row.encumbered / row.onHand : 0,
                              tone: 'muted',
                              label: `${row.encumbered} committed`,
                            },
                            {
                              value: row.onHand ? Math.max(0, row.blocked) / row.onHand : 0,
                              tone: 'bad',
                              label: `${Math.round(Math.max(0, row.blocked))} unavailable`,
                            },
                          ]}
                        />
                        <div className="stock-legend">
                          <span>
                            <i className="sw teal" />
                            {Math.round(row.free)} free
                          </span>
                          <span>
                            <i className="sw brand" />
                            {Math.round(row.reserved)} reserved
                          </span>
                          <span>
                            <i className="sw muted" />
                            {Math.round(row.encumbered)} committed
                          </span>
                          <span>
                            <i className="sw bad" />
                            {Math.round(Math.max(0, row.blocked))} blocked
                          </span>
                          {transferable ? (
                            <span className="transfer">
                              <MapPin size={11} />
                              {Math.round(transferable)} transferable
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="replenish">
          <Card
            title="Reorder drafts"
            meta="Nearest eligible reorder point · approval required"
            action={
              <Chip tone="brand">
                <PackagePlus size={11} /> Draft
              </Chip>
            }
          >
            {s.restocks?.length ? (
              <ul className="draft-list">
                {s.restocks.map((draft) => {
                  const requirement = s.requirements.find((r) => r.id === draft.requirementId);
                  return (
                    <li key={draft.requirementId + draft.source}>
                      <div>
                        <strong>{requirement?.customer ?? draft.requirementId}</strong>
                        <span>
                          {draft.requirementId} · {requirement?.productId}
                        </span>
                      </div>
                      <div className="draft-nums">
                        <b>{Math.round(draft.qty)} units</b>
                        <span>
                          {draft.source} · {Math.round(draft.km)} km
                        </span>
                      </div>
                      {draft.skipped.length ? <p className="note">Skipped: {draft.skipped.join(' · ')}</p> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty>No reorder drafts in this cycle.</Empty>
            )}
          </Card>

          <Card
            title="Supplier options"
            meta="Purchase drafts from this snapshot version · no order sent"
            action={
              <Chip tone="brand">
                <ShoppingCart size={11} /> Buyer review
              </Chip>
            }
          >
            {drafts.length ? (
              <ul className="draft-list">
                {drafts.map((action) => (
                  <li key={action.id}>
                    <div>
                      <strong>
                        {action.qty ? `${Math.round(action.qty)} × ${action.productId}` : 'Lead time exceeds deadline'}
                      </strong>
                      <span>
                        {action.supplierId.replace('sup:', '')} → {action.hubId}
                      </span>
                    </div>
                    <div className="draft-nums">
                      <b>{action.promisedAt ? clockTime(action.promisedAt) : '—'}</b>
                      <span>{titleCase(action.risk)} risk</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>No pending supplier drafts.</Empty>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
