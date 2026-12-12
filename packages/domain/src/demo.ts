import type {
  Batch,
  Holding,
  Incident,
  Location,
  NetworkSnapshot,
  Product,
  Requirement,
  Resource,
  Shipment,
} from '@sc/contracts';
import { DEFAULT_POLICY } from '@sc/contracts';

const BASE = Date.parse('2026-11-12T08:00:00.000Z');
const at = (h: number, m = 0): string => new Date(BASE + h * 3_600_000 + m * 60_000).toISOString();

const locations: Location[] = [
  { id: 'HUB-C', name: 'Central Hub', kind: 'hub', lat: 10.52, lon: 76.21, region: 'central', capacityKg: 50_000, docks: 4 },
  { id: 'HUB-N', name: 'North Hub', kind: 'hub', lat: 10.75, lon: 76.15, region: 'north', capacityKg: 30_000, docks: 2 },
  { id: 'HUB-S', name: 'South Hub', kind: 'hub', lat: 10.28, lon: 76.3, region: 'south', capacityKg: 20_000, docks: 2 },
  { id: 'CLINIC', name: 'District Clinic', kind: 'cold_store', lat: 10.58, lon: 76.28, region: 'central', capacityKg: 3_000, docks: 1 },
  { id: 'RETAIL-E', name: 'East Retail', kind: 'retail', lat: 10.55, lon: 76.35, region: 'east', capacityKg: 6_000, docks: 2 },
  { id: 'RETAIL-W', name: 'West Retail', kind: 'retail', lat: 10.48, lon: 76.12, region: 'west', capacityKg: 5_000, docks: 1 },
];

const products: Product[] = [
  { id: 'milk', name: 'Milk', unit: 'kg', category: 'dairy', tempMinC: 2, tempMaxC: 8, shelfLifeHours: 72, unitValue: 250, substituteFor: [] },
  { id: 'vaccine', name: 'Vaccine', unit: 'dose', category: 'pharma', tempMinC: 2, tempMaxC: 8, shelfLifeHours: 240, unitValue: 5_000, substituteFor: [] },
  { id: 'insulin', name: 'Insulin', unit: 'vial', category: 'pharma', tempMinC: 2, tempMaxC: 8, shelfLifeHours: 500, unitValue: 900, substituteFor: [] },
  { id: 'produce', name: 'Fresh Produce', unit: 'kg', category: 'fresh_produce', tempMinC: 2, tempMaxC: 10, shelfLifeHours: 48, unitValue: 120, substituteFor: [] },
];

const batches: Batch[] = [
  { id: 'B-MILK-C', productId: 'milk', lot: 'M-C', qty: 360, locationId: 'HUB-C', producedAt: at(-10), expiresAt: at(62), state: 'available', unitCost: 180 },
  { id: 'B-MILK-N', productId: 'milk', lot: 'M-N', qty: 220, locationId: 'HUB-N', producedAt: at(-8), expiresAt: at(64), state: 'available', unitCost: 180 },
  { id: 'B-VAX-C', productId: 'vaccine', lot: 'V-C', qty: 180, locationId: 'HUB-C', producedAt: at(-30), expiresAt: at(210), state: 'available', unitCost: 4_000 },
  { id: 'B-INS-C', productId: 'insulin', lot: 'I-C', qty: 90, locationId: 'HUB-C', producedAt: at(-20), expiresAt: at(480), state: 'available', unitCost: 700 },
  { id: 'B-PROD-S', productId: 'produce', lot: 'P-S', qty: 160, locationId: 'HUB-S', producedAt: at(-4), expiresAt: at(44), state: 'available', unitCost: 80 },
];

const holdings: Holding[] = batches.map((b) => {
  const shipped = b.id === 'B-VAX-C' ? 120 : b.id === 'B-INS-C' ? 60 : 0;
  return {
    batchId: b.id,
    locationId: b.locationId,
    onHand: b.qty - shipped,
    encumbered: 0,
    reserved: 0,
    unavailable: 0,
  };
});

