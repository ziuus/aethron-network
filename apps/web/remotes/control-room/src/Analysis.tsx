import { useEffect, useRef, useState } from 'react';
import { init, use, type EChartsCoreOption } from 'echarts/core';
import { BarChart, ScatterChart, SankeyChart } from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  LegendComponent,
  MarkAreaComponent,
  ToolboxComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { NetworkSnapshot, RecoveryPlan, Requirement, Shipment } from '@sc/contracts';
import { allocation, stock, utc } from '@sc/ui';
use([
  CanvasRenderer,
  BarChart,
  ScatterChart,
  SankeyChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  LegendComponent,
  MarkAreaComponent,
  ToolboxComponent,
]);
type Props = {
  s: NetworkSnapshot;
  plan?: RecoveryPlan;
  req: Requirement;
  sh?: Shipment;
  panel: string;
  dark: boolean;
  pick: (id: string) => void;
  focus: (id: string) => void;
};
const orange = '#f46a35',
  green = '#499777',
  red = '#d76052',
  grey = '#999994';
function Chart({
  options,
  dark,
  click,
}: {
  options: EChartsCoreOption;
  dark: boolean;
  click?: (name: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inspect = useRef(click);
  inspect.current = click;
  const instance = useRef<ReturnType<typeof init> | null>(null);
  const signature = JSON.stringify(options);
  useEffect(() => {
    const el = ref.current!;
    const chart = init(el);
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => chart.resize());
    });
    observer.observe(el);
    instance.current = chart;
    chart.on('click', (e) => inspect.current?.(e.name));
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      chart.dispose();
    };
  }, []);
  useEffect(() => {
    const chart = instance.current;
    if (!chart) return;
    chart.setOption({
      animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
      animationDuration: 470,
      animationDurationUpdate: 400,
      textStyle: { fontFamily: 'Manrope Variable', color: dark ? '#dadad5' : '#435064' },
      color: [green, orange, grey, red],

      toolbox: { feature: { saveAsImage: { title: 'Export PNG', backgroundColor: dark ? '#1b1b1a' : 'white' } } },
      grid: { left: 60, right: 32, top: 52, bottom: 66 },
      ...options,
      tooltip: {
        trigger: 'item',
        renderMode: 'richText',
        confine: true,
        padding: 13,
        borderWidth: 0,
        backgroundColor: dark ? '#303632' : '#fff',
        textStyle: { fontFamily: 'Manrope Variable', color: dark ? '#fafbf9' : '#20211f' },
        ...(options.tooltip as object),
      },
    });
  }, [signature, dark]);
  return <div ref={ref} style={{ height: 'clamp(320px,42vh,530px)', width: '100%' }} />;
}
export default function Analysis({ s, plan, sh, req, panel, dark, pick, focus }: Props) {
  const [sku, setSku] = useState(''),
    [inspect, show] = useState('');
  const data = stock(s);
  const stages = allocation(req, plan);
  const axis = {
    axisLabel: { color: dark ? '#b9b9b3' : '#465467' },
    splitLine: { lineStyle: { color: dark ? '#343431' : '#ebeae6' } },
  };
  if (panel === 'Temperature') {
    if (!sh) return <p>No shipment selected</p>;
    const samples = s.readings?.[sh.id] ?? [],
      products = s.products.filter((p) => sh.cargo.some((c) => c.productId === p.id)),
      p = products.find((p) => p.id === sku) ?? products[0];
    if (!p || !samples.length)
      return (
        <p>
          No recorded readings for {sh.id}.{' '}
          {s.mode === 'live' ? 'Send authenticated telemetry to /api/v1/telemetry.' : 'Run a shipment scenario in Demo.'}
        </p>
      );
    const outside = (t: number) => t > p.tempMaxC || t < p.tempMinC;
    return (
      <>
        <h3>{sh.id} · Recorded temperature</h3>
        <div className="tools">
          {products.map((x) => (
            <button key={x.id} aria-pressed={p.id === x.id} onClick={() => setSku(x.id)}>
              {x.name}
            </button>
          ))}
          <small>
            Safe band {p.tempMinC}–{p.tempMaxC} °C · {samples.filter((x) => outside(x.tempC)).length} outside
          </small>
        </div>
        <Chart
          dark={dark}
          options={{
            useUTC: true,
            tooltip: { trigger: 'axis', axisPointer: { type: 'cross' }, renderMode: 'richText' },
            xAxis: {
              ...axis,
              type: 'time',
              axisLabel: { ...axis.axisLabel, formatter: '{HH}:{mm}:{ss}', hideOverlap: true },
            },
            yAxis: {
              ...axis,
              type: 'value',
              name: '°C',
              min: Math.min(p.tempMinC, ...samples.map((x) => x.tempC)) - 1,
              max: Math.max(p.tempMaxC, ...samples.map((x) => x.tempC)) + 1,
            },
            dataZoom: [{ type: 'inside' }, { type: 'slider', height: 18 }],
            series: [
              {
                name: '°C',
                type: 'scatter',
                symbolSize: 15,
                markArea: {
                  silent: true,
                  itemStyle: { color: '#16966921' },
                  data: [[{ yAxis: p.tempMinC }, { yAxis: p.tempMaxC }]],
                },
                data: samples.map((r) => ({
                  value: [Date.parse(r.observedAt), r.tempC],
                  itemStyle: {
                    color: outside(r.tempC) ? red : green,
                    borderWidth: 2,
                    borderColor: dark ? '#222' : 'white',
                    shadowBlur: 8,
                    shadowColor: '#12211725',
                  },
                })),
              },
            ],
          }}
        />
        <p>
          Last reading {Math.max(0, Math.round((Date.parse(s.now) - Date.parse(samples.at(-1)!.observedAt)) / 1000))} s
          ago · {sh.qualityHold ? 'Held for review' : 'No hold'}
        </p>
        <details>
          <summary>Observations · UTC</summary>
          {samples.map((r, i) => (
            <p key={i}>
              {r.observedAt} · {r.tempC} °C · {outside(r.tempC) ? 'Excursion' : 'In range'}{' '}
              {i > 0 && Date.parse(r.observedAt) - Date.parse(samples[i - 1].observedAt) > 900000
                ? ' · Gap over 15 min'
                : ''}
            </p>
          ))}
        </details>
      </>
    );
  }
  if (panel === 'Stock') {
    const labels = data.map((h) => h.locationId + ' / ' + h.batchId);
    return (
      <>
        <h3>Stock by lot</h3>
        <small>Each bar is a share of one lot. Select a bar to inspect the site.</small>
        <Chart
          dark={dark}
          click={(n) => {
            const h = data[labels.indexOf(n)];
            if (h) {
              focus(h.locationId);
              show(n + ' · ' + h.donor + ' transferable');
            }
          }}
          options={{
            legend: { top: 4, textStyle: axis.axisLabel },
            grid: { left: 128, right: 20, bottom: 32 },
            xAxis: { ...axis, type: 'value', max: 100, axisLabel: { ...axis.axisLabel, formatter: '{value}%' } },
            yAxis: {
              type: 'category',
              data: labels,
              axisLabel: { ...axis.axisLabel, width: 110, overflow: 'truncate' },
            },
            series: (['free', 'reserved', 'encumbered', 'blocked'] as const).map((k) => ({
              type: 'bar',
              itemStyle: { borderRadius: [5, 5, 0, 0] },
              stack: 'lot',
              name: k,
              barMaxWidth: 25,
              data: data.map((h) => (h.onHand ? +((100 * h[k]) / h.onHand).toFixed(2) : 0)),
            })),
          }}
        />
        <p>{inspect}</p>
        <table>
          <thead>
            <tr>
              {['Site / lot', 'Free', 'Reserved', 'Committed', 'Blocked', 'Donor'].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((h, i) => (
              <tr key={labels[i]}>
                <td>{labels[i]}</td>
                {[h.free, h.reserved, h.encumbered, h.blocked, h.donor].map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  if (panel === 'Flow') {
    const links: { source: string; target: string; value: number; lineStyle: { color: string } }[] = [];
    const add = (source: string, target: string, value: number, color: string) => {
      if (value > 0) links.push({ source, target, value, lineStyle: { color } });
    };
    add('Verified', req.id, stages.verified, green);
    let left = stages.proposed;
    for (const a of plan?.actions ?? []) {
      const qty = Math.min(
        left,
        a.expectedService.filter((e) => e.requirementId === req.id).reduce((n, v) => n + v.qty, 0),
      );
      left -= qty;
      const source = a.kind === 'reallocate' ? a.fromLocationId : a.kind;
      const status = plan?.dispatch?.length
        ? 'Dispatched'
        : plan?.reservation?.status === 'reserved'
          ? 'Reserved'
          : 'Proposed';
      add(source, status, qty, orange);
      add(status, req.id, qty, orange);
    }
    add('Unallocated', req.id, stages.uncovered, grey);
    const names = [...new Set(links.flatMap((l) => [l.source, l.target]))];
    return (
      <>
        <h3>
          {req.customer} · {req.qtyRequested} {req.productId}
        </h3>
        <p>
          {stages.verified} verified · {stages.proposed} in selected option · {stages.outstanding} outstanding
        </p>
        <Chart
          dark={dark}
          click={(n) => {
            show(n);
            if (s.locations.some((l) => l.id === n)) focus(n);
          }}
          options={{
            series: [
              {
                type: 'sankey',
                animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
                left: 12,
                right: 92,
                top: 50,
                bottom: 30,
                nodeWidth: 10,
                nodeGap: 28,
                label: { color: axis.axisLabel.color },
                data: names.map((name) => ({
                  name,
                  itemStyle: { color: links.find((l) => l.source === name)?.lineStyle.color ?? grey },
                })),
                links,
                lineStyle: { opacity: 0.32, curveness: 0.5 },
                emphasis: { focus: 'adjacency' },
              },
            ],
          }}
        />
        {inspect && <p>{inspect}</p>}
        {links.map((l, i) => (
          <p key={i}>
            {l.source} → {l.target} · {l.value}
          </p>
        ))}
        {s.shipments
          .filter((x) => x.qualityHold)
          .flatMap((x) =>
            x.cargo
              .filter((c) => c.productId === req.productId)
              .map((c) => (
                <p key={x.id + c.batchId}>
                  {x.id} · {c.qty - c.verifiedQty} held · Excluded from service
                </p>
              )),
          )}
      </>
    );
  }
  if (panel === 'Timeline') {
    const rows = [
      ...s.shipments.map((x) => ({ id: x.id, from: x.departAt, to: x.etaAt, kind: 'Scheduled' })),
      ...s.requirements.map((r) => ({ id: r.id, from: r.earliestAt, to: r.latestAt, kind: 'Window' })),
      ...(plan?.actions ?? []).flatMap((a) =>
        a.kind === 'reallocate' ? [{ id: a.vehicleId, from: a.departAt, to: a.arriveAt, kind: 'Transfer' }] : [],
      ),
      ...s.plans.flatMap(
        (p) =>
          p.reports
            ?.filter((r) => r.verifiedQty > 0)
            .map((r) => ({ id: r.verifiedQty + ' verified', from: r.at, to: r.at, kind: 'Receipt' })) ?? [],
      ),
    ];
    const times = rows.flatMap((r) => [Date.parse(r.from), Date.parse(r.to)]),
      start = Math.min(...times),
      span = Math.max(1, Math.max(...times) - start);
    return (
      <>
        <h3>Delivery windows · UTC</h3>
        {rows.map((r, i) => (
          <div key={i} style={{ margin: '17px 0' }}>
            {r.id} · {r.kind}{' '}
            <small>
              {utc(r.from)} – {utc(r.to)}
            </small>
            <div style={{ background: 'var(--panelAlt)', height: 10, borderRadius: 6 }}>
              <div
                style={{
                  height: 10,
                  borderRadius: 6,
                  marginLeft: (100 * (Date.parse(r.from) - start)) / span + '%',
                  width: (100 * (Date.parse(r.to) - Date.parse(r.from))) / span + '%',
                  minWidth: 5,
                  background: r.kind === 'Receipt' ? green : r.kind === 'Window' ? grey : orange,
                }}
              />
            </div>
          </div>
        ))}
      </>
    );
  }
  const options = s.plans
    .filter((p) => p.snapshotVersion === s.version && p.expectedService.some((e) => e.requirementId === req.id))
    .sort(
      (a, b) =>
        Number(!!b.recommended) - Number(!!a.recommended) || allocation(req, b).proposed - allocation(req, a).proposed,
    );
  return (
    <>
      <h3>Compare options · {req.id}</h3>
      <p>
        {stages.verified} verified · {stages.outstanding} outstanding · Due {utc(req.latestAt)} UTC
      </p>
      {!options.length ? (
        <p>No current options. Run recovery on Overview.</p>
      ) : (
        <table>
          <thead>
            <tr>
              {['Plan', 'Eligible gain', 'Left', 'Cost¹', 'Usable UTC', 'Gate / resource'].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {options.map((p) => {
              const a = allocation(req, p);
              const truck = p.actions.find((a) => a.kind === 'reallocate');
              return (
                <tr key={p.id}>
                  <td>
                    <button aria-pressed={p.id === plan?.id} onClick={() => pick(p.id)}>
                      {p.actions[0]?.kind} · {p.id.slice(-5)}
                    </button>
                  </td>
                  <td>
                    {a.proposed}
                    <br />
                    <progress value={a.proposed} max={req.qtyRequested} />
                  </td>
                  <td>{a.uncovered}</td>
                  <td>{p.actions.reduce((n, a) => n + a.cost, 0)}</td>
                  <td>{truck ? utc(truck.arriveAt) : '—'}</td>
                  <td>
                    {p.validation?.rejectedBy ?? (p.actions.some((a) => a.kind === 'acquire') ? 'Draft' : p.status)}{' '}
                    {truck && ' · ' + truck.vehicleId + ' · ' + truck.donorFloor + ' spare'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <small>¹ Modeled minor units. Drafts and rejected options receive zero projected credit.</small>
    </>
  );
}
