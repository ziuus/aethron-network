import * as Slider from '@radix-ui/react-slider';
import { Truck, Warehouse } from 'lucide-react';
import { fetchCachedRoad, type Road } from './routing';
import { useEffect, useRef, useState } from 'react';
import type { NetworkSnapshot, RecoveryPlan, Shipment } from '@sc/contracts';
import { bbox } from '@turf/bbox';
import { point, trail, utc, type XY } from '@sc/ui';
import type { Map as GLMap } from 'maplibre-gl';
import type { MapboxOverlay } from '@deck.gl/mapbox';

export default function Geo({
  s,
  sh,
  plan,
  dark,
  select,
  selected,
}: {
  s: NetworkSnapshot;
  sh?: Shipment;
  plan?: RecoveryPlan;
  dark: boolean;
  select: (id: string) => void;
  selected: string;
}) {
  const ref = useRef<HTMLDivElement>(null),
    map = useRef<GLMap | null>(null),
    overlay = useRef<MapboxOverlay | null>(null);
  const [attempt, retry] = useState(0);
  const [mode, modeSet] = useState('Loading'),
    [offline, toggle] = useState(false),
    [zoom, scale] = useState(1),
    [paths, show] = useState(true),
    [heat, risk] = useState(true),
    [angle, tilt] = useState(false),
    [filter, setFilter] = useState<'all' | 'healthy' | 'delayed' | 'hold'>('all');
  const [frame, seek] = useState<number | null>(null),
    [play, playing] = useState(false);
  const samples = trail(s, sh?.id ?? '');
  const i = Math.min(frame ?? samples.length - 1, samples.length - 1);
  const gps = samples[i]?.xy ?? (sh?.position ? point(sh.position) : undefined);
  const sites = s.locations.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lon));
  const loc = (id?: string) => sites.find((x) => x.id === id);
  const src = loc(sh?.originLocationId),
    dst = loc(sh?.destinationLocationId);
  const [road, setRoad] = useState<Road>();
  const proxy = (window as Window & { __SC_CONFIG__?: { osrmPath?: string } }).__SC_CONFIG__?.osrmPath ?? '/osrm';
  useEffect(() => {
    setRoad(undefined);
    if (!proxy || !src || !dst || offline) return;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 4500);
    async function route() {
      try {
        const result = await fetchCachedRoad(proxy!, location.origin, point(src!), point(dst!), ac.signal);
        if (result && !ac.signal.aborted) setRoad(result);
      } catch {
        /* Keep the labeled schematic if the optional proxy is down. */
      }
    }
    void route();
    return () => {
      ac.abort();
      clearTimeout(timer);
    };
  }, [proxy, src?.id, dst?.id, offline]);
  const pins: { id: string; xy: XY; name: string; truck: boolean; state: 'hub' | 'healthy' | 'delayed' | 'hold' }[] =
    sites.map((l) => ({ id: l.id, xy: point(l), name: l.name, truck: false, state: 'hub' }));
  for (const vehicle of s.shipments) {
    const vehicleState = vehicle.qualityHold ? 'hold' : vehicle.status === 'delayed' ? 'delayed' : 'healthy';
    if (filter !== 'all' && filter !== vehicleState) continue;
    const active = vehicle.id === sh?.id;
    const xy = active ? gps : vehicle.position ? point(vehicle.position) : undefined;
    if (xy)
      pins.push({
        id: vehicle.id,
        xy,
        name:
          vehicle.vehicleId +
          (heat ? ' · ' + ((active ? samples[i]?.temp : undefined) ?? vehicle.temperatureC ?? '—') + '°C' : ''),
        truck: true,
        state: vehicleState,
      });
  }
  const arcs = plan?.validation?.passed
    ? plan.actions.flatMap((a) =>
        a.kind === 'reallocate' && loc(a.fromLocationId) && loc(a.toLocationId)
          ? [{ from: point(loc(a.fromLocationId)!), to: point(loc(a.toLocationId)!), qty: a.qty }]
          : [],
      )
    : [];
  const lines: XY[][] = paths
    ? [
        ...(src && dst ? [road?.path ?? [point(src), point(dst)]] : []),
        ...(i > 0 ? [samples.slice(0, i + 1).map((t) => t.xy)] : []),
      ]
    : [];
  const [west, south, east, north] = pins.length
    ? bbox({ type: 'MultiPoint', coordinates: pins.map((p) => p.xy) })
    : [0, 0, 1, 1];
  const fit = (duration?: number) => {
    scale(1);
    if (pins.length)
      map.current?.fitBounds(
        [
          [west, south],
          [east, north],
        ],
        {
          padding:
            innerWidth > 1100
              ? { left: 80, right: 355, top: 95, bottom: 110 }
              : innerWidth < 746
                ? { left: 38, right: 62, top: 62, bottom: 86 }
                : 65,
          duration: duration ?? (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 480),
          maxZoom: 13,
        },
      );
  };
  useEffect(() => {
    if (mode !== 'Vector' || !map.current) return;
    const settle = setTimeout(() => fit(), 160);
    return () => clearTimeout(settle);
  }, [mode]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let width = el.clientWidth;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => map.current?.resize());
      if (Math.abs(el.clientWidth - width) < 80) return;
      width = el.clientWidth;
      clearTimeout(timer);
      timer = setTimeout(() => fit(0), 120);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [mode, pins.length]);
  useEffect(() => {
    seek(null);
    playing(false);
  }, [sh?.id]);
  useEffect(() => {
    if (!play) return;
    const timer = setTimeout(() => {
      if (i >= samples.length - 1) {
        playing(false);
        seek(null);
      } else seek(i + 1);
    }, 950);
    return () => clearTimeout(timer);
  }, [play, i, samples.length]);
  useEffect(() => {
    if (offline || !sites.length) {
      modeSet('Schematic');
      return;
    }
    let disposed = false;
    let m: GLMap | undefined;
    const controller = new AbortController();
    const fail = () => {
      if (!disposed) {
        modeSet('Schematic');
        map.current = null;
        overlay.current = null;
        m?.remove();
        m = undefined;
        controller.abort();
      }
    };
    const timeout = setTimeout(fail, 18000);
    tilt(false);
    modeSet('Loading');
    async function start() {
      const [gl, deck, tiles] = await Promise.all([
        import('maplibre-gl'),
        import('@deck.gl/mapbox'),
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
              '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>',
          },
        },
        layers: [
          { id: 'land', type: 'background', paint: { 'background-color': dark ? '#292a29' : '#eeeae3' } },
          {
            id: 'green',
            type: 'fill',
            source: 'osm',
            'source-layer': 'landcover',
            paint: { 'fill-color': dark ? '#29332e' : '#dce5d6' },
          },
          {
            id: 'water',
            type: 'fill',
            source: 'osm',
            'source-layer': 'water',
            paint: { 'fill-color': dark ? '#151d22' : '#c1d6dc' },
          },
          {
            id: 'road',
            type: 'line',
            source: 'osm',
            'source-layer': 'transportation',
            paint: {
              'line-color': dark ? '#474a49' : '#fff',
              'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.6, 14, 3],
            },
          },
          {
            id: 'buildings',
            type: 'fill-extrusion',
            source: 'osm',
            'source-layer': 'building',
            minzoom: 14,
            paint: {
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 5],
              'fill-extrusion-color': dark ? '#3c4751' : '#ddd6ca',
            },
          },
        ],
      };
      m = new gl.Map({
        container: ref.current,
        style,
        attributionControl: { compact: true },
        center: [76.2, 10.5],
        zoom: 9,
      });
      map.current = m;
      m.once('style.load', () => {
        if (!m || disposed) return;
        clearTimeout(timeout);
        fit();
        const layer = new deck.MapboxOverlay({ interleaved: false, layers: [] });
        m.addControl(layer);
        overlay.current = layer;
        modeSet('Vector');
      });
      m.on('webglcontextlost', fail);
      m.on('error', (e) => {
        if (e.error.message.includes('fetch') || e.error.message.includes('Worker failed')) fail();
      });
    }
    start().catch((err) => {
      console.warn('Map startup', String(err));
      fail();
    });
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timeout);
      overlay.current = null;
      map.current = null;
      m?.remove();
    };
  }, [offline, dark, sites.length, attempt]);
  useEffect(() => {
    if (mode !== 'Vector' || !map.current) return;
    const target = pins.find((p) => p.id === selected);
    if (!target) return;
    if (
      !map.current.getBounds().contains(target.xy) ||
      (innerWidth > 1100 && map.current.project(target.xy).x > map.current.getContainer().clientWidth - 315)
    )
      map.current.panTo(target.xy, { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350 });
  }, [selected, mode]);
  const [, redraw] = useState(0);
  useEffect(() => {
    const m = map.current;
    if (!m || mode !== 'Vector') return;
    const draw = () => redraw((n) => n + 1);
    m.on('move', draw);
    m.on('resize', draw);
    draw();
    return () => {
      m.off('move', draw);
      m.off('resize', draw);
    };
  }, [mode]);
  useEffect(() => {
    const o = overlay.current;
    if (!o) return;
    let live = true;
    import('@deck.gl/layers').then(({ ArcLayer, PathLayer }) => {
      if (live)
        o.setProps({
          layers: [
            new PathLayer<XY[]>({
              id: 'telemetry',
              data: lines,
              getPath: (p) => p,
              getColor: (_, x) => (x.index ? [234, 88, 12] : [98, 125, 155]),
              widthUnits: 'pixels',
              getWidth: 3,
            }),
            new ArcLayer<(typeof arcs)[number]>({
              id: 'transfers',
              data: paths ? arcs : [],
              getSourcePosition: (a) => a.from,
              getTargetPosition: (a) => a.to,
              getSourceColor: [245, 133, 40],
              getTargetColor: [220, 68, 13],
              getWidth: 4,
              transitions: matchMedia('(prefers-reduced-motion: reduce)').matches
                ? {}
                : { getWidth: { duration: 540, enter: () => [0] } },
            }),
          ],
        });
    });
    return () => {
      live = false;
    };
  }, [mode, paths, plan?.id, sh?.id, i, s.version, road]);
  function project(xy: XY) {
    if (map.current && mode === 'Vector') {
      const p = map.current.project(xy);
      return [(p.x / (ref.current?.clientWidth || 1)) * 100, (p.y / (ref.current?.clientHeight || 1)) * 100];
    }
    return [
      (innerWidth > 1100 ? 34 : 50) +
        ((xy[0] - west) / (east - west || 1) - 0.5) * (innerWidth > 1100 ? 52 : 68) * zoom,
      50 - ((xy[1] - south) / (north - south || 1) - 0.5) * 70 * zoom,
    ];
  }

  return (
    <>
      <div className="tools">
        <button onClick={() => fit()}>Recenter</button>
        {(['all', 'healthy', 'delayed', 'hold'] as const).map((kind) => (
          <button
            key={kind}
            aria-pressed={filter === kind}
            onClick={() => setFilter(kind)}
          >
            {kind === 'all' ? 'All vehicles' : kind === 'healthy' ? 'Healthy' : kind === 'delayed' ? 'Delayed' : 'Hold'}
          </button>
        ))}
        {[1, -1].map((n) => (
          <button
            key={n}
            aria-label={n === 1 ? 'Zoom in' : 'Zoom out'}
            onClick={() =>
              map.current
                ? map.current.zoomTo(map.current.getZoom() + n)
                : scale((v) => Math.max(0.5, Math.min(3, v + n * 0.2)))
            }
          >
            {n === 1 ? '+' : '−'}
          </button>
        ))}
        <button aria-pressed={paths} onClick={() => show(!paths)}>
          Routes
        </button>
        <button aria-pressed={heat} onClick={() => risk(!heat)}>
          Temperature
        </button>
        {mode === 'Vector' && (
          <button
            aria-pressed={angle}
            onClick={() => {
              map.current?.setPitch(angle ? 0 : 45);
              tilt(!angle);
            }}
          >
            Perspective
          </button>
        )}
        <button
          onClick={() => {
            toggle(mode !== 'Schematic');
            retry((n) => n + 1);
          }}
        >
          {mode === 'Schematic' ? 'Retry tiles' : 'Offline'}
        </button>
      </div>
      <div className="geo">
        <div className="base" ref={ref} />
        {!pins.length && <p>No positions available</p>}
        {mode !== 'Vector' && (
          <svg className="network" viewBox="0 0 100 100" preserveAspectRatio="none">
            {[...lines, ...(paths ? arcs.map((a) => [a.from, a.to]) : [])].map((l, j) => (
              <polyline
                key={j}
                fill="none"
                stroke={j ? '#ea580c' : '#8290a2'}
                strokeDasharray={j ? '' : '6 5'}
                vectorEffect="non-scaling-stroke"
                strokeWidth="3"
                points={l.map((p) => project(p).join(',')).join(' ')}
              />
            ))}
          </svg>
        )}
        {pins.map((p) => {
          const [x, y] = project(p.xy);
          const active = p.id === selected;
          return (
            <button
              key={p.id}
              title={p.name + ' · ' + p.xy.join(', ')}
              className={'pin ' + (p.truck ? 'truck ' + p.state : '') + (active ? ' is-active' : '')}
              style={{
                left: x + '%',
                top: y + '%',
                marginTop: p.truck ? -18 : 0,
                padding: p.truck && !active ? '4px 7px' : undefined,
                zIndex: active ? 9 : p.truck ? 5 : 2,
              }}
              aria-pressed={active}
              onClick={() => select(p.id)}
            >
              {p.truck ? <Truck size={14} /> : <Warehouse size={13} />}
              {p.truck ? (active ? p.name : null) : active ? p.id : null}
            </button>
          );
        })}
      </div>
      <small>
        {mode === 'Vector' ? 'OpenFreeMap' : mode === 'Loading' ? 'Basemap loading' : 'Offline schematic'} ·{' '}
        {road ? 'Road advisory · ' + road.km.toFixed(1) + ' km · ' + road.minutes + ' min' : 'Schematic routes (no routing service)'} ·{' '}
        {gps ? s.mode==='live'?'Recorded GPS': (samples.length > 1 ? 'Simulated GPS' : 'Simulated position · No trail') : 'No GPS'}
      </small>
      {samples.length > 1 && (
        <div className="tools">
          <button
            onClick={() => {
              if (!play && i === samples.length - 1) seek(0);
              playing(!play);
            }}
          >
            {play ? 'Pause' : 'Replay GPS'}
          </button>
          {/* Origin UI slider, controlled by recorded sample index (origin.LICENSE). */}
          <Slider.Root
            className="scrub"
            min={0}
            max={Math.max(1, samples.length - 1)}
            value={[i]}

            onValueChange={([index]) => {
              playing(false);
              seek(index);
            }}
          >
            <Slider.Track className="scrub-track">
              <Slider.Range className="scrub-range" />
            </Slider.Track>
            <Slider.Thumb
              aria-label="GPS sample"
              aria-valuetext={utc(samples[i].at) + ' UTC'}
              className="scrub-thumb"
            />
          </Slider.Root>
          {utc(samples[i].at)} UTC · {gps?.map((x) => x.toFixed(4)).join(', ')}
          <button
            onClick={() => {
              playing(false);
              seek(null);
            }}
          >
            Latest
          </button>
        </div>
      )}
    </>
  );
}
