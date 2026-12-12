# SupplyChain Sentinel — Visualization Architecture

**Complete Technical Specification**

---

## Table of Contents

1. [Library Selection](#library-selection)
2. [Integration Architecture](#integration-architecture)
3. [Map Workspace](#map-workspace-implementation)
4. [Recovery Graph](#recovery-graph-implementation)
5. [Analytical Charts](#analytical-charts-implementation)
6. [Coordinated Interactions](#coordinated-interactions)
7. [Performance Strategy](#performance-strategy)
8. [Cross-Platform Support](#cross-platform-support)

---

## Library Selection

### Mapping Stack ✅

**Primary: MapLibre GL JS** (MIT License)
```bash
npm install --workspace @sc/web maplibre-gl
npm install --save-dev @types/maplibre-gl
```

**GPU Layers: deck.gl** (MIT License)
```bash
npm install --workspace @sc/web @deck.gl/core @deck.gl/layers @deck.gl/react
```

**Geospatial Utils: Turf.js** (MIT License)
```bash
npm install --workspace @sc/web @turf/turf
```

**Tile Source**: OpenFreeMap (free, no API key)
```
https://tiles.openfreemap.org/styles/liberty
```

**Rationale**:
- MapLibre: Industry standard, performant, flexible
- deck.gl: Best-in-class GPU acceleration
- Turf.js: Proven geospatial calculations
- OpenFreeMap: No API keys, reliable, OSM-based

### Charting Stack ✅

**Primary: Apache ECharts** (Apache 2.0)
```bash
npm install --workspace @sc/web echarts echarts-for-react
```

**Flow Graphs: React Flow** (MIT License)
```bash
npm install --workspace @sc/web reactflow
```

**Sankey Specific**: Use ECharts Sankey built-in

**Rationale**:
- ECharts: Most comprehensive, well-documented, themeable
- React Flow: Best interactive graph library
- Single charting engine > multiple competing libraries

### Animation Stack ✅

**Primary: Motion** (MIT License)
```bash
npm install --workspace @sc/web motion
```

**Premium Effects**: Custom implementations inspired by React Bits/Magic UI

**Rationale**:
- Motion: Lightweight, performant, React-optimized
- Extract specific effects rather than full library bundles

### Native Support

**Maps**: 
- react-native-maps (if Expo compatible)
- Or web-view bridge to MapLibre

**Charts**:
- react-native-svg + custom components
- Or echarts-for-react with web-view

**Strategy**: Web-first, graceful native degradation

---

## Integration Architecture

### File Structure

```
packages/ui/src/
├── visualization/
│   ├── map/
│   │   ├── MapWorkspace.web.tsx       # MapLibre integration
│   │   ├── MapWorkspace.native.tsx    # Native fallback
│   │   ├── ShipmentMarker.tsx         # Cross-platform
│   │   ├── HubMarker.tsx
│   │   ├── RouteLayer.web.tsx         # deck.gl layers
│   │   ├── MapTooltip.tsx
│   │   ├── MapControls.tsx
│   │   ├── mapStyles.ts               # Custom themes
│   │   └── mapUtils.ts                # Geo calculations
│   │
│   ├── charts/
│   │   ├── ChartTheme.ts              # ECharts unified theme
│   │   ├── TemperatureChart.web.tsx   # Time series
│   │   ├── SupplyFlowSankey.web.tsx   # Flow diagram
│   │   ├── TimelineChart.web.tsx      # Gantt-style
│   │   ├── InventoryBullet.web.tsx    # Bullet charts
│   │   └── chartUtils.ts
│   │
│   ├── graph/
│   │   ├── RecoveryGraph.web.tsx      # React Flow
│   │   ├── RecoveryNode.tsx           # Custom nodes
│   │   ├── RecoveryEdge.tsx           # Custom edges
│   │   ├── graphLayout.ts             # Auto-layout
│   │   └── graphUtils.ts
│   │
│   └── coordination/
│       ├── SelectionContext.tsx       # Shared selection state
│       ├── FilterContext.tsx          # Shared filters
│       └── useCoordinatedView.ts      # Coordination hook
│
├── screens/
│   ├── MapScreen.tsx                  # Full-screen map
│   ├── RecoveryStudioScreen.tsx       # Graph + comparison
│   ├── AnalyticsScreen.tsx            # Charts dashboard
│   └── ObservabilityScreen.tsx        # System topology
```

### Component Architecture

**Layered Approach**:
1. **Data Layer**: API client, WebSocket, state management
2. **Transform Layer**: Domain data → visualization data
3. **Render Layer**: Library-specific components
4. **Interaction Layer**: Selection, filtering, coordination

**Example**:
```typescript
// Data flow
NetworkSnapshot 
  → transform → VisualizationData 
  → render → MapLibre/ECharts/ReactFlow
  → interaction → SelectionContext 
  → update → Other visualizations
```

---

## Map Workspace Implementation

### Phase 1: Basic Map (2-3 hours)

```typescript
// packages/ui/src/visualization/map/MapWorkspace.web.tsx
import { useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { NetworkSnapshot } from '@sc/contracts';

export function MapWorkspace({ snapshot }: { snapshot: NetworkSnapshot }) {
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);

  useEffect(() => {
    if (!mapContainer.current || map.current) return;

    map.current = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://tiles.openfreemap.org/styles/liberty',
      center: [76.2, 10.5], // Kerala, India (adjust to your region)
      zoom: 7
    });

    return () => map.current?.remove();
  }, []);

  return <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />;
}
```

### Phase 2: Custom Theme (1-2 hours)

```typescript
// packages/ui/src/visualization/map/mapStyles.ts
export const sentinelMapStyleLight = {
  version: 8,
  sources: {
    'openfreemap': {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet'
    }
  },
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#F8FAFC' } // Sentinel bg
    },
    {
      id: 'water',
      type: 'fill',
      source: 'openfreemap',
      'source-layer': 'water',
      paint: { 'fill-color': '#E0F2FE' }
    },
    // ... more layers (land, roads, buildings, labels)
  ]
};

export const sentinelMapStyleDark = {
  // Dark theme variant
  layers: [
    {
      id: 'background',
      type: 'background',
      paint: { 'background-color': '#0A0A0A' }
    },
    // ... dark theme layers
  ]
};
```

### Phase 3: Shipment Markers (2-3 hours)

```typescript
// packages/ui/src/visualization/map/ShipmentMarker.tsx
import maplibregl from 'maplibre-gl';
import { useEffect } from 'react';
import { colors } from '../../design-system/tokens';

export function useShipmentMarkers(
  map: maplibregl.Map | null,
  shipments: Shipment[],
  onSelect: (id: string) => void
) {
  useEffect(() => {
    if (!map) return;

    const markers: maplibregl.Marker[] = [];

    shipments.forEach(shipment => {
      if (!shipment.position) return;

      // Create custom marker element
      const el = document.createElement('div');
      el.className = 'shipment-marker';
      el.style.cssText = `
        width: 24px;
        height: 24px;
        background: ${shipment.qualityHold ? colors.critical : colors.primary};
        border: 2px solid white;
        border-radius: 50%;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      `;

      el.addEventListener('click', () => onSelect(shipment.id));

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([shipment.position.lon, shipment.position.lat])
        .setPopup(
          new maplibregl.Popup({ offset: 25 })
            .setHTML(`
              <strong>${shipment.id}</strong><br/>
              ${shipment.temperatureC?.toFixed(1) ?? '—'}°C<br/>
              ${shipment.status}
            `)
        )
        .addTo(map);

      markers.push(marker);
    });

    return () => markers.forEach(m => m.remove());
  }, [map, shipments, onSelect]);
}
```

### Phase 4: Route Layers with deck.gl (3-4 hours)

```typescript
// packages/ui/src/visualization/map/RouteLayer.web.tsx
import { ArcLayer, IconLayer } from '@deck.gl/layers';
import { MapboxOverlay } from '@deck.gl/mapbox';

export function useDeckGLLayers(
  map: maplibregl.Map | null,
  routes: Array<{ from: [number, number], to: [number, number], status: string }>
) {
  useEffect(() => {
    if (!map) return;

    const overlay = new MapboxOverlay({
      interleaved: true,
      layers: [
        new ArcLayer({
          id: 'routes',
          data: routes,
          getSourcePosition: d => d.from,
          getTargetPosition: d => d.to,
          getSourceColor: [234, 88, 12], // Sentinel orange
          getTargetColor: [59, 130, 246], // Info blue
          getWidth: 2,
          getTilt: 15
        })
      ]
    });

    map.addControl(overlay);

    return () => map.removeControl(overlay);
  }, [map, routes]);
}
```

### Phase 5: Hub Markers & Clustering (2-3 hours)

```typescript
// Add hub markers with capacity indicators
export function useHubMarkers(
  map: maplibregl.Map | null,
  hubs: Location[],
  holdings: Holding[]
) {
  // Similar to shipment markers but with:
  // - Different icon (warehouse symbol)
  // - Capacity ring indicator
  // - Stock level on hover
}

// Add marker clustering for dense areas
export function useMarkerClustering(
  map: maplibregl.Map | null,
  enable: boolean
) {
  // Use MapLibre built-in clustering
  // Or deck.gl IconLayer with getPosition aggregation
}
```

### Complete Map Integration (1-2 hours)

```typescript
// Bring it all together
export function MapWorkspace({ snapshot, selectedId, onSelect }: MapWorkspaceProps) {
  const map = useMapInstance();
  const theme = useTheme();
  
  useCustomMapStyle(map, theme);
  useShipmentMarkers(map, snapshot.shipments, onSelect);
  useHubMarkers(map, snapshot.locations, snapshot.holdings);
  useDeckGLLayers(map, computeRoutes(snapshot));
  useMapControls(map); // Zoom, fullscreen, etc.

  return <div ref={mapContainer} style={{ width: '100%', height: '100%' }} />;
}
```

**Total Map Workspace: 13-18 hours**

---

## Recovery Graph Implementation

### Phase 1: React Flow Setup (2-3 hours)

```typescript
// packages/ui/src/visualization/graph/RecoveryGraph.web.tsx
import ReactFlow, { 
  Node, Edge, Controls, MiniMap, Background 
} from 'reactflow';
import 'reactflow/dist/style.css';
import type { RecoveryPlan } from '@sc/contracts';

export function RecoveryGraph({ plan }: { plan: RecoveryPlan }) {
  const { nodes, edges } = useMemo(() => 
    transformPlanToGraph(plan), 
    [plan]
  );

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={customNodeTypes}
      edgeTypes={customEdgeTypes}
      fitView
    >
      <Controls />
      <MiniMap />
      <Background />
    </ReactFlow>
  );
}
```

### Phase 2: Custom Nodes (4-6 hours)

```typescript
// packages/ui/src/visualization/graph/RecoveryNode.tsx
import { Handle, Position } from 'reactflow';
import { colors } from '../../design-system/tokens';

export function RequirementNode({ data }: { data: RequirementNodeData }) {
  return (
    <div className="recovery-node requirement" style={{
      padding: 16,
      borderRadius: 8,
      border: `2px solid ${colors.info}`,
      background: 'white',
      minWidth: 200
    }}>
      <Handle type="target" position={Position.Left} />
      
      <div className="text-sm font-bold">{data.requirement.id}</div>
      <div className="text-xs text-gray-600">{data.requirement.customer}</div>
      <div className="mt-2">
        <span className="text-lg font-bold">{data.requirement.qtyRequested}</span>
        <span className="text-xs"> kg</span>
      </div>
      <div className="text-xs">
        Served: {data.requirement.servedQty} kg
      </div>
      
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

export function SourceNode({ data }: { data: SourceNodeData }) {
  // Similar structure for supply sources
}

export function ActionNode({ data }: { data: ActionNodeData }) {
  const statusColor = {
    proposed: colors.muted,
    reserved: colors.warning,
    authorized: colors.info,
    dispatched: colors.primary,
    verified: colors.success
  }[data.action.status] || colors.muted;

  return (
    <div className="recovery-node action" style={{
      padding: 12,
      borderRadius: 8,
      border: `2px solid ${statusColor}`,
      background: 'white'
    }}>
      <Handle type="target" position={Position.Left} />
      
      <div className="text-sm font-bold">{data.action.kind}</div>
      <div className="text-xs">{data.action.summary}</div>
      
      {data.action.kind === 'reallocate' && (
        <div className="text-xs mt-1">
          {data.action.qty} kg via {data.action.vehicleId}
        </div>
      )}
      
      <Handle type="source" position={Position.Right} />
    </div>
  );
}

const customNodeTypes = {
  requirement: RequirementNode,
  source: SourceNode,
  action: ActionNode
};
```

### Phase 3: Graph Layout (3-4 hours)

```typescript
// packages/ui/src/visualization/graph/graphLayout.ts
import { Node, Edge } from 'reactflow';
import dagre from 'dagre';

export function computeGraphLayout(
  plan: RecoveryPlan
): { nodes: Node[], edges: Edge[] } {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({ rankdir: 'LR', nodesep: 100, ranksep: 150 });

  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Create requirement nodes (sinks, right side)
  plan.expectedService.forEach((service, i) => {
    const req = snapshot.requirements.find(r => r.id === service.requirementId);
    if (!req) return;

    const node: Node = {
      id: `req-${req.id}`,
      type: 'requirement',
      data: { requirement: req, expectedQty: service.qty },
      position: { x: 0, y: 0 } // Will be computed by dagre
    };
    nodes.push(node);
    dagreGraph.setNode(node.id, { width: 220, height: 120 });
  });

  // Create action nodes (middle)
  plan.actions.forEach((action, i) => {
    const node: Node = {
      id: `action-${action.id}`,
      type: 'action',
      data: { action, plan },
      position: { x: 0, y: 0 }
    };
    nodes.push(node);
    dagreGraph.setNode(node.id, { width: 180, height: 100 });

    // Connect action to requirements it serves
    action.expectedService.forEach(service => {
      edges.push({
        id: `${action.id}-${service.requirementId}`,
        source: `action-${action.id}`,
        target: `req-${service.requirementId}`,
        label: `${service.qty} kg`,
        animated: action.status === 'dispatched'
      });
      dagreGraph.setEdge(`action-${action.id}`, `req-${service.requirementId}`);
    });
  });

  // Create source nodes (left side)
  const sources = extractSources(plan.actions);
  sources.forEach((source, i) => {
    const node: Node = {
      id: `source-${source.id}`,
      type: 'source',
      data: source,
      position: { x: 0, y: 0 }
    };
    nodes.push(node);
    dagreGraph.setNode(node.id, { width: 180, height: 80 });

    // Connect sources to actions
    source.actionIds.forEach(actionId => {
      edges.push({
        id: `${source.id}-${actionId}`,
        source: `source-${source.id}`,
        target: `action-${actionId}`
      });
      dagreGraph.setEdge(`source-${source.id}`, `action-${actionId}`);
    });
  });

  // Run dagre layout
  dagre.layout(dagreGraph);

  // Apply computed positions
  nodes.forEach(node => {
    const dagreNode = dagreGraph.node(node.id);
    node.position = {
      x: dagreNode.x - dagreNode.width / 2,
      y: dagreNode.y - dagreNode.height / 2
    };
  });

  return { nodes, edges };
}
```

### Phase 4: Interactive Features (2-3 hours)

```typescript
// Add node selection, details drawer, zoom controls
export function RecoveryGraphInteractive({ plan, onSelectAction }: Props) {
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  
  const onNodeClick = useCallback((event, node) => {
    setSelectedNode(node.id);
    if (node.type === 'action') {
      onSelectAction(node.data.action);
    }
  }, [onSelectAction]);

  return (
    <>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodeClick={onNodeClick}
        // ... other props
      />
      
      {selectedNode && (
        <Drawer>
          <ActionDetails action={getAction(selectedNode)} />
        </Drawer>
      )}
    </>
  );
}
```

**Total Recovery Graph: 11-16 hours**

---

## Analytical Charts Implementation

### ECharts Theme System (2-3 hours)

```typescript
// packages/ui/src/visualization/charts/ChartTheme.ts
import { colors, typography } from '../../design-system/tokens';

export const sentinelChartTheme = {
  color: [
    colors.primary,
    colors.info,
    colors.success,
    colors.warning,
    colors.critical
  ],
  backgroundColor: 'transparent',
  textStyle: {
    fontFamily: typography.fontFamily,
    fontSize: 13,
    color: colors.text
  },
  title: {
    textStyle: {
      fontSize: 16,
      fontWeight: '600',
      color: colors.text
    }
  },
  legend: {
    textStyle: {
      fontSize: 12,
      color: colors.textMuted
    }
  },
  grid: {
    borderColor: colors.border,
    left: 60,
    right: 20,
    top: 60,
    bottom: 40
  },
  categoryAxis: {
    axisLine: { lineStyle: { color: colors.border } },
    axisTick: { lineStyle: { color: colors.border } },
    axisLabel: {
      fontSize: 11,
      color: colors.textMuted
    },
    splitLine: {
      lineStyle: { color: colors.borderSoft, type: 'dashed' }
    }
  },
  valueAxis: {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: {
      fontSize: 11,
      color: colors.textMuted
    },
    splitLine: {
      lineStyle: { color: colors.borderSoft, type: 'dashed' }
    }
  },
  tooltip: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderColor: colors.border,
    textStyle: { fontSize: 12, color: colors.text }
  }
};

// Dark theme variant
export const sentinelChartThemeDark = {
  // ... dark colors
};
```

### Temperature Time Series (2-3 hours)

```typescript
// packages/ui/src/visualization/charts/TemperatureChart.web.tsx
import ReactECharts from 'echarts-for-react';
import { sentinelChartTheme } from './ChartTheme';

export function TemperatureChart({ 
  samples, 
  productTempMin, 
  productTempMax 
}: TemperatureChartProps) {
  const option = {
    ...sentinelChartTheme,
    title: { text: 'Cold-Chain Temperature' },
    tooltip: {
      trigger: 'axis',
      formatter: (params) => {
        const time = new Date(params[0].value[0]).toLocaleTimeString();
        const temp = params[0].value[1].toFixed(1);
        return `${time}<br/>Temperature: ${temp}°C`;
      }
    },
    xAxis: {
      type: 'time',
      axisLabel: {
        formatter: (value) => new Date(value).toLocaleTimeString()
      }
    },
    yAxis: {
      type: 'value',
      name: 'Temperature (°C)',
      axisLabel: { formatter: '{value}°C' }
    },
    series: [
      {
        name: 'Temperature',
        type: 'line',
        smooth: true,
        data: samples.map(s => [s.observedAt, s.tempC]),
        lineStyle: { width: 2, color: colors.primary },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: `${colors.primary}40` },
              { offset: 1, color: `${colors.primary}10` }
            ]
          }
        },
        markLine: {
          silent: true,
          lineStyle: { type: 'dashed' },
          data: [
            { yAxis: productTempMax, label: { formatter: 'Max {c}°C' }, lineStyle: { color: colors.critical } },
            { yAxis: productTempMin, label: { formatter: 'Min {c}°C' }, lineStyle: { color: colors.info } }
          ]
        },
        markArea: {
          silent: true,
          itemStyle: { color: `${colors.success}15` },
          data: [[
            { yAxis: productTempMin },
            { yAxis: productTempMax }
          ]]
        }
      }
    ]
  };

  return <ReactECharts option={option} style={{ height: 400 }} />;
}
```

### Supply Flow Sankey (3-4 hours)

```typescript
// packages/ui/src/visualization/charts/SupplyFlowSankey.web.tsx
export function SupplyFlowSankey({ plan, snapshot }: Props) {
  const { nodes, links } = useMemo(() => {
    const nodes: Array<{ name: string }> = [];
    const links: Array<{ source: string, target: string, value: number }> = [];

    // Build Sankey data from plan actions
    plan.actions.forEach(action => {
      if (action.kind === 'reallocate') {
        nodes.push({ name: action.fromLocationId });
        nodes.push({ name: action.toLocationId });
        links.push({
          source: action.fromLocationId,
          target: action.toLocationId,
          value: action.qty
        });
      }
    });

    return { nodes, links };
  }, [plan]);

  const option = {
    series: [{
      type: 'sankey',
      data: nodes,
      links: links,
      lineStyle: {
        color: 'gradient',
        curveness: 0.5
      },
      label: {
        fontSize: 12
      }
    }]
  };

  return <ReactECharts option={option} style={{ height: 600 }} />;
}
```

### Additional Charts (15-20 hours total)

- Timeline/Gantt chart (3-4 hours)
- Inventory bullet charts (2-3 hours)
- Heatmaps (2-3 hours)
- Treemaps (2-3 hours)
- Scatter plots for plan comparison (2-3 hours)
- Incident distribution (1-2 hours)
- System topology (3-4 hours)

**Total Analytical Charts: 24-33 hours**

---

## Coordinated Interactions

### Selection Context (2-3 hours)

```typescript
// packages/ui/src/visualization/coordination/SelectionContext.tsx
import { createContext, useContext, useState } from 'react';

interface SelectionState {
  selectedShipment: string | null;
  selectedRequirement: string | null;
  selectedPlan: string | null;
  selectedIncident: string | null;
}

const SelectionContext = createContext<{
  selection: SelectionState;
  select: (type: keyof SelectionState, id: string | null) => void;
} | null>(null);

export function SelectionProvider({ children }) {
  const [selection, setSelection] = useState<SelectionState>({
    selectedShipment: null,
    selectedRequirement: null,
    selectedPlan: null,
    selectedIncident: null
  });

  const select = (type: keyof SelectionState, id: string | null) => {
    setSelection(prev => ({ ...prev, [type]: id }));
  };

  return (
    <SelectionContext.Provider value={{ selection, select }}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelection() {
  const context = useContext(SelectionContext);
  if (!context) throw new Error('useSelection must be used within SelectionProvider');
  return context;
}
```

### Coordinated View Hook (2-3 hours)

```typescript
// packages/ui/src/visualization/coordination/useCoordinatedView.ts
export function useCoordinatedView(type: 'shipment' | 'requirement' | 'plan') {
  const { selection, select } = useSelection();
  const selectedId = selection[`selected${capitalize(type)}`];

  const handleSelect = useCallback((id: string) => {
    select(`selected${capitalize(type)}`, id);
  }, [select, type]);

  const handleClear = useCallback(() => {
    select(`selected${capitalize(type)}`, null);
  }, [select, type]);

  return { selectedId, handleSelect, handleClear };
}
```

### Usage Example

```typescript
// In MapWorkspace
export function MapWorkspace({ snapshot }: Props) {
  const { selectedId, handleSelect } = useCoordinatedView('shipment');

  return (
    <MapLibreMap>
      {snapshot.shipments.map(shipment => (
        <ShipmentMarker
          key={shipment.id}
          shipment={shipment}
          selected={selectedId === shipment.id}
          onSelect={handleSelect}
        />
      ))}
    </MapLibreMap>
  );
}

// In ShipmentTable
export function ShipmentTable({ shipments }: Props) {
  const { selectedId, handleSelect } = useCoordinatedView('shipment');

  return (
    <table>
      {shipments.map(shipment => (
        <tr
          key={shipment.id}
          className={selectedId === shipment.id ? 'selected' : ''}
          onClick={() => handleSelect(shipment.id)}
        >
          {/* ... */}
        </tr>
      ))}
    </table>
  );
}
```

**Total Coordination: 6-10 hours**

---

## Performance Strategy

### Code Splitting

```typescript
// Lazy load visualization workspaces
const MapWorkspace = lazy(() => import('./visualization/map/MapWorkspace'));
const RecoveryGraph = lazy(() => import('./visualization/graph/RecoveryGraph'));
const AnalyticsDashboard = lazy(() => import('./screens/AnalyticsScreen'));

// Use Suspense boundaries
<Suspense fallback={<LoadingSpinner />}>
  <MapWorkspace />
</Suspense>
```

### Data Optimization

```typescript
// Memoize expensive transformations
const graphData = useMemo(
  () => transformPlanToGraph(plan),
  [plan.id, plan.version]
);

// Throttle real-time updates
const throttledUpdate = useThrottle(updateMarkers, 1000);

// Virtual scrolling for large lists
import { useVirtualizer } from '@tanstack/react-virtual';
```

### Bundle Size

- MapLibre: ~200KB gzipped
- ECharts: ~300KB gzipped (use tree-shaking)
- React Flow: ~100KB gzipped
- deck.gl: ~150KB gzipped

**Total Additional**: ~750KB gzipped (acceptable for visualization-heavy app)

---

## Cross-Platform Support

### Platform Detection

```typescript
// packages/ui/src/visualization/platform.ts
import { Platform } from 'react-native';

export const isWeb = Platform.OS === 'web';
export const isNative = !isWeb;

export function loadWebComponent<T>(
  loader: () => Promise<{ default: T }>
): Promise<T> | null {
  return isWeb ? loader().then(m => m.default) : null;
}
```

### Conditional Imports

```typescript
// Use .web.tsx extension for web-only components
import { MapWorkspace } from './MapWorkspace'; // Auto-resolves to .web.tsx on web

// Native fallback
// MapWorkspace.tsx (native version)
export function MapWorkspace({ snapshot }: Props) {
  return (
    <View style={styles.placeholder}>
      <Text>Map view available on web</Text>
      <Button title="Open in browser" onPress={() => Linking.openURL(webUrl)} />
    </View>
  );
}
```

### Native Alternatives

**Maps**: Use `react-native-maps` with similar API
**Charts**: Create SVG-based charts with `react-native-svg`
**Graphs**: Simplified node layout with pan/zoom gestures

---

## Implementation Roadmap

### Week 1: Foundation
- Day 1-2: Install libraries, set up build configs
- Day 3-4: Create chart theme system
- Day 5: Implement basic map workspace

### Week 2: Core Visualizations
- Day 1-2: Complete map features (markers, routes, layers)
- Day 3-4: Build recovery graph
- Day 5: Create temperature and timeline charts

### Week 3: Advanced Features
- Day 1-2: Supply flow Sankey and comparison charts
- Day 3: Inventory and incident visualizations
- Day 4: System topology
- Day 5: Coordination system

### Week 4: Integration & Polish
- Day 1-2: Connect all visualizations to actual data
- Day 3: Scenario storytelling
- Day 4: Native platform implementations
- Day 5: Testing, optimization, documentation

---

## Success Metrics

**Functional**:
- ✅ All visualizations render with actual data
- ✅ Interactions work (click, zoom, filter, select)
- ✅ Coordinated selection across panels
- ✅ Real-time updates via WebSocket
- ✅ Responsive layouts (desktop/tablet/mobile)

**Technical**:
- ✅ All 52 existing tests still pass
- ✅ Web builds successfully (<5MB total bundle)
- ✅ Native exports successfully
- ✅ No console errors or warnings
- ✅ Accessible (keyboard nav, screen reader labels)

**Visual**:
- ✅ Professional quality (Palantir/Grafana reference)
- ✅ Consistent design system
- ✅ Smooth animations (60fps)
- ✅ Light and dark themes
- ✅ No generic dashboard look

---

**Total Implementation Time**: 60-90 hours (1.5-2 weeks full-time, or 3-4 weeks part-time)

This architecture provides complete technical foundation for systematic implementation.

