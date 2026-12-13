import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  LocateFixed,
  LogOut,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Plus,
  Send,
  ShieldAlert,
  Sun,
  Thermometer,
  Truck,
} from 'lucide-react';
import { fetchCachedRoad, type Road } from './routing';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DELIVERY_ISSUES, type Delivery, type DeliveryIssue, type DeliveryStatusAction } from '@sc/contracts';
import type { DemoRoleKey, UiClient } from '@sc/ui';
import type { Map as GLMap } from 'maplibre-gl';

function formatClock(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(11, 16) + ' UTC';
}

function freshnessLabel(nowIso: string, pingIso?: string): string {
  if (!pingIso) return 'No telemetry ping';
  const sec = Math.max(0, Math.round((Date.parse(nowIso) - Date.parse(pingIso)) / 1000));
  if (sec < 60) return `Ping ${sec}s ago`;
  const mins = Math.round(sec / 60);
  if (mins < 60) return `Ping ${mins}m ago`;
  return `Ping ${Math.round(mins / 60)}h ago`;
}

function DriverMap({
  delivery,
  now,
  dark,
}: {
  delivery: Delivery;
  now: string;
  dark: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<GLMap | null>(null);
  const [mapMode, setMapMode] = useState<'Loading' | 'Vector' | 'Schematic'>('Loading');
  const [road, setRoad] = useState<Road>();
  const snappedRef = useRef<[number, number] | null>(null);
  const [nav3d, setNav3d] = useState(false);
  const [offline, setOffline] = useState(false);
  const [zoomScale, setZoomScale] = useState(1);

  const origin = delivery.originCoords;
  const dest = delivery.destinationCoords;
  const pos = delivery.position ?? origin;
  const points = useMemo(() => {
    const pts: [number, number][] = [];
    if (origin) pts.push([origin.lon, origin.lat]);
    if (pos) pts.push([pos.lon, pos.lat]);
    if (dest) pts.push([dest.lon, dest.lat]);
    for (const t of delivery.trail ?? []) pts.push([t.lon, t.lat]);
    return pts;
  }, [delivery, origin, pos, dest]);

  const fitMap = useCallback(
    (duration = 380) => {
      const m = mapRef.current;
      if (!m || !points.length) return;
      const lons = points.map((p) => p[0]);
      const lats = points.map((p) => p[1]);
      const minLon = Math.min(...lons);
      const maxLon = Math.max(...lons);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      if (minLon === maxLon && minLat === maxLat) {
        m.flyTo({ center: [minLon, minLat], zoom: 11, duration });
      } else {
        m.fitBounds(
          [
            [minLon, minLat],
            [maxLon, maxLat],
          ],
          { padding: 56, maxZoom: 12, duration },
        );
      }
    },
    [points],
  );

  useEffect(() => {
    if (offline || !points.length) {
      setMapMode('Schematic');
      return;
    }
    let disposed = false;
    let m: GLMap | undefined;
    const controller = new AbortController();
    const fail = () => {
      if (!disposed) {
        setMapMode('Schematic');
        mapRef.current = null;
        m?.remove();
        m = undefined;
        controller.abort();
      }
    };
    const timeout = setTimeout(fail, 12000);
    setMapMode('Loading');

    async function init() {
      const [gl, tiles] = await Promise.all([
        import('maplibre-gl'),
        fetch('https://tiles.openfreemap.org/planet', { signal: controller.signal }).then((r) => r.json()),
      ]);
      if (disposed || controller.signal.aborted || !ref.current) return;
      const style: import('maplibre-gl').StyleSpecification = {
        version: 8,
        sources: {
          osm: {
            type: 'vector',
            tiles: tiles.tiles,
            maxzoom: 14,
            attribution:
              '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
          },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': dark ? '#1c1f1d' : '#eeeae2' } },
          {
            id: 'water',
            type: 'fill',
            source: 'osm',
            'source-layer': 'water',
            paint: { 'fill-color': dark ? '#1f2d34' : '#cbdde6' },
          },
          {
            id: 'land',
            type: 'fill',
            source: 'osm',
            'source-layer': 'landcover',
            paint: { 'fill-color': dark ? '#232c26' : '#dfe7d7' },
          },
          {
            id: 'roads',
            type: 'line',
            source: 'osm',
            'source-layer': 'transportation',
            paint: {
              'line-color': dark ? '#343a36' : '#d5cfc4',
              'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.7, 13, 2.4],
            },
          },
        ],
      };

      m = new gl.Map({
        container: ref.current,
        style,
        center: pos ? [pos.lon, pos.lat] : [76.3419, 10.0159],
        zoom: 8.2,
        attributionControl: false,
      });
      m.on('error', () => fail());
      m.on('load', () => {
        if (disposed || !m) return;
        clearTimeout(timeout);
        const routeFull = origin && dest ? [[origin.lon, origin.lat], [dest.lon, dest.lat]] : [];
        if (origin && dest) {
          fetchCachedRoad('/osrm', location.origin, [origin.lon, origin.lat], [dest.lon, dest.lat], controller.signal)
            .then((r) => {
              if (!r || disposed || !m) return;
              setRoad(r);
              const src = m.getSource('assigned-route') as import('maplibre-gl').GeoJSONSource | undefined;
              src?.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.path }, properties: {} });
              const remSrc = m.getSource('remaining-route') as import('maplibre-gl').GeoJSONSource | undefined;
              const trailSrc = m.getSource('trail-route') as import('maplibre-gl').GeoJSONSource | undefined;
              const pinSrc = m.getSource('driver-pins') as import('maplibre-gl').GeoJSONSource | undefined;
              if (pos && r.path.length > 1) {
                const nearestIdx = r.path.reduce(
                  (best, pt, idx) =>
                    Math.hypot(pt[0] - pos.lon, pt[1] - pos.lat) <
                    Math.hypot(r.path[best][0] - pos.lon, r.path[best][1] - pos.lat)
                      ? idx
                      : best,
                  0,
                );
                const snapped = r.path[nearestIdx];
                snappedRef.current = snapped;
                remSrc?.setData({
                  type: 'Feature',
                  geometry: { type: 'LineString', coordinates: r.path.slice(nearestIdx) },
                  properties: {},
                });
                trailSrc?.setData({
                  type: 'Feature',
                  geometry: { type: 'LineString', coordinates: r.path.slice(0, Math.max(2, nearestIdx + 1)) },
                  properties: {},
                });
                const updatedFeatures: GeoJSON.Feature[] = [];
                if (origin) updatedFeatures.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [origin.lon, origin.lat] }, properties: { role: 'origin', label: delivery.origin } });
                if (dest) updatedFeatures.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [dest.lon, dest.lat] }, properties: { role: 'dest', label: delivery.destination } });
                updatedFeatures.push({ type: 'Feature', geometry: { type: 'Point', coordinates: snapped }, properties: { role: 'vehicle', label: delivery.vehicle } });
                pinSrc?.setData({ type: 'FeatureCollection', features: updatedFeatures });
              }
            })
            .catch(() => {});
        }
        const trailCoords =
          delivery.trail && delivery.trail.length > 1
            ? delivery.trail.map((p) => [p.lon, p.lat])
            : origin && pos
              ? [
                  [origin.lon, origin.lat],
                  [pos.lon, pos.lat],
                ]
              : [];
        const remaining = pos && dest ? [[pos.lon, pos.lat], [dest.lon, dest.lat]] : [];

        m.addSource('assigned-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: routeFull }, properties: {} },
        });
        m.addLayer({
          id: 'assigned-route',
          type: 'line',
          source: 'assigned-route',
          paint: {
            'line-color': dark ? '#7e8983' : '#7b848b',
            'line-width': 2.5,
            'line-dasharray': [2, 2],
          },
        });

        m.addSource('remaining-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: remaining }, properties: {} },
        });
        m.addLayer({
          id: 'remaining-route',
          type: 'line',
          source: 'remaining-route',
          paint: {
            'line-color': delivery.held ? '#d9534f' : delivery.status === 'delayed' ? '#d97706' : '#2563EB',
            'line-width': 5.5,
            'line-opacity': 0.94,
          },
        });

        m.addSource('trail-route', {
          type: 'geojson',
          data: { type: 'Feature', geometry: { type: 'LineString', coordinates: trailCoords }, properties: {} },
        });
        m.addLayer({
          id: 'trail-route',
          type: 'line',
          source: 'trail-route',
          paint: {
            'line-color': '#2f9e66',
            'line-width': 4,
          },
        });

        const features: GeoJSON.Feature[] = [];
        if (origin) {
          features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [origin.lon, origin.lat] },
            properties: { role: 'origin', label: delivery.origin },
          });
        }
        if (dest) {
          features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [dest.lon, dest.lat] },
            properties: { role: 'dest', label: delivery.destination },
          });
        }
        if (pos) {
          features.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [pos.lon, pos.lat] },
            properties: { role: 'vehicle', label: delivery.vehicle },
          });
        }
        m.addSource('driver-pins', { type: 'geojson', data: { type: 'FeatureCollection', features } });
        m.addLayer({
          id: 'driver-pins-circle',
          type: 'circle',
          source: 'driver-pins',
          paint: {
            'circle-radius': ['match', ['get', 'role'], 'vehicle', 9, 7],
            'circle-color': [
              'match',
              ['get', 'role'],
              'vehicle',
              delivery.held ? '#d9534f' : delivery.status === 'delayed' ? '#d97706' : '#2f9e66',
              'dest',
              '#ff6b2b',
              '#53615b',
            ],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': dark ? '#111412' : '#ffffff',
          },
        });

        mapRef.current = m;
        setMapMode('Vector');
        fitMap(0);
      });
    }

    void init().catch(fail);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
      mapRef.current = null;
      m?.remove();
    };
  }, [offline, dark, delivery.id, delivery.status, delivery.held, delivery.origin, delivery.destination, delivery.vehicle, origin?.lat, origin?.lon, dest?.lat, dest?.lon, pos?.lat, pos?.lon, delivery.trail, fitMap, points.length]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const obs = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => mapRef.current?.resize());
    });
    obs.observe(el);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [mapMode]);

  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  const minLon = lons.length ? Math.min(...lons) - 0.18 : 75.2;
  const maxLon = lons.length ? Math.max(...lons) + 0.18 : 77.2;
  const minLat = lats.length ? Math.min(...lats) - 0.18 : 8.7;
  const maxLat = lats.length ? Math.max(...lats) + 0.18 : 11.9;
  const sx = (lon: number) => 48 + ((lon - minLon) / Math.max(0.05, maxLon - minLon)) * 424;
  const sy = (lat: number) => 272 - ((lat - minLat) / Math.max(0.05, maxLat - minLat)) * 224;

  const semanticVehicleColor = delivery.held
    ? 'var(--bad)'
    : delivery.status === 'delayed'
      ? 'var(--warn)'
      : 'var(--good)';

  return (
    <div className="drv-map-box">
      <div ref={ref} className="drv-map-canvas" style={{ display: mapMode === 'Vector' ? 'block' : 'none' }} />
      {mapMode !== 'Vector' && (
        <svg
          className="drv-schematic"
          viewBox="0 0 520 320"
          role="img"
          aria-label={`Route map from ${delivery.origin} to ${delivery.destination}`}
        >
          <g transform={`translate(260 160) scale(${zoomScale}) translate(-260 -160)`}>
            {origin && dest && (
              <line
                x1={sx(origin.lon)}
                y1={sy(origin.lat)}
                x2={sx(dest.lon)}
                y2={sy(dest.lat)}
                stroke="currentColor"
                strokeOpacity={0.28}
                strokeWidth={2.5}
                strokeDasharray="6 6"
              />
            )}
            {pos && dest && (
              <line
                x1={sx(pos.lon)}
                y1={sy(pos.lat)}
                x2={sx(dest.lon)}
                y2={sy(dest.lat)}
                stroke={delivery.held ? '#d9534f' : '#ff6b2b'}
                strokeWidth={3.5}
              />
            )}
            {delivery.trail && delivery.trail.length > 1 && (
              <polyline
                fill="none"
                stroke="#2f9e66"
                strokeWidth={3.5}
                points={delivery.trail.map((p) => `${sx(p.lon)},${sy(p.lat)}`).join(' ')}
              />
            )}
            {origin && (
              <g transform={`translate(${sx(origin.lon)},${sy(origin.lat)})`}>
                <circle r={6.5} fill="var(--ink2)" stroke="var(--surface)" strokeWidth={2} />
                <text y={-12} textAnchor="middle" className="drv-svg-label">
                  {delivery.origin}
                </text>
              </g>
            )}
            {dest && (
              <g transform={`translate(${sx(dest.lon)},${sy(dest.lat)})`}>
                <circle r={7.5} fill="#ff6b2b" stroke="var(--surface)" strokeWidth={2} />
                <text y={-13} textAnchor="middle" className="drv-svg-label">
                  {delivery.destination}
                </text>
              </g>
            )}
            {pos && (
              <g transform={`translate(${sx(pos.lon)},${sy(pos.lat)})`}>
                <circle r={9.5} fill={semanticVehicleColor} stroke="var(--surface)" strokeWidth={2.5} />
                <text y={21} textAnchor="middle" className="drv-svg-label drv-svg-strong">
                  {delivery.vehicle}
                </text>
              </g>
            )}
          </g>
        </svg>
      )}

      {(() => {
        const nextStep =
          road?.steps.find((st) => st.distanceM >= 40) ?? road?.steps[0];
        const distLabel = nextStep
          ? nextStep.distanceM >= 1000
            ? `${(nextStep.distanceM / 1000).toFixed(1)} km`
            : `${Math.max(50, Math.round(nextStep.distanceM / 10) * 10)} m`
          : road
            ? `${road.km.toFixed(0)} km`
            : `${delivery.distanceKm} km`;
        const TurnIcon =
          nextStep?.modifier?.includes('left')
            ? CornerUpLeft
            : nextStep?.modifier?.includes('right')
              ? CornerUpRight
              : ArrowUp;
        return (
          <div className="drv-map-top">
            {mapMode === 'Vector' && (nextStep || nav3d) ? (
              <div className="drv-nav-banner">
                <TurnIcon size={22} />
                <div>
                  <strong className="mono">{distLabel}</strong>
                  <span>{nextStep?.name || delivery.destination}</span>
                </div>
              </div>
            ) : (
              <span className="drv-map-pill">
                <Compass size={13} />
                {mapMode === 'Vector' ? 'Trip map' : 'Schematic Corridor Fallback'}
              </span>
            )}
            <span className="drv-map-pill">{freshnessLabel(now, delivery.lastPingAt ?? delivery.position?.observedAt)}</span>
          </div>
        );
      })()}

      <div className="drv-map-controls">
        {mapMode === 'Vector' && pos && (
          <button
            type="button"
            className={`drv-map-btn${nav3d ? ' is-active' : ''}`}
            title="Toggle 3D turn-by-turn navigation camera"
            onClick={() => {
              const next = !nav3d;
              setNav3d(next);
              const m = mapRef.current;
              if (!m) return;
              if (next) {
                const focus = snappedRef.current ?? [pos.lon, pos.lat];
                const target = dest ?? pos;
                const dLon = ((target.lon - focus[0]) * Math.PI) / 180;
                const lat1 = (focus[1] * Math.PI) / 180;
                const lat2 = (target.lat * Math.PI) / 180;
                const y = Math.sin(dLon) * Math.cos(lat2);
                const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
                const bearing = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
                m.flyTo({ center: focus, zoom: 13.8, pitch: 58, bearing, duration: 750 });
              } else {
                m.easeTo({ pitch: 0, bearing: 0, duration: 400 });
                fitMap(450);
              }
            }}
          >
            <Navigation size={15} />
            <span>{nav3d ? 'Overview' : 'Navigate 3D'}</span>
          </button>
        )}
        <button
          type="button"
          className="drv-map-btn"
          title="Recenter route"
          onClick={() => {
            setNav3d(false);
            if (mapMode === 'Vector') {
              mapRef.current?.easeTo({ pitch: 0, bearing: 0, duration: 300 });
              fitMap();
            } else {
              setZoomScale(1);
            }
          }}
        >
          <LocateFixed size={15} />
          <span>Recenter</span>
        </button>
        <button
          type="button"
          className="drv-map-btn"
          aria-label="Zoom in"
          onClick={() => (mapMode === 'Vector' ? mapRef.current?.zoomIn() : setZoomScale((z) => Math.min(2, z + 0.25)))}
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          className="drv-map-btn"
          aria-label="Zoom out"
          onClick={() => (mapMode === 'Vector' ? mapRef.current?.zoomOut() : setZoomScale((z) => Math.max(0.75, z - 0.25)))}
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          className="drv-map-btn"
          onClick={() => setOffline((v) => !v)}
        >
          {offline ? 'Vector' : 'Schematic'}
        </button>
      </div>

      <div className="drv-map-attr">
        <span>
          {mapMode === 'Vector'
            ? road
              ? `© OpenStreetMap · OpenFreeMap · OSRM road route (${road.km.toFixed(0)} km · ${road.minutes} min)`
              : '© OpenStreetMap · OpenFreeMap · Schematic routes (routing unavailable)'
            : 'Schematic GPS corridor · Offline fallback'}
        </span>
      </div>
    </div>
  );
}

