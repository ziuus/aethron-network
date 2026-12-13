import { Clock3,ChevronDown } from 'lucide-react';
import { recommended } from '@sc/ui';
import { Selection, type Target } from './selection';
import { useState, useEffect, type ReactNode } from 'react';
import { motion, MotionConfig, useSpring, useReducedMotion, useTransform } from 'motion/react';
import * as Sheet from '@radix-ui/react-dialog';
import {
  LayoutDashboard,
  PackageCheck,
  Truck,
  Map,
  Boxes,
  Workflow,
  Bell,
  FlaskConical,
  ShieldCheck,
  PanelLeft,
  ArrowUpRight,
  LogOut,
  X,
  TriangleAlert,
  Thermometer,
  ArrowRight,
  RefreshCw,
  Activity,
  Menu,
  Download,
  Plus,
} from 'lucide-react';
import { stock, titleCase, utc, type Workspace } from '@sc/ui';
import { Tools } from './Tools';

const icons = {
  overview: LayoutDashboard,
  requirements: PackageCheck,
  shipments: Truck,
  studio: Map,
  inventory: Boxes,
  plans: Workflow,
  alerts: Bell,
  simulation: FlaskConical,
  assurance: ShieldCheck,
};
const spring = { type: 'spring', stiffness: 520, damping: 38 } as const;
// Magic UI Number Ticker, adapted for live changes and reduced motion (magicui.LICENSE)
function Count({ n }: { n: number }) {
  const reduced = useReducedMotion(),
    v = useSpring(n, { stiffness: 220, damping: 28 }),
    label = useTransform(v, (x) => Math.round(x).toLocaleString());
  useEffect(() => {
    if (reduced) v.jump(n);
    else v.set(n);
  }, [n, reduced, v]);
  return <motion.span aria-label={String(n)}>{label}</motion.span>;
}
// Radix composition adapted from shadcn/ui Sheet (ui.LICENSE)
function Drawer({
  name,
  trigger,
  children,
  open,
  onOpenChange,
}: {
  name: string;
  trigger: ReactNode;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <Sheet.Root open={open} onOpenChange={onOpenChange}>
      <Sheet.Trigger className="orb" aria-label={name}>
        {trigger}
      </Sheet.Trigger>
      <Sheet.Portal>
        <Sheet.Overlay className="veil" />
        <Sheet.Content aria-describedby={undefined} className="drawer">
          <Sheet.Title>{name}</Sheet.Title>
          <Sheet.Close className="orb" aria-label="Close">
            <X />
          </Sheet.Close>
          {children}
        </Sheet.Content>
      </Sheet.Portal>
    </Sheet.Root>
  );
}
const LIVE_TEMPLATE = {
  locations: [
    {
      id: 'HUB-LIVE',
      name: 'Ernakulam Regional Cold Hub',
      kind: 'cold_store',
      lat: 10.0159,
      lon: 76.3419,
      region: 'Central Kerala',
      capacityKg: 4000,
      docks: 3,
    },
    {
      id: 'HOSP-LIVE',
      name: 'Kozhikode Medical Center',
      kind: 'retail',
      lat: 11.2588,
      lon: 75.7804,
      region: 'Malabar',
      capacityKg: 1500,
      docks: 2,
    },
  ],
  products: [
    {
      id: 'vaccine',
      name: 'Thermostable Vaccine',
      unit: 'doses',
      category: 'pharma',
      tempMinC: 2,
      tempMaxC: 8,
      shelfLifeHours: 72,
      unitValue: 2200,
    },
  ],
  batches: [
    {
      id: 'B-LIVE-01',
      productId: 'vaccine',
      lot: 'LOT-LIVE-01',
      qty: 120,
      locationId: 'HUB-LIVE',
      producedAt: '2026-11-12T06:00:00.000Z',
      expiresAt: '2028-11-15T06:00:00.000Z',
      state: 'available',
      unitCost: 2200,
    },
  ],
  requirements: [
    {
      id: 'R-LIVE-01',
      demandOwner: 'kerala_dhs',
      customer: 'Kozhikode Medical Center',
      locationId: 'HOSP-LIVE',
      productId: 'vaccine',
      qtyRequested: 80,
      earliestAt: '2026-12-13T00:00:00.000Z',
      latestAt: '2026-12-20T00:00:00.000Z',
      priority: 'critical',
      protected: true,
      source: 'contract',
      unitValue: 2200,
    },
  ],
  vehicles: [
    {
      id: 'VEH-LIVE-01',
      name: 'Cold Van LIVE-01',
      locationId: 'HUB-LIVE',
      reefer: true,
      capacityKg: 1200,
      costPerKm: 90,
      availableFrom: '2026-12-13T00:00:00.000Z',
      availableTo: '2026-12-20T00:00:00.000Z',
    },
  ],
  shipments: [],
};