const requirements: Requirement[] = [
  {
    id: 'R-VAX', demandOwner: 'Public Health', customer: 'District Clinic', locationId: 'CLINIC', productId: 'vaccine',
    qtyRequested: 120, earliestAt: at(8), latestAt: at(12), priority: 'life_safety', protected: true,
    servedQty: 0, lateServedQty: 0, historicalMissQty: 0, backlogQty: 0, status: 'open',
    allowedSubstituteProductIds: [], source: 'emergency', unitValue: 5_000,
  },
  {
    id: 'R-INS', demandOwner: 'Public Health', customer: 'District Clinic', locationId: 'CLINIC', productId: 'insulin',
    qtyRequested: 60, earliestAt: at(8), latestAt: at(10), priority: 'life_safety', protected: true,
    servedQty: 0, lateServedQty: 0, historicalMissQty: 0, backlogQty: 0, status: 'open',
    allowedSubstituteProductIds: [], source: 'emergency', unitValue: 900,
  },
  {
    id: 'R-MILK-E', demandOwner: 'Retail Ops', customer: 'East Retail', locationId: 'RETAIL-E', productId: 'milk',
    qtyRequested: 400, earliestAt: at(9), latestAt: at(14), priority: 'essential', protected: false,
    servedQty: 0, lateServedQty: 0, historicalMissQty: 0, backlogQty: 0, status: 'open',
    allowedSubstituteProductIds: [], source: 'contract', unitValue: 250,
  },
  {
    id: 'R-MILK-W', demandOwner: 'Retail Ops', customer: 'West Retail', locationId: 'RETAIL-W', productId: 'milk',
    qtyRequested: 150, earliestAt: at(10), latestAt: at(16), priority: 'standard', protected: false,
    servedQty: 0, lateServedQty: 0, historicalMissQty: 0, backlogQty: 0, status: 'open',
    allowedSubstituteProductIds: [], source: 'contract', unitValue: 250,
  },
  {
    id: 'R-PROD-S', demandOwner: 'School Meals', customer: 'South Schools', locationId: 'HUB-S', productId: 'produce',
    qtyRequested: 100, earliestAt: at(10), latestAt: at(15), priority: 'standard', protected: false,
    servedQty: 0, lateServedQty: 0, historicalMissQty: 0, backlogQty: 0, status: 'open',
    allowedSubstituteProductIds: [], source: 'contract', unitValue: 120,
  },
];

const resources: Resource[] = [
  { id: 'VEH-1', kind: 'vehicle', name: 'Reefer 1', locationId: 'HUB-C', capacityKg: 600, reefer: true, costPerKm: 120, availableFrom: at(0), availableTo: at(24) },
  { id: 'VEH-2', kind: 'vehicle', name: 'Reefer 2', locationId: 'HUB-N', capacityKg: 400, reefer: true, costPerKm: 110, availableFrom: at(0), availableTo: at(24) },
  { id: 'VEH-3', kind: 'vehicle', name: 'Dry Van 3', locationId: 'HUB-S', capacityKg: 800, reefer: false, costPerKm: 90, availableFrom: at(0), availableTo: at(24) },
  { id: 'DOCK-C1', kind: 'dock', name: 'Central Dock 1', locationId: 'HUB-C', availableFrom: at(0), availableTo: at(24) },
];

const shipments: Shipment[] = [
  {
    id: 'SH-1', vehicleId: 'VEH-1', originLocationId: 'HUB-C', destinationLocationId: 'CLINIC',
    departAt: at(7), etaAt: at(9), status: 'in_transit', reefer: true, temperatureC: 4.8, lastPingAt: at(7, 50),
    distanceKm: 12, driver: 'Asha',
    cargo: [
      { batchId: 'B-VAX-C', productId: 'vaccine', qty: 120, verifiedQty: 0 },
      { batchId: 'B-INS-C', productId: 'insulin', qty: 60, verifiedQty: 0 },
    ],
    source: 'own',
  },
];

export function demoSnapshot(now = at(8)): NetworkSnapshot {
  return {
    now,
    version: 1,
    locations,
    products,
    batches,
    holdings,
    shipments,
    requirements,
    resources,
    claims: [],
    evidence: [],
    incidents: [],
    plans: [],
    policy: { ...DEFAULT_POLICY, vehicleSpeedKmh: 55 },
  };
}

export function demoAlerts(incidents: Incident[]): { incidentId: string; title: string; detail: string }[] {
  return incidents.map((i) => ({
    incidentId: i.id,
    title: i.kind.replace(/_/g, ' '),
    detail: i.summary,
  }));
}