export function DriverView({
  modeLabel,
  client,
  name,
  logout,
  notify,
  switchDemoRole,
}: {
  modeLabel: string;
  client: UiClient;
  name: string;
  logout: () => void;
  notify: (message: string) => void;
  switchDemoRole?: (role: DemoRoleKey) => Promise<void>;
}) {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const [state, setState] = useState<{ deliveries: Delivery[]; now: string }>();
  const [selectedId, setSelectedId] = useState<string>('');
  const [note, setNote] = useState('');
  const [issue, setIssue] = useState<DeliveryIssue>();
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>('');

  const load = useCallback(async () => {
    try {
      const next = await client.delivery();
      setState(next);
      setSelectedId((prev) =>
        next.deliveries.some((d) => d.id === prev) ? prev : (next.deliveries[0]?.id ?? ''),
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not load assigned delivery');
    }
  }, [client]);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 15000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  const job = state?.deliveries.find((d) => d.id === selectedId) ?? state?.deliveries[0];
  const tempBreach = Boolean(
    job &&
      job.temperatureC != null &&
      job.cargo.some((c) => job.temperatureC! < c.min || job.temperatureC! > c.max),
  );
  const visibleIssues = DELIVERY_ISSUES.filter((x) => x !== 'Vehicle problem');

  const handleStatus = async (action: DeliveryStatusAction) => {
    if (!job || busy) return;
    setBusy(true);
    setFeedback('');
    try {
      const res = await client.deliveryStatus(job.id, action, note.trim() || undefined);
      const msg =
        res.status === 'arrived'
          ? 'Arrival logged. Destination dock verification controls official receipt credit.'
          : 'Trip started — active transit monitoring enabled.';
      setFeedback(msg);
      notify(msg);
      setNote('');
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Status update blocked');
    } finally {
      setBusy(false);
    }
  };

  const handleReport = async () => {
    if (!job || !issue || busy) return;
    setBusy(true);
    setFeedback('');
    try {
      await client.report(job.id, issue);
      const msg = `Reported "${issue}" to Supervisor and Dispatch.`;
      setFeedback(msg);
      notify(msg);
      setReporting(false);
      setIssue(undefined);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to send issue report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="drv-shell">
      <header className="drv-header">
        <div className="drv-brand">
          <div className="drv-mark">A</div>
          <div>
            <strong>Aethron Driver</strong>
            <div className="drv-sub">
              <span>{name}</span>
              <span>·</span>
              <span className={modeLabel === 'Live Operations' ? 'drv-mode-live' : 'drv-mode-sim'}>{modeLabel}</span>
            </div>
          </div>
        </div>
        <div className="drv-header-actions">
          {switchDemoRole && (
            <select
              aria-label="Switch simulation role"
              className="drv-role-select"
              value="driver"
              onChange={(e) => void switchDemoRole(e.target.value as DemoRoleKey)}
            >
              <option value="driver">Driver</option>
              <option value="supervisor">Supervisor</option>
              <option value="dispatcher">Dispatcher</option>
              <option value="buyer">Warehouse</option>
            </select>
          )}
          <button
            type="button"
            className="drv-icon-btn"
            aria-label="Toggle color theme"
            onClick={() => setDark((d) => !d)}
          >
            {dark ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button type="button" className="drv-btn-ghost" onClick={logout}>
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      {state && state.deliveries.length > 1 && (
        <div className="drv-switcher" role="tablist" aria-label="Assigned deliveries">
          {state.deliveries.map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={d.id === job?.id}
              className={`drv-tab ${d.id === job?.id ? 'is-active' : ''}`}
              onClick={() => {
                setSelectedId(d.id);
                setFeedback('');
              }}
            >
              <Truck size={14} />
              <span>
                {d.id} · {d.destination}
              </span>
              <span className={`drv-chip ${d.held ? 'is-bad' : d.status === 'delayed' ? 'is-warn' : ''}`}>
                {d.held ? 'HOLD' : d.status.replace('_', ' ')}
              </span>
            </button>
          ))}
        </div>
      )}

      {!state ? (
        <div className="drv-empty">Loading assigned trip…</div>
      ) : !job ? (
        <div className="drv-empty">
          <strong>No active delivery assigned</strong>
          <p>Stay on standby. New dispatch assignments appear here automatically.</p>
        </div>
      ) : (
        <div className="drv-grid">
          <section className="drv-map-col">
            <DriverMap delivery={job} now={state.now} dark={dark} />
          </section>

          <section className="drv-panel-col">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={job.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                style={{ display: 'grid', gap: 14 }}
              >
            {(job.held || tempBreach) && (
              <div className="drv-alert" role="alert">
                <ShieldAlert size={20} />
                <div>
                  <strong>
                    {job.held ? 'Quality Hold — Do Not Hand Over Cargo' : 'Cold-Chain Temperature Breach'}
                  </strong>
                  <p>
                    {job.held
                      ? 'Stop safely. Supervisor clearance is mandatory before releasing any cargo at the destination dock.'
                      : 'Cargo reading is outside safe band. Pull over to inspect reefer unit and alert Supervisor.'}
                  </p>
                </div>
              </div>
            )}

            <div className="drv-card">
              <div className="drv-row-between">
                <span className="drv-kicker">
                  {job.id} · {job.vehicle}
                </span>
                <span className={`drv-status is-${job.held ? 'held' : job.status}`}>
                  {job.held ? 'Quality hold' : job.status.replace('_', ' ')}
                </span>
              </div>
              <div className="drv-route-headline">
                <div>
                  <span className="drv-label">Origin</span>
                  <strong>{job.origin}</strong>
                </div>
                <Navigation size={16} className="drv-arrow" />
                <div>
                  <span className="drv-label">Destination</span>
                  <strong>{job.destination}</strong>
                </div>
              </div>
              <div className="drv-metrics-row">
                <div>
                  <span className="drv-label">Distance</span>
                  <strong>{job.distanceKm} km</strong>
                </div>
                <div>
                  <span className="drv-label">Depart</span>
                  <strong>{formatClock(job.departAt)}</strong>
                </div>
                <div>
                  <span className="drv-label">Target ETA</span>
                  <strong>{formatClock(job.etaAt)}</strong>
                </div>
              </div>
              {job.instructions && <p className="drv-instructions">{job.instructions}</p>}
            </div>

            <div className="drv-card">
              <div className="drv-row-between">
                <span className="drv-kicker">
                  <Thermometer size={14} /> Cargo & Cold Chain
                </span>
                <strong className={`drv-temp ${tempBreach || job.held ? 'is-bad' : 'is-good'}`}>
                  {job.temperatureC != null ? `${job.temperatureC.toFixed(1)} °C` : '—'}
                </strong>
              </div>
              <div className="drv-cargo-list">
                {job.cargo.map((c, idx) => (
                  <div key={idx} className="drv-cargo-item">
                    <span>
                      {c.name} · <strong>{c.qty} {c.unit}</strong>
                    </span>
                    <span className="drv-band">
                      {c.min}–{c.max} °C
                    </span>
                  </div>
                ))}
              </div>
              <div className="drv-ping-meta">
                <MapPin size={13} />
                <span>
                  {job.position
                    ? `${job.position.lat.toFixed(4)}, ${job.position.lon.toFixed(4)} (${freshnessLabel(state.now, job.lastPingAt)})`
                    : 'No GPS coordinates yet'}
                </span>
              </div>
            </div>

            <div className="drv-card">
              <span className="drv-kicker">Trip Actions</span>
              {job.status === 'planned' && (
                <button
                  type="button"
                  className="drv-action-primary"
                  disabled={busy}
                  onClick={() => void handleStatus('start_trip')}
                >
                  <CheckCircle2 size={17} />
                  <span>{busy ? 'Starting…' : 'Start trip'}</span>
                </button>
              )}
              {(job.status === 'in_transit' || job.status === 'delayed') && (
                <>
                  <input
                    className="drv-input"
                    type="text"
                    maxLength={180}
                    placeholder="Optional arrival or dock handoff note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={busy || job.held}
                  />
                  <button
                    type="button"
                    className="drv-action-primary"
                    disabled={busy || job.held}
                    onClick={() => void handleStatus('mark_arrived')}
                  >
                    <CheckCircle2 size={17} />
                    <span>
                      {job.held
                        ? 'Handover blocked (Quality hold — supervisor clearance required)'
                        : busy
                          ? 'Updating…'
                          : 'Mark arrived at dock'}
                    </span>
                  </button>
                </>
              )}
              {job.status === 'arrived' && (
                <div className="drv-arrived-note">
                  <CheckCircle2 size={16} />
                  <span>
                    Arrived at {formatClock(job.arrivedAt)}. Official quantity credit is recorded after receiving inspection.
                  </span>
                </div>
              )}

              {!reporting ? (
                <button
                  type="button"
                  className="drv-action-secondary"
                  disabled={busy}
                  onClick={() => {
                    setReporting(true);
                    setFeedback('');
                  }}
                >
                  <AlertTriangle size={16} />
                  <span>Report an issue</span>
                </button>
              ) : (
                <div className="drv-issue-box">
                  <div className="drv-issue-grid">
                    {visibleIssues.map((item) => (
                      <button
                        key={item}
                        type="button"
                        className={`drv-issue-pill ${issue === item ? 'is-selected' : ''}`}
                        onClick={() => setIssue(item)}
                        disabled={busy}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <div className="drv-issue-footer">
                    <button
                      type="button"
                      className="drv-action-primary"
                      disabled={!issue || busy}
                      onClick={() => void handleReport()}
                    >
                      <Send size={15} />
                      <span>{busy ? 'Sending…' : 'Send report'}</span>
                    </button>
                    <button
                      type="button"
                      className="drv-btn-ghost"
                      disabled={busy}
                      onClick={() => {
                        setReporting(false);
                        setIssue(undefined);
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {feedback && (
                <div className="drv-feedback" role="status" aria-live="polite">
                  {feedback}
                </div>
              )}
            </div>
              </motion.div>
            </AnimatePresence>
          </section>
        </div>
      )}
    </div>
  );
}
