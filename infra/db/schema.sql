-- Authoritative ledger. Money is integer minor units; quantities are numeric kg.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE IF NOT EXISTS locations (
  id text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL,
  lat double precision NOT NULL,
  lon double precision NOT NULL,
  region text NOT NULL,
  capacity_kg integer NOT NULL DEFAULT 0,
  docks integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  name text NOT NULL,
  unit text NOT NULL,
  category text NOT NULL,
  temp_min_c double precision NOT NULL,
  temp_max_c double precision NOT NULL,
  shelf_life_hours integer NOT NULL,
  unit_value integer NOT NULL,
  substitute_for jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS batches (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES products(id),
  lot text NOT NULL,
  qty numeric(14,3) NOT NULL CHECK (qty >= 0),
  location_id text NOT NULL REFERENCES locations(id),
  produced_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  state text NOT NULL,
  unit_cost integer NOT NULL,
  latest_temp_c double precision,
  last_temp_at timestamptz
);

CREATE TABLE IF NOT EXISTS holdings (
  batch_id text NOT NULL REFERENCES batches(id),
  location_id text NOT NULL REFERENCES locations(id),
  on_hand numeric(14,3) NOT NULL CHECK (on_hand >= 0),
  encumbered numeric(14,3) NOT NULL DEFAULT 0 CHECK (encumbered >= 0),
  reserved numeric(14,3) NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  unavailable numeric(14,3) NOT NULL DEFAULT 0 CHECK (unavailable >= 0),
  PRIMARY KEY (batch_id, location_id),
  CONSTRAINT holdings_conserved CHECK (encumbered + reserved + unavailable <= on_hand)
);

CREATE TABLE IF NOT EXISTS shipments (
  id text PRIMARY KEY,
  vehicle_id text NOT NULL,
  origin_location_id text NOT NULL REFERENCES locations(id),
  destination_location_id text NOT NULL REFERENCES locations(id),
  depart_at timestamptz NOT NULL,
  eta_at timestamptz NOT NULL,
  arrived_at timestamptz,
  status text NOT NULL,
  reefer boolean NOT NULL,
  temperature_c double precision,
  last_ping_at timestamptz,
  distance_km double precision NOT NULL,
  driver text NOT NULL,
  source text NOT NULL,
  notes text
);

CREATE TABLE IF NOT EXISTS shipment_cargo (
  shipment_id text NOT NULL REFERENCES shipments(id),
  batch_id text NOT NULL,
  product_id text NOT NULL REFERENCES products(id),
  qty numeric(14,3) NOT NULL CHECK (qty >= 0),
  verified_qty numeric(14,3) NOT NULL DEFAULT 0,
  PRIMARY KEY (shipment_id, batch_id)
);

CREATE TABLE IF NOT EXISTS requirements (
  id text PRIMARY KEY,
  demand_owner text NOT NULL,
  customer text NOT NULL,
  location_id text NOT NULL REFERENCES locations(id),
  product_id text NOT NULL REFERENCES products(id),
  qty_requested numeric(14,3) NOT NULL CHECK (qty_requested >= 0),
  earliest_at timestamptz NOT NULL,
  latest_at timestamptz NOT NULL,
  priority text NOT NULL,
  protected boolean NOT NULL DEFAULT false,
  served_qty numeric(14,3) NOT NULL DEFAULT 0 CHECK (served_qty >= 0),
  late_served_qty numeric(14,3) NOT NULL DEFAULT 0,
  historical_miss_qty numeric(14,3) NOT NULL DEFAULT 0,
  backlog_qty numeric(14,3) NOT NULL DEFAULT 0,
  status text NOT NULL,
  allowed_substitute_product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  source text NOT NULL,
  unit_value integer NOT NULL,
  notes text,
  CONSTRAINT requirements_served_cap CHECK (served_qty + late_served_qty + backlog_qty <= qty_requested)
);

CREATE TABLE IF NOT EXISTS resources (
  id text PRIMARY KEY,
  kind text NOT NULL,
  name text NOT NULL,
  location_id text REFERENCES locations(id),
  capacity_kg numeric(14,3),
  reefer boolean,
  cost_per_km integer,
  supplies jsonb NOT NULL DEFAULT '[]'::jsonb,
  available_from timestamptz NOT NULL,
  available_to timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS resource_claims (
  id text PRIMARY KEY,
  resource_id text NOT NULL REFERENCES resources(id),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  plan_id text NOT NULL,
  action_id text NOT NULL,
  status text NOT NULL,
  CHECK (end_at > start_at)
);
CREATE INDEX IF NOT EXISTS resource_claims_range ON resource_claims USING gist (resource_id, tstzrange(start_at, end_at));
ALTER TABLE resource_claims DROP CONSTRAINT IF EXISTS resource_claims_no_overlap;
ALTER TABLE resource_claims ADD CONSTRAINT resource_claims_no_overlap
  EXCLUDE USING gist (resource_id WITH =, tstzrange(start_at, end_at) WITH &&)
  WHERE (status <> 'released');

CREATE TABLE IF NOT EXISTS evidence (
  id text PRIMARY KEY,
  kind text NOT NULL,
  subject_id text NOT NULL,
  subject_type text NOT NULL,
  recorded_at timestamptz NOT NULL,
  effective_at timestamptz NOT NULL,
  payload jsonb NOT NULL,
  source text NOT NULL,
  confidence double precision NOT NULL,
  supersedes text
);

CREATE TABLE IF NOT EXISTS incidents (
  id text PRIMARY KEY,
  kind text NOT NULL,
  severity text NOT NULL,
  cause text NOT NULL,
  status text NOT NULL,
  detected_at timestamptz NOT NULL,
  shipment_id text,
  location_id text,
  product_id text,
  affected_requirement_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text NOT NULL,
  closure text NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
  id text PRIMARY KEY,
  incident_id text NOT NULL,
  version integer NOT NULL,
  status text NOT NULL,
  snapshot_version integer NOT NULL,
  signature text NOT NULL,
  plan jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telemetry (
  event_id text PRIMARY KEY,
  shipment_id text NOT NULL REFERENCES shipments(id),
  observed_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL,
  temp_c double precision NOT NULL,
  lat double precision NOT NULL,
  lon double precision NOT NULL,
  seq bigint NOT NULL,
  source text NOT NULL
);
CREATE INDEX IF NOT EXISTS telemetry_shipment_time ON telemetry (shipment_id, observed_at, seq);

CREATE TABLE IF NOT EXISTS outbox (
  id bigserial PRIMARY KEY,
  topic text NOT NULL,
  key text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS outbox_unpublished ON outbox (id) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS processed_events (
  event_id text PRIMARY KEY,
  kind text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  result jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  role text NOT NULL,
  password_hash text NOT NULL,
  scopes jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS audit_log (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  role text NOT NULL,
  action text NOT NULL,
  subject text NOT NULL,
  detail jsonb NOT NULL,
  prev_hash text NOT NULL,
  hash text NOT NULL
);

CREATE TABLE IF NOT EXISTS cycle_runs (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  snapshot_version integer NOT NULL,
  incident_count integer NOT NULL,
  selected_plan_ids jsonb NOT NULL,
  baseline_objective jsonb NOT NULL,
  notes jsonb NOT NULL DEFAULT '[]'::jsonb
);

-- Serialize feasibility-changing writes with the final dispatch check.
CREATE TABLE IF NOT EXISTS network_revision (
  singleton boolean PRIMARY KEY CHECK (singleton),
  version bigint NOT NULL DEFAULT 1
);
INSERT INTO network_revision(singleton) VALUES (true) ON CONFLICT DO NOTHING;
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS quality_hold boolean NOT NULL DEFAULT false;

-- Bind a database once at provisioning. The application never changes its mode.
CREATE TABLE IF NOT EXISTS operating_environment (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 mode text NOT NULL CHECK(mode IN ('simulation','live')),
 simulated_at timestamptz,
 CHECK(mode='simulation' OR simulated_at IS NULL)
);

CREATE TABLE IF NOT EXISTS purchase_drafts (
  revision bigint NOT NULL,
  requirement_id text NOT NULL,
  proposed_at timestamptz NOT NULL,
  draft jsonb NOT NULL,
  PRIMARY KEY (revision, requirement_id)
);
