import type {
  Batch,
  Holding,
  Incident,
  Location,
  NetworkSnapshot,
  Policy,
  Product,
  Requirement,
  Resource,
  Shipment,
} from '@sc/contracts';
import { DEFAULT_POLICY } from '@sc/contracts';

export const NOW = '2026-11-12T08:00:00.000Z';
export const H = (h: number, m = 0): string => {
  const base = Date.parse('2026-11-12T00:00:00.000Z');
  return new Date(base + h * 3_600_000 + m * 60_000).toISOString();
};

export function testPolicy(overrides: Partial<Policy> = {}): Policy {
  return { ...DEFAULT_POLICY, vehicleSpeedKmh: 60, ...overrides };
}

export function testLocation(id: string, lat = 10, lon = 76, overrides: Partial<Location> = {}): Location {
  return { id, name: id.toUpperCase(), kind: 'hub', lat, lon, region: 'test', capacityKg: 10_000, docks: 2, ...overrides };
}

export function testProduct(id = 'milk', overrides: Partial<Product> = {}): Product {
  return {
    id,
    name: 'Milk',
    unit: 'kg',
    category: 'dairy',
    tempMinC: 2,
    tempMaxC: 8,
    shelfLifeHours: 72,
    unitValue: 250,
    substituteFor: [],
    ...overrides,
  };
}

export function testRequirement(overrides: Partial<Requirement> & { id: string }): Requirement {
  return {
    demandOwner: 'owner',
    customer: 'Customer',
    locationId: 'B',
    productId: 'milk',
    qtyRequested: 100,
    earliestAt: H(6),
    latestAt: H(14),
    priority: 'critical',
    protected: false,
    servedQty: 0,
    lateServedQty: 0,
    historicalMissQty: 0,
    backlogQty: 0,
    status: 'open',
    allowedSubstituteProductIds: [],
    source: 'contract',
    unitValue: 250,
    ...overrides,
  };
}

export function testBatch(overrides: Partial<Batch> & { id: string }): Batch {
  return {
    productId: 'milk',
    lot: 'L1',
    qty: 100,
    locationId: 'A',
    producedAt: H(0),
    expiresAt: H(48),
    state: 'available',
    unitCost: 200,
    ...overrides,
  };
}

export function testHolding(overrides: Partial<Holding> & { batchId: string; locationId: string }): Holding {
  return { onHand: 100, encumbered: 0, reserved: 0, unavailable: 0, ...overrides };
}

export function testVehicle(overrides: Partial<Resource> & { id: string }): Resource {
  return {
    kind: 'vehicle',
    name: overrides.id,
    locationId: 'A',
    capacityKg: 200,
    reefer: true,
    costPerKm: 100,
    availableFrom: H(0),
    availableTo: H(30),
    ...overrides,
  };
}

export function testShipment(overrides: Partial<Shipment> & { id: string }): Shipment {
  return {
    vehicleId: 'V1',
    originLocationId: 'A',
    destinationLocationId: 'B',
    departAt: H(6),
    etaAt: H(9),
    status: 'in_transit',
    cargo: [{ batchId: 'b1', productId: 'milk', qty: 100, verifiedQty: 0 }],
    reefer: true,
    temperatureC: 5,
    distanceKm: 30,
    driver: 'Dana',
    source: 'own',
    ...overrides,
  };
}

export function testIncident(overrides: Partial<Incident> & { id: string }): Incident {
  return {
    kind: 'stockout_risk',
    severity: 'urgent',
    cause: 'known',
    status: 'open',
    detectedAt: NOW,
    affectedRequirementIds: [],
    evidenceIds: [],
    summary: 'test',
    closure: 'modeled_scope',
    ...overrides,
  };
}

export function testSnapshot(overrides: Partial<NetworkSnapshot> = {}): NetworkSnapshot {
  return {
    now: NOW,
    version: 1,
    locations: [testLocation('A'), testLocation('B', 10.2, 76.2)],
    products: [testProduct()],
    batches: [testBatch({ id: 'b1' })],
    holdings: [testHolding({ batchId: 'b1', locationId: 'A', onHand: 100 })],
    shipments: [],
    requirements: [testRequirement({ id: 'R1' })],
    resources: [testVehicle({ id: 'V1' })],
    claims: [],
    evidence: [],
    incidents: [],
    plans: [],
    policy: testPolicy(),
    ...overrides,
  };
}


// Cargo is already in transport custody, not duplicated at the origin.
export function receiptSeed(now: string, earliestAt = H(8), latestAt = H(14)): NetworkSnapshot {
  return testSnapshot({
    now,
    holdings: [],
    shipments: [testShipment({ id: 'receipt-fixture', status: 'arrived', arrivedAt: H(7) })],
    requirements: [testRequirement({ id: 'R1', earliestAt, latestAt, qtyRequested: 100 })],
  });
}
