import { useMemo, useState } from 'react';
import type { AcquireAction } from '@sc/contracts';
import { clockTime, stock, titleCase } from '@sc/ui';
import { Boxes, MapPin, PackagePlus, ShoppingCart, ShieldAlert } from 'lucide-react';
import { Card, Chip, Empty, Meter, PageHead, Segmented, Stat, productTone } from './parts';
import type { ScreenContext } from '@sc/ui';

type View = 'stock' | 'replenishment';

export function InventoryScreen({ ctx }: { ctx: ScreenContext }) {
  const s = ctx.snapshot;
  const [view, setView] = useState<View>('stock');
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

      {view === 'stock' ? (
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
                              {batch?.lot} · expires {clockTime(batch?.expiresAt)}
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