export function Desktop(w: Workspace) {
  const { tabs, tab, role, connected, snapshot: s } = w;
  const [fold, set] = useState(localStorage.getItem('rail') === 'closed'),
    [menu, toggle] = useState(false);
  const [choosing,chooseMode]=useState(false);
  const [importing, setImporting] = useState(false);
  const [manifestText, setManifestText] = useState('');
  const [importError, setImportError] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickKind, setQuickKind] = useState<'location' | 'batch' | 'requirement' | 'shipment' | 'telemetry'>('location');
  const [quickId, setQuickId] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickLoc, setQuickLoc] = useState('');
  const [quickDest, setQuickDest] = useState('');
  const [quickProduct, setQuickProduct] = useState('vaccine');
  const [quickQty, setQuickQty] = useState('60');
  const [quickTemp, setQuickTemp] = useState('4.2');
  const [quickDriver, setQuickDriver] = useState('Asha');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickMsg, setQuickMsg] = useState('');
  const [notifications, setNotifications] = useState(false);
  const [target, setTarget] = useState<Target>();

  const manifestPreview = (() => {
    if (!manifestText.trim()) return null;
    try {
      const p = JSON.parse(manifestText) as Record<string, unknown>;
      return {
        valid: true as const,
        locations: Array.isArray(p.locations) ? p.locations.length : 0,
        products: Array.isArray(p.products) ? p.products.length : 0,
        batches: Array.isArray(p.batches) ? p.batches.length : 0,
        requirements: Array.isArray(p.requirements) ? p.requirements.length : 0,
        shipments: Array.isArray(p.shipments) ? p.shipments.length : 0,
      };
    } catch {
      return { valid: false as const };
    }
  })();

  const downloadTemplate = () => {
    const blob = new Blob([JSON.stringify(LIVE_TEMPLATE, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sentinel-live-manifest-template.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitQuickRecord = async () => {
    setQuickBusy(true);
    setQuickMsg('');
    try {
      const nowIso = new Date().toISOString();
      if (quickKind === 'telemetry') {
        const sid = quickId.trim() || s?.shipments[0]?.id;
        if (!sid) throw new Error('Select or enter a valid shipment ID first.');
        const loc = s?.locations.find((l) => l.id === s?.shipments.find((x) => x.id === sid)?.originLocationId);
        await w.client.ingestTelemetry([
          {
            eventId: `manual-${sid}-${Date.now()}`,
            shipmentId: sid,
            observedAt: nowIso,
            recordedAt: nowIso,
            tempC: Number(quickTemp),
            lat: loc?.lat ?? 10.0159,
            lon: loc?.lon ?? 76.3419,
            seq: Math.floor(Date.now() / 1000),
            source: 'manual',
          },
        ]);
        setQuickMsg(`Telemetry logged for ${sid}.`);
      } else if (quickKind === 'location') {
        const id = quickId.trim() || `LOC-${Date.now().toString().slice(-4)}`;
        await w.client.record('location', {
          id,
          name: quickName.trim() || id,
          kind: 'hub',
          lat: 10.0159,
          lon: 76.3419,
          region: 'Kerala',
          capacityKg: Number(quickQty) || 2500,
          docks: 2,
        });
        setQuickMsg(`Location ${id} saved.`);
      } else if (quickKind === 'batch') {
        const id = quickId.trim() || `BATCH-${Date.now().toString().slice(-4)}`;
        const locationId = quickLoc.trim() || s?.locations[0]?.id;
        if (!locationId) throw new Error('Add a location first before adding stock batches.');
        await w.client.record('batch', {
          id,
          productId: quickProduct.trim() || 'vaccine',
          lot: id,
          qty: Math.max(1, Number(quickQty) || 50),
          locationId,
          producedAt: nowIso,
          expiresAt: new Date(Date.now() + 72 * 3_600_000).toISOString(),
          state: 'available',
          unitCost: 1500,
        });
        setQuickMsg(`Batch ${id} added at ${locationId}.`);
      } else if (quickKind === 'shipment') {
        const id = quickId.trim() || `SH-${Date.now().toString().slice(-4)}`;
        const originLocationId = quickLoc.trim() || s?.locations[0]?.id;
        const destinationLocationId = quickDest.trim() || s?.locations[1]?.id;
        if (!originLocationId || !destinationLocationId) throw new Error('Origin and destination locations required.');
        const batchId = s?.batches.find((b) => b.locationId === originLocationId)?.id ?? `BATCH-${originLocationId}`;
        await w.client.record('shipment', {
          id,
          vehicleId: `VEH-${id}`,
          originLocationId,
          destinationLocationId,
          departAt: nowIso,
          etaAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
          status: 'planned',
          reefer: true,
          distanceKm: 95,
          driver: quickDriver.trim() || 'Asha',
          cargo: [{ batchId, productId: quickProduct.trim() || 'vaccine', qty: Math.max(1, Number(quickQty) || 40), verifiedQty: 0 }],
        });
        setQuickMsg(`Shipment ${id} scheduled (${originLocationId} → ${destinationLocationId}).`);
      } else {
        const id = quickId.trim() || `REQ-${Date.now().toString().slice(-4)}`;
        const locationId = quickLoc.trim() || s?.locations[0]?.id;
        if (!locationId) throw new Error('Add a location first before creating requirements.');
        await w.client.record('requirement', {
          id,
          demandOwner: role,
          customer: quickName.trim() || locationId,
          locationId,
          productId: quickProduct.trim() || 'vaccine',
          qtyRequested: Math.max(1, Number(quickQty) || 40),
          earliestAt: nowIso,
          latestAt: new Date(Date.now() + 8 * 3_600_000).toISOString(),
          priority: 'critical',
          protected: false,
        });
        setQuickMsg(`Requirement ${id} registered.`);
      }
      await w.refresh();
    } catch (error) {
      setQuickMsg(error instanceof Error ? error.message : 'Failed to save record');
    } finally {
      setQuickBusy(false);
    }
  };
  useEffect(() => {
    const large = matchMedia('(min-width:746px)');
    function leaveCompact() {
      if (large.matches) toggle(false);
    }
    large.addEventListener('change', leaveCompact);
    return () => large.removeEventListener('change', leaveCompact);
  }, []);
  function explore(id: string, panel: Target['panel'] = 'Network') {
    setTarget({ id, panel });
    tabs.find((t) => t.key === 'studio')?.open();
  }
  const fleet = role === 'dispatcher',
    warehouse = role === 'buyer',
    supervisor = ['supervisor', 'admin'].includes(role);
  const title =
    tab === 'overview' && supervisor
      ? 'Command Center'
      : tab === 'studio' && fleet
        ? 'Fleet Control'
        : tab === 'inventory' && warehouse
          ? 'Inventory Operations'
          : tabs.find((t) => t.key === tab)?.label;
  const nav = [
    ...tabs.map((t) => ({
      ...t,
      open: () => {
        setTarget(undefined);
        t.open();
      },
    })),
    ...(supervisor
      ? [{ key: 'assurance' as const, label: 'Assurance', open: () => (location.search = '?remote=assurance') }]
      : []),
  ];
  const alerts =
    s?.incidents
      .filter((i) =>
        warehouse
          ? ['stockout_risk', 'quality', 'invariant', 'cold_excursion'].includes(i.kind)
          : fleet
            ? Boolean(i.shipmentId) || i.kind === 'delay'
            : true,
      )
      .filter((i) => !['resolved', 'closed_unverified'].includes(i.status))
      .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt)) ?? [];
  const commands = [
    ...nav,
    ...(s?.locations ?? []).map((l) => ({
      label: l.name + ' · ' + l.id,
      open: () => (warehouse ? go('inventory')() : explore(l.id)),
    })),
    ...(s?.shipments ?? []).map((x) => ({
      label: x.vehicleId + ' · ' + x.id,
      open: () => (warehouse ? go('shipments')() : explore(x.id)),
    })),
  ];
  const go = (key: Workspace['tab']) => () => nav.find((t) => t.key === key)?.open();
  const activity = alerts.map((i) => (
    <motion.button
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="notice"
      key={i.id}
      onClick={() => {
        setNotifications(false);
        go('alerts')();
      }}
      title={i.summary}
    >
      <i data-level={i.severity}>
        <TriangleAlert size={17} />
      </i>
      <span>
        {titleCase(i.kind)}
        <small>
          {i.shipmentId || i.locationId || i.productId} · {i.severity}
        </small>
      </span>
      <time>{utc(i.detectedAt)}</time>
    </motion.button>
  ));
  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <div
        className="desk"
        data-menu={menu}
        onKeyDown={(e) => {
          if (e.key === 'Escape') toggle(false);
        }}
      >
        {menu && <button className="veil" aria-label="Close navigation" onClick={() => toggle(false)} />}
        <nav aria-label="Workspaces" data-fold={fold}>
          <div className="wordmark">
            <b>///</b> Sentinel
          </div>
          {nav.map(({ label, key, open }) => {
            const Icon = icons[key];
            return (
              <button
                aria-current={tab === key ? 'page' : undefined}
                title={label}
                aria-label={label}
                key={key}
                onClick={() => {
                  toggle(false);
                  open();
                }}
              >
                {tab === key && <motion.i layoutId="selected" transition={spring} />}
                <Icon />
                {label}
              </button>
            );
          })}
          <button
            aria-expanded={!fold}
            title={fold ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => {
              set(!fold);
              localStorage.setItem('rail', fold ? 'open' : 'closed');
            }}
          >
            <PanelLeft />
            Collapse
          </button>
        </nav>
        <main inert={menu}>
          <header>
            <button className="hamb" aria-label="Navigation" onClick={() => toggle(true)}>
              <Menu />
            </button>
            <h1>{title}</h1>
            <div className="environment" data-env={s?.mode}>
              <button type="button" disabled={!w.switchMode} aria-label={'Environment · '+w.modeLabel} title={connected?'WebSocket connected':'Polling'} aria-expanded={choosing} onClick={()=>chooseMode(!choosing)}>
                {s?.mode==='live'?<ShieldCheck size={16}/>:<FlaskConical size={16}/>} {w.modeLabel}
                {w.switchMode&&<ChevronDown size={14}/>}
              </button>
              {choosing&&<><button className="mode-dismiss" aria-label="Close environment menu" onClick={()=>chooseMode(false)}/><div className="mode-pop" onKeyDown={e=>{if(e.key==='Escape')chooseMode(false)}}>
              <strong>Switch environment</strong>
              <p>Sign in again. Work stays in {w.modeLabel}.</p>
              <button onClick={()=>{chooseMode(false);void w.switchMode?.()}}>{s?.mode==='live'?'Open simulation':'Open Live Operations'} <ArrowUpRight size={16}/></button></div></>}
              <small title={connected?'WebSocket connected':'Polling'}><i data-live={connected}/>{s?utc(s.now):'—'} UTC</small>
            </div>
            <Tools tabs={commands} />
            {s?.mode === 'live' && ['supervisor', 'admin', 'dispatcher'].includes(role) && (
              <Drawer
                name="Live Intake"
                open={quickOpen}
                onOpenChange={setQuickOpen}
                trigger={
                  <button type="button" className="orb" title="Add operational record or telemetry">
                    <Plus />
                  </button>
                }
              >
                <div className="quick-intake">
                  <div className="stage-tabs">
                    {(['location', 'batch', 'requirement', 'shipment', 'telemetry'] as const)
                      .filter((k) => supervisor || k === 'telemetry')
                      .map((k) => (
                        <button
                          key={k}
                          type="button"
                          className={quickKind === k ? 'on' : ''}
                          onClick={() => { setQuickKind(k); setQuickMsg(''); }}
                        >
                          {titleCase(k)}
                        </button>
                      ))}
                  </div>
                  <input
                    type="text"
                    placeholder={quickKind === 'telemetry' ? 'Shipment ID (e.g. SH-1)' : `${titleCase(quickKind)} ID`}
                    value={quickId}
                    onChange={(e) => setQuickId(e.target.value)}
                  />
                  {(quickKind === 'location' || quickKind === 'requirement') && (
                    <input
                      type="text"
                      placeholder={quickKind === 'location' ? 'Facility name' : 'Customer / facility'}
                      value={quickName}
                      onChange={(e) => setQuickName(e.target.value)}
                    />
                  )}
                  {(quickKind === 'batch' || quickKind === 'requirement' || quickKind === 'shipment') && (
                    <>
                      <input
                        type="text"
                        placeholder={quickKind === 'shipment' ? `Origin Location (${s?.locations[0]?.id ?? 'HUB-LIVE'})` : `Location ID (${s?.locations[0]?.id ?? 'HUB-LIVE'})`}
                        value={quickLoc}
                        onChange={(e) => setQuickLoc(e.target.value)}
                      />
                      {quickKind === 'shipment' && (
                        <>
                          <input
                            type="text"
                            placeholder={`Destination Location (${s?.locations[1]?.id ?? 'HOSP-LIVE'})`}
                            value={quickDest}
                            onChange={(e) => setQuickDest(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Driver name (e.g. Asha)"
                            value={quickDriver}
                            onChange={(e) => setQuickDriver(e.target.value)}
                          />
                        </>
                      )}
                      <input
                        type="text"
                        placeholder="Product ID (vaccine / insulin / milk / ors)"
                        value={quickProduct}
                        onChange={(e) => setQuickProduct(e.target.value)}
                      />
                    </>
                  )}
                  {quickKind === 'telemetry' ? (
                    <input
                      type="number"
                      step="0.1"
                      placeholder="Temperature °C"
                      value={quickTemp}
                      onChange={(e) => setQuickTemp(e.target.value)}
                    />
                  ) : (
                    <input
                      type="number"
                      min="1"
                      placeholder={quickKind === 'location' ? 'Capacity kg' : 'Quantity'}
                      value={quickQty}
                      onChange={(e) => setQuickQty(e.target.value)}
                    />
                  )}
                  {quickMsg && <p className="intake-msg">{quickMsg}</p>}
                  <button type="button" className="action" disabled={quickBusy} onClick={() => void submitQuickRecord()}>
                    {quickBusy ? 'Saving…' : quickKind === 'telemetry' ? 'Ingest reading' : 'Save operational record'}
                  </button>
                </div>
              </Drawer>
            )}
            <Drawer
              name="Notifications"
              open={notifications}
              onOpenChange={setNotifications}
              trigger={
                <>
                  <Bell />
                  {(alerts.length > 0 || w.reports.length > 0) && <em />}
                </>
              }
            >
              {w.reports.length > 0 && (
                <>
                  <h3>Driver reports</h3>
                  {w.reports.map((r, i) => (
                    <button
                      key={i}
                      className="notice"
                      onClick={() => {
                        setNotifications(false);
                        explore(r.subject);
                      }}
                    >
                      <i>
                        <Truck size={17} />
                      </i>
                      <span>
                        {r.issue}
                        <small>
                          {r.subject} · {utc(r.at)} UTC
                        </small>
                      </span>
                    </button>
                  ))}
                  <h3>Incidents</h3>
                </>
              )}
              {activity.length ? activity : 'No open alerts'}
            </Drawer>
            <Drawer name="Profile" trigger={<b>{warehouse ? 'WM' : role.slice(0, 2).toUpperCase()}</b>}>
              <p>{warehouse ? 'Warehouse Manager' : titleCase(role)}</p>
              {w.switchDemoRole && (
                <div className="role-switch-list">
                  <small>Switch simulation role</small>
                  {(
                    [
                      ['supervisor', 'Supervisor'],
                      ['dispatcher', 'Dispatcher'],
                      ['buyer', 'Warehouse Manager'],
                      ['driver', 'Driver'],
                    ] as const
                  ).map(([key, label]) => (
                    <Sheet.Close asChild key={key}>
                      <button
                        type="button"
                        className={`mini-button ${role === key ? 'on' : ''}`}
                        disabled={role === key}
                        onClick={() => void w.switchDemoRole!(key)}
                      >
                        {label}
                      </button>
                    </Sheet.Close>
                  ))}
                </div>
              )}
              <button className="action" onClick={w.logout}>
                <LogOut />
                Sign out
              </button>
            </Drawer>
          </header>
          <Selection.Provider value={target}>
            <div key={tab} className="work" data-tab={tab}>
              {!s ? (
                <div className="skeleton" role="status">
                  Synchronising ledger
                </div>
              ) : s.mode==='live'&&!s.locations.length&&(tab==='overview'||tab==='studio')?(
                <section className="empty-network"><Boxes size={34}/><h2>No operational records yet</h2>
                <p>Import a manifest JSON or create records to begin live cold-chain monitoring.</p>
                <small>Telemetry API {s.integrations?.telemetryGateway === 'configured' ? 'enabled' : 'unconfigured'} · No readings received</small>
                <small>Physical dispatch ({s.integrations?.dispatchAdapter ?? 'unavailable'}) · Receipt ({s.integrations?.receiptAdapter ?? 'unavailable'})</small>
                <div className="empty-actions">
                  {w.importManifest && (
                    <button type="button" onClick={() => { setImporting(!importing); setImportError(''); }}>
                      {importing ? 'Hide manifest import' : 'Import operational manifest'}
                    </button>
                  )}
                  <button type="button" onClick={downloadTemplate}><Download size={15}/> Download JSON template</button>
                  {supervisor && <button type="button" onClick={() => setQuickOpen(true)}><Plus size={15}/> Add single record</button>}
                  {w.switchMode && <button type="button" onClick={w.switchMode}>Open simulation <ArrowUpRight size={16}/></button>}
                </div>
                {importing && w.importManifest && (
                  <div className="manifest-box">
                    <label>
                      <span>Upload manifest JSON or paste below</span>
                      <input
                        type="file"
                        accept="application/json,.json"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setManifestText(await file.text());
                          setImportError('');
                        }}
                      />
                    </label>
                    <textarea
                      aria-label="Operational manifest JSON"
                      rows={6}
                      placeholder='{"locations":[...],"products":[...],"batches":[],"requirements":[],"vehicles":[],"shipments":[]}'
                      value={manifestText}
                      onChange={(e) => { setManifestText(e.target.value); setImportError(''); }}
                    />
                    {manifestPreview && (
                      <div className="manifest-preview">
                        {manifestPreview.valid
                          ? `Preview: ${manifestPreview.locations} locations · ${manifestPreview.products} products · ${manifestPreview.batches} batches · ${manifestPreview.requirements} requirements · ${manifestPreview.shipments} shipments`
                          : 'Invalid JSON syntax — fix before importing.'}
                      </div>
                    )}
                    {importError && <p className="manifest-err" role="alert">{importError}</p>}
                    <button
                      type="button"
                      disabled={importBusy || !manifestPreview?.valid}
                      onClick={async () => {
                        setImportBusy(true);
                        setImportError('');
                        try {
                          const parsed = JSON.parse(manifestText);
                          await w.importManifest!(parsed);
                          setImporting(false);
                        } catch (error) {
                          setImportError(error instanceof Error ? error.message : 'Invalid manifest');
                        } finally {
                          setImportBusy(false);
                        }
                      }}
                    >
                      {importBusy ? 'Importing…' : 'Validate & import manifest'}
                    </button>
                  </div>
                )}
                </section>
              ) : tab === 'overview' ? (
                <Overview {...w} snapshot={s} activity={activity} go={go} explore={explore} />
              ) : (
                <>
                  {fleet && tab === 'studio' && (
                    <div className="fleet-summary">
                      <button onClick={go('shipments')}>
                        <Truck size={17} />
                        <b>{s.shipments.filter((x) => ['in_transit', 'delayed'].includes(x.status)).length}</b> Active
                      </button>
                      <button onClick={go('alerts')}>
                        <Clock3 size={17} />
                        <b>{s.shipments.filter((x) => x.status === 'delayed').length}</b> Delayed
                      </button>
                      <button
                        onClick={() => {
                          const held = s.shipments.find((x) => x.qualityHold);
                          if (held) explore(held.id, 'Temperature');
                          else go('shipments')();
                        }}
                      >
                        <Thermometer size={17} />
                        <b>{s.shipments.filter((x) => x.qualityHold).length}</b> On hold
                      </button>
                      <button onClick={go('plans')}>
                        Recovery <ArrowUpRight size={17} />
                      </button>
                    </div>
                  )}
                  {w.children}
                </>
              )}
            </div>
          </Selection.Provider>
        </main>
      </div>
    </MotionConfig>
  );
}

