import ReactFlow, {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from 'reactflow';
import { useEffect, useMemo, useState } from 'react';
import type { NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import { titleCase } from '@sc/ui';

interface ReconfigNodeData {
  kicker: string;
  title: string;
  sub: string;
  tone: 'bad' | 'brand' | 'good' | 'muted' | 'warn';
}

const TONE_COLOR: Record<ReconfigNodeData['tone'], string> = {
  bad: '#DC2626',
  brand: '#EA580C',
  good: '#0F766E',
  muted: '#78716C',
  warn: '#D97706',
};

function ReconfigNode({ data, selected }: NodeProps<ReconfigNodeData>) {
  const accent = TONE_COLOR[data.tone];
  return (
    <div
      style={{
        width: 210,
        padding: '10px 13px',
        background: 'var(--panel)',
        border: `1px solid ${selected ? accent : 'var(--border)'}`,
        borderLeft: `4px solid ${accent}`,
        borderRadius: 14,
        boxShadow: '0 6px 18px -12px rgba(28,25,23,0.18)',
        fontFamily: 'Quicksand, sans-serif',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ opacity: 0.45 }} />
      <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: accent }}>
        {data.kicker}
      </div>
      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>{data.title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.35 }}>{data.sub}</div>
      <Handle type="source" position={Position.Right} style={{ opacity: 0.45 }} />
    </div>
  );
}

function AutoFit({ sig }: { sig: string }) {
  const { fitView } = useReactFlow();
  useEffect(() => {
    const id = requestAnimationFrame(() => void fitView({ padding: 0.12, duration: 350 }));
    return () => cancelAnimationFrame(id);
  }, [sig, fitView]);
  return null;
}

const nodeTypes = { reconfig: ReconfigNode };

