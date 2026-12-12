import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  MarkerType,
  Handle,
  Position,
  type NodeProps,
  type Node,
  type Edge,
} from 'reactflow';
import { useState } from 'react';
import type { NetworkSnapshot, RecoveryPlan, Requirement } from '@sc/contracts';
type Info = { label: string; detail: string; kind: string; color: string };
function Step({ data, selected }: NodeProps<Info>) {
  return (
    <div
      style={{
        width: 186,
        padding: 14,
        background: 'var(--panel)',
        border: '1px solid ' + (selected ? 'var(--accent)' : 'var(--border)'),
        borderLeft: '4px solid ' + data.color,
        borderRadius: 10,
      }}
    >
      <Handle type="target" position={Position.Left} />
      <small>{data.kind}</small>
      <div style={{ fontWeight: 600 }}>{data.label}</div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const types = { step: Step };
export default function Graph({ s, plan: p, req: r }: { s: NetworkSnapshot; plan?: RecoveryPlan; req: Requirement }) {
  const [id, inspect] = useState('');
  if (!p) return <p>Run recovery to inspect a decision.</p>;
  const nodes: Node<Info>[] = [],
    edges: Edge[] = [];
  function step(id: string, col: number, row: number, kind: string, label: string, detail: string, color = '#8193a6') {
    nodes.push({ id, position: { x: col * 250, y: row * 114 }, type: 'step', data: { kind, label, detail, color } });
  }
  function link(source: string, target: string, blocked = false) {
    edges.push({
      id: source + ':' + target,
      source,
      target,
      style: { stroke: blocked ? '#d94646' : '#d98853', strokeWidth: 2, strokeDasharray: blocked ? '4 5' : undefined },
      markerEnd: { type: MarkerType.ArrowClosed },
    });
  }
  const incident = s.incidents.find((i) => i.id === p.incidentId);
  step(
    'risk',
    0,
    0,
    'Incident',
    incident?.kind.replaceAll('_', ' ') ?? 'Review',
    incident?.summary ?? p.incidentId,
    '#df4949',
  );
  const failed = p.validation?.gates.filter((g) => !g.passed) ?? [];
  step(
    'gate',
    2,
    0,
    'Validation',
    p.validation?.passed ? 'Passed' : 'Blocked',
    failed.map((g) => g.predicate).join(', ') || 'No failed gates recorded',
    failed.length ? '#df4949' : '#169669',
  );
  step('state', 3, 0, 'Decision', p.status, p.authorization?.reason ?? 'No authorization recorded', '#ed752a');
  link('gate', 'state', !p.validation?.passed);
  p.actions.forEach((a, i) => {
    const row = i * 2 + 1,
      act = 'action' + i;
    step(act, 1, row, 'Action', a.kind.replaceAll('_', ' '), a.summary, '#ed752a');
    link('risk', act);
    link(act, 'gate', !!failed.length);
    if (a.kind === 'reallocate') {
      step(
        'lot' + i,
        0,
        row,
        'Supply · ' + a.fromLocationId,
        a.batchId,
        a.qty + ' units requested · ' + a.donorFloor + ' spare',
      );
      step('truck' + i, 0, row + 1, 'Transport', a.vehicleId, a.departAt + ' → ' + a.arriveAt);
      link('lot' + i, act);
      link('truck' + i, act);
    }
  });
  const related = s.requirements.filter((x) => p.expectedService.some((e) => e.requirementId === x.id));
  for (const [i, req] of (related.length ? related : [r]).entries()) {
    step('req' + i, 3, i + 1, 'Requirement', req.id, req.customer + ' · ' + req.qtyRequested + ' ' + req.productId);
    step(
      'result' + i,
      4,
      i + 1,
      'Ledger',
      req.servedQty + ' on time',
      req.lateServedQty + ' late · ' + (s.outlook?.[req.id]?.gapAtDeadline ?? '—') + ' projected short',
      req.servedQty ? '#169669' : '#8193a6',
    );
    link('state', 'req' + i, !!failed.length);
    link('req' + i, 'result' + i);
  }
  const selected = nodes.find((n) => n.id === id) ?? nodes[0];
  return (
    <>
      <h3>Decision dependencies</h3>
      <div style={{ height: 380, background: 'var(--panelAlt)', borderRadius: 10 }}>
        <ReactFlow
          key={p.id}
          nodes={nodes}
          edges={edges}
          nodeTypes={types}
          onNodeClick={(_, n) => inspect(n.id)}
          fitView
          fitViewOptions={{ padding: 0.08 }}
          minZoom={0.15}
          nodesDraggable={false}
          nodesConnectable={false}
        >
          <Background />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable style={{ width: 126, height: 72 }} nodeColor={(n) => n.data.color} />
        </ReactFlow>
      </div>
      <p>
        <strong>{selected.data.label}</strong> · {selected.data.detail}
      </p>
      <small>Dependencies only. Receipts reflect the requirement ledger across all plans.</small>
    </>
  );
}