function Overview({
  snapshot: s,
  go,
  busy,
  replan,
  canReplan,
  openPlan,
  activity,
  explore,
}: Workspace & {
  explore: (id: string, panel: Target['panel']) => void;
  snapshot: NonNullable<Workspace['snapshot']>;
  go: (key: Workspace['tab']) => () => void;
  activity: ReactNode[];
}) {
  const priorityRank: Record<string, number> = { life_safety: 0, critical: 1, essential: 2, standard: 3 };
  const demand = s.requirements
    .filter((r) => !['cancelled', 'fulfilled'].includes(r.status))
    .sort((a, b) => {
      const aGap = (s.outlook?.[a.id]?.gapAtDeadline ?? 0) > 0 ? 0 : 1;
      const bGap = (s.outlook?.[b.id]?.gapAtDeadline ?? 0) > 0 ? 0 : 1;
      if (aGap !== bGap) return aGap - bGap;
      const pDiff = (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3);
      if (pDiff !== 0) return pDiff;
      return a.latestAt.localeCompare(b.latestAt);
    });
  const risk = demand.filter((r) => (s.outlook?.[r.id]?.gapAtDeadline ?? 0) > 0).length;
  const plan = s.plans.find((p) => recommended(p, s.version));
  const cold = s.shipments.find((x) => x.reefer && x.qualityHold) ?? s.shipments.find((x) => x.reefer);
  const readings = (cold ? (s.readings?.[cold.id] ?? []) : []).slice(-16);
  const temps = readings.map((r) => r.tempC),
    lo = Math.min(0, ...temps),
    hi = Math.max(0, ...temps),
    span = hi - lo || 1;
  const inv = stock(s);
  const critical = s.incidents.filter(
    (i) => i.severity === 'critical' && !['resolved', 'closed_unverified'].includes(i.status),
  ).length;
  const [expanded, expand] = useState('');
  return (
    <div className="bento">
      <button className="tile risk" onClick={go('requirements')}>
        <h2>
          <TriangleAlert />
          At risk
          <ArrowUpRight />
        </h2>
        <div className="big">
          <Count n={risk} />
          <small> / {demand.length}</small>
        </div>
        <small>Open requirements</small>
        <svg className="gauge" viewBox="0 0 120 120" aria-hidden>
          {Array.from({ length: 48 }, (_, i) => (
            <path
              key={i}
              d="M60 5v14"
              transform={'rotate(' + i * 7.5 + ' 60 60)'}
              strokeWidth="4"
              strokeLinecap="round"
              stroke={i < Math.round((48 * risk) / (demand.length || 1)) ? '#ff7037' : 'var(--borderSoft)'}
            />
          ))}
        </svg>
      </button>
      <button className="tile fleet" onClick={go('shipments')}>
        <h2>
          <Truck />
          In transit
          <ArrowUpRight />
        </h2>
        <div className="big">
          <Count n={s.shipments.filter((x) => x.status === 'in_transit').length} />
        </div>
        <small>{s.shipments.filter((x) => x.qualityHold).length} on hold</small>
      </button>
      <button
        className="tile cold"
        onClick={() => {
          if (cold) explore(cold.id, 'Temperature');
          else go('studio')();
        }}
      >
        <h2>
          <Thermometer />
          Cold chain
          <ArrowUpRight />
        </h2>
        <div className="big">
          {cold?.temperatureC ?? '—'}
          <small> °C</small>
        </div>
        <small>{cold ? cold.id + (cold.qualityHold ? ' · Quality hold' : '') : 'No reefer'}</small>
        <div className="samples">
          {readings.map((r, i) =>
            r.tempC == null ? (
              <span key={i} />
            ) : (
              <i
                key={i}
                title={utc(r.observedAt) + ' · ' + r.tempC + ' °C'}
                style={{
                  height: Math.max(2, (100 * Math.abs(r.tempC)) / span) + '%',
                  bottom: (100 * (Math.min(0, r.tempC) - lo)) / span + '%',
                }}
              />
            ),
          )}
        </div>
      </button>
      <section className="tile deliveries">
        <h2>
          <span>Deliveries</span>
          <button onClick={go('requirements')}>
            Demand <ArrowUpRight />
          </button>
        </h2>
        {demand.length === 0 && 'No open requirements'}
        {demand.slice(0, 6).map((r) => {
          const p = s.products.find((x) => x.id === r.productId),
            gap = s.outlook?.[r.id]?.gapAtDeadline;
          return (
            <button
              key={r.id}
              className="delivery"
              aria-expanded={expanded === r.id}
              onClick={() => expand(expanded === r.id ? '' : r.id)}
            >
              <span>
                {p?.name ?? r.productId}
                <small>{r.customer}</small>
              </span>
              <span>
                {r.servedQty} / {r.qtyRequested} {p?.unit}
                {r.qtyRequested !== 1 && ['vial', 'dose'].includes(p?.unit ?? '') ? 's' : ''}
                <small>Verified on time</small>
              </span>
              <span className="track">
                <i style={{ width: Math.min(100, (100 * r.servedQty) / Math.max(1, r.qtyRequested)) + '%' }} />
              </span>
              <span>
                {r.latestAt.slice(0, 10) === s.now.slice(0, 10) ? 'Due' : r.latestAt.slice(5, 10)} {utc(r.latestAt)}
              </span>
              <strong data-gap={gap == null ? 'unknown' : !!gap}>
                {gap == null ? 'Unknown' : gap ? gap + ' short' : 'On track'}
              </strong>
              {expanded === r.id && (
                <small>
                  {r.id} · {s.outlook?.[r.id]?.onTimeQty ?? '—'} expected · {r.lateServedQty} late
                </small>
              )}
            </button>
          );
        })}
      </section>
      <section className="tile events">
        <h2>
          <Activity />
          Recent alerts
          <button onClick={go('alerts')}>
            {critical} critical <ArrowUpRight />
          </button>
        </h2>
        {activity.length ? activity.slice(0, 5) : 'No open alerts'}
      </section>
      <section className="tile inventory">
        <h2>
          <Boxes />
          Available stock
          <button onClick={go('inventory')} aria-label="Open inventory">
            <ArrowUpRight />
          </button>
        </h2>
        {inv.slice(0, 3).map((h) => {
          const p = s.products.find((x) => x.id === h.product);
          return (
            <button key={h.batchId + h.locationId} onClick={go('inventory')}>
              <span>
                {p?.name} · {h.locationId}
              </span>
              {h.free} {p?.unit}
            </button>
          );
        })}
        {!inv.length && 'No stock'}
      </section>
      <button className="tile mini" onClick={go('studio')}>
        <h2>
          <Map />
          Network
          <ArrowUpRight />
        </h2>
        <small>{s.locations.length} locations · Schematic</small>
        <svg viewBox="0 0 300 90">
          {s.locations
            .filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lon))
            .map((l) => {
              const coord = (k: 'lon' | 'lat', length: number) => {
                const values = s.locations.map((a) => a[k]).filter(Number.isFinite);
                return (length * (l[k] - Math.min(...values))) / (Math.max(...values) - Math.min(...values) || 1);
              };
              return (
                <g key={l.id} transform={'translate(' + (10 + coord('lon', 280)) + ' ' + (78 - coord('lat', 68)) + ')'}>
                  <title>{l.name}</title>
                  <circle r="9" fill="#ff702f44" />
                  <circle r="5" fill="#fa6222" stroke="white" strokeWidth="2" />
                </g>
              );
            })}
        </svg>
      </button>
      <section
        className="tile recover"
        onPointerMove={(e) => {
          // Local pointer spotlight adapted from React Bits SpotlightCard (react-bits.LICENSE).
          const node = e.currentTarget,
            bounds = node.getBoundingClientRect();
          node.style.setProperty('--x', e.clientX - bounds.left + 'px');
          node.style.setProperty('--y', e.clientY - bounds.top + 'px');
        }}
      >
        <h2>
          <Workflow />
          Recovery
        </h2>
        {canReplan && (
          <button disabled={busy} className="action" onClick={replan}>
            <RefreshCw />
            {busy ? 'Checking…' : 'Run recovery'}
          </button>
        )}
        <button onClick={plan ? () => openPlan(plan.id) : go('plans')}>
          {plan ? 'Review recommendation' : 'Review plans'}
          <ArrowRight />
        </button>
      </section>
    </div>
  );
}