export default function NetworkReconfigGraph({
  snapshot,
  selectedPlan,
  allPlans,
}: {
  snapshot: NetworkSnapshot;
  selectedPlan: RecoveryPlan;
  allPlans: RecoveryPlan[];
}) {
  const [scope, setScope] = useState<'selected' | 'compare'>('selected');

  const { nodes, edges, rejectedNotes } = useMemo(() => {
    const n: Node<ReconfigNodeData>[] = [];
    const e: Edge[] = [];
    const seen = new Set<string>();
    const addNode = (id: string, col: number, row: number, data: ReconfigNodeData) => {
      if (seen.has(id)) return;
      seen.add(id);
      n.push({ id, type: 'reconfig', position: { x: col * 268, y: row * 116 }, data });
    };

    const incident = snapshot.incidents.find((i) => i.id === selectedPlan.incidentId);
    const plansToShow =
      scope === 'compare'
        ? allPlans.filter((p) => p.incidentId === selectedPlan.incidentId).slice(0, 4)
        : [selectedPlan];

    // Column 0: Disrupted original shipment / hub
    const disruptedShipment = incident?.shipmentId
      ? snapshot.shipments.find((sh) => sh.id === incident.shipmentId)
      : undefined;
    if (disruptedShipment) {
      const origLoc = snapshot.locations.find((l) => l.id === disruptedShipment.originLocationId);
      const heldQty = disruptedShipment.cargo.reduce((sum, c) => sum + c.qty, 0);
      addNode(`orig:${disruptedShipment.id}`, 0, 0, {
        kicker: disruptedShipment.qualityHold ? 'Disrupted · Quality Hold' : `Disrupted · ${titleCase(disruptedShipment.status)}`,
        title: `${disruptedShipment.id} (${origLoc?.id ?? disruptedShipment.originLocationId})`,
        sub: `${heldQty} units held · ${disruptedShipment.temperatureC ?? '—'} °C · 0 credit`,
        tone: 'bad',
      });
    }

    // Column 0 (rows 1+): Alternative supply hubs / skills across shown plans
    let supplyRow = disruptedShipment ? 1 : 0;
    const reqSet = new Set<string>();
    const rejNotes: string[] = [];

    for (const p of plansToShow) {
      const isSelected = p.id === selectedPlan.id;
      const failedGates = p.validation?.gates.filter((g) => !g.passed) ?? [];
      const isRejected = p.status === 'rejected' || failedGates.length > 0;
      if (isRejected) {
        rejNotes.push(
          `${titleCase(p.actions[0]?.kind ?? 'plan')} (${p.id.slice(-8)}): ${failedGates.map((g) => g.detail || g.predicate).join('; ') || 'rejected'}`,
        );
      }

      for (const act of p.actions) {
        if (act.kind === 'reallocate') {
          const srcLoc = snapshot.locations.find((l) => l.id === act.fromLocationId);
          const srcId = `src:${act.fromLocationId}:${act.batchId}`;
          addNode(srcId, 0, supplyRow++, {
            kicker: `Eligible Source · ${act.fromLocationId}`,
            title: `${srcLoc?.name ?? act.fromLocationId}`,
            sub: `Lot ${act.batchId} · ${act.qty} allocated · ${act.donorFloor} floor protected`,
            tone: isRejected ? 'muted' : isSelected ? 'brand' : 'good',
          });

          const actId = `act:${p.id}:${act.id}`;
          addNode(actId, 1, supplyRow - 1, {
            kicker: isSelected ? 'Selected Action' : isRejected ? 'Rejected Alternative' : 'Alternative',
            title: `${titleCase(act.kind)} · ${act.vehicleId}`,
            sub: `${act.qty} units · ${act.fromLocationId} → ${act.toLocationId}`,
            tone: isRejected ? 'bad' : isSelected ? 'brand' : 'muted',
          });

          e.push({
            id: `${srcId}->${actId}`,
            source: srcId,
            target: actId,
            label: `${act.qty} units`,
            animated: isSelected && !isRejected,
            style: { stroke: isRejected ? '#DC2626' : isSelected ? '#EA580C' : '#78716C', strokeWidth: isSelected ? 2.4 : 1.6, strokeDasharray: isRejected ? '5 4' : undefined },
            markerEnd: { type: MarkerType.ArrowClosed },
          });

          const reqTarget = p.expectedService[0]?.requirementId ?? incident?.affectedRequirementIds[0] ?? act.toLocationId;
          reqSet.add(reqTarget);
          e.push({
            id: `${actId}->req:${reqTarget}`,
            source: actId,
            target: `req:${reqTarget}`,
            label: isRejected ? 'Blocked' : `+${act.qty}`,
            style: { stroke: isRejected ? '#DC2626' : isSelected ? '#0F766E' : '#78716C', strokeWidth: isSelected ? 2.4 : 1.5, strokeDasharray: isRejected ? '5 4' : undefined },
            markerEnd: { type: MarkerType.ArrowClosed },
          });
        } else if (act.kind === 'acquire' || act.kind === 'split_combine' || act.kind === 'reschedule' || act.kind === 'reroute') {
          const actId = `act:${p.id}:${act.id}`;
          addNode(actId, 1, supplyRow++, {
            kicker: act.kind === 'acquire' ? 'Reorder Draft' : titleCase(act.kind),
            title: act.summary.slice(0, 32),
            sub: act.kind === 'acquire' ? `Draft qty ${act.qty} (no external PO sent)` : act.summary,
            tone: act.kind === 'acquire' ? 'warn' : isRejected ? 'bad' : 'brand',
          });
          for (const es of p.expectedService) {
            reqSet.add(es.requirementId);
            e.push({
              id: `${actId}->req:${es.requirementId}`,
              source: actId,
              target: `req:${es.requirementId}`,
              label: es.qty > 0 ? `+${es.qty}` : 'Draft',
              style: { stroke: '#D97706', strokeWidth: 1.6, strokeDasharray: '4 4' },
              markerEnd: { type: MarkerType.ArrowClosed },
            });
          }
        }
      }
    }

    // Column 2 & 3: Affected Requirements & Projected vs Verified Fulfillment + Explicit Gaps
    const reqIds = [...new Set([...reqSet, ...(incident?.affectedRequirementIds ?? [])])];
    reqIds.forEach((rid, idx) => {
      const req = snapshot.requirements.find((r) => r.id === rid);
      const out = snapshot.outlook?.[rid];
      const product = snapshot.products.find((pr) => pr.id === req?.productId);
      const unit = product?.unit ?? 'units';
      addNode(`req:${rid}`, 2, idx, {
        kicker: `Requirement · ${req?.priority.replace('_', ' ') ?? 'open'}`,
        title: `${rid} · ${req?.customer ?? rid}`,
        sub: `${req?.qtyRequested ?? 0} ${unit} needed at ${req?.locationId ?? '—'}`,
        tone: 'brand',
      });

      if (disruptedShipment && disruptedShipment.destinationLocationId === req?.locationId) {
        e.push({
          id: `orig:${disruptedShipment.id}->req:${rid}`,
          source: `orig:${disruptedShipment.id}`,
          target: `req:${rid}`,
          label: 'Held · 0 credit',
          style: { stroke: '#DC2626', strokeWidth: 2, strokeDasharray: '5 5' },
          markerEnd: { type: MarkerType.ArrowClosed },
        });
      }

      const verified = req?.servedQty ?? 0;
      const gap = out?.gapAtDeadline ?? Math.max(0, (req?.qtyRequested ?? 0) - verified);
      addNode(`out:${rid}`, 3, idx, {
        kicker: gap > 0 ? 'Partial / Shortfall' : 'Fulfilled',
        title: `${verified} ${unit} verified`,
        sub: gap > 0 ? `${gap} ${unit} explicit unmet gap` : 'Zero unresolved deficit',
        tone: gap > 0 ? (verified > 0 ? 'warn' : 'bad') : 'good',
      });

      e.push({
        id: `req:${rid}->out:${rid}`,
        source: `req:${rid}`,
        target: `out:${rid}`,
        label: gap > 0 ? `${gap} short` : 'Verified',
        style: { stroke: gap > 0 ? '#D97706' : '#0F766E', strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed },
      });
    });

    return { nodes: n, edges: e, rejectedNotes: rejNotes };
  }, [snapshot, selectedPlan, allPlans, scope]);

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
          Interactive reconfiguration graph · Original disrupted path (red) vs adaptive supply path (orange/teal)
        </div>
        <div style={{ display: 'inline-flex', gap: 6 }}>
          <button
            type="button"
            className="mini-button"
            aria-pressed={scope === 'selected'}
            onClick={() => setScope('selected')}
            style={scope === 'selected' ? { background: 'var(--text)', color: 'var(--panel)' } : undefined}
          >
            Selected plan
          </button>
          <button
            type="button"
            className="mini-button"
            aria-pressed={scope === 'compare'}
            onClick={() => setScope('compare')}
            style={scope === 'compare' ? { background: 'var(--text)', color: 'var(--panel)' } : undefined}
          >
            Compare alternatives
          </button>
        </div>
      </div>

      <div style={{ height: 320, borderRadius: 14, border: '1px solid var(--borderSoft)', background: 'var(--panelAlt)', overflow: 'hidden' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          proOptions={{ hideAttribution: true }}
        >
          <AutoFit sig={`${selectedPlan.id}:${scope}:${snapshot.version}`} />
          <Background gap={20} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {rejectedNotes.length > 0 && (
        <div style={{ fontSize: 12, color: '#B91C1C', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '8px 12px' }}>
          <strong>Rejected / blocked alternatives:</strong> {rejectedNotes.join(' · ')}
        </div>
      )}
    </div>
  );
}
