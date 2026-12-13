import { useEffect, useState, type FormEvent } from 'react';
import type { Workspace } from '@sc/ui';
import { canRecord } from '@sc/contracts';
import { ArrowUpRight, Check } from 'lucide-react';

const labels = {
  team: 'Team',
  location: 'Location',
  product: 'Product',
  vehicle: 'Vehicle',
  batch: 'Batch',
  requirement: 'Demand',
  shipment: 'Shipment',
  telemetry: 'Telemetry',
};
type Kind = keyof typeof labels;
const roles = { driver: 'Driver', dispatcher: 'Dispatcher', buyer: 'Warehouse Manager', supervisor: 'Supervisor' };
type Account = { name: string; role: string; id: string };
export function Intake({ w }: { w: Workspace }) {
  const s = w.snapshot!;
  const live = s.mode === 'live',
    supervisor = ['supervisor', 'admin'].includes(w.role);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [kind, choose] = useState<Kind>(
    w.role === 'dispatcher' ? 'shipment' : w.role === 'buyer' ? 'batch' : live ? 'team' : 'location',
  );
  const [role, setRole] = useState('driver'),
    [busy, save] = useState(false),
    [message, say] = useState(''),
    [credential, show] = useState('');
  const [origin, select] = useState(s.locations[0]?.id ?? '');
  const [revision, update] = useState(0);
  useEffect(() => {
    if (!live || w.role === 'buyer') return;
    let valid = true;
    w.client
      .team()
      .then((list) => {
        if (valid) setAccounts(list);
      })
      .catch(() => {
        if (valid) say('Account directory unavailable');
      });
    return () => {
      valid = false;
    };
  }, [live, w.client, w.role, revision]);
  const sites = s.locations.map((l) => [l.id, l.name]);
  const drivers = live ? accounts.filter((a) => a.role === 'driver').map((a) => [a.id, a.name]) : [['Asha', 'Asha']];
  const batches = s.holdings
    .filter((h) => h.locationId === origin && h.onHand > h.encumbered + h.reserved + h.unavailable)
    .map((h) => [h.batchId, h.batchId + ' · ' + (h.onHand - h.encumbered - h.reserved - h.unavailable) + ' free']);
  const fleet = s.resources.filter((v) => v.kind === 'vehicle' && v.locationId === origin).map((v) => [v.id, v.name]);
  const field = (label: string, key: string, type = 'text', value?: string) => (
    <label>
      {label}
      <input name={key} required type={type} defaultValue={value} step={type === 'number' ? 'any' : undefined} />
    </label>
  );
  const pick = (label: string, key: string, list: string[][]) => (
    <label>
      {label}
      <select
        required
        name={key}
        onChange={(e) => {
          if (key === 'role') setRole(e.target.value);
          if (key === 'originLocationId') select(e.target.value);
        }}
      >
        {!list.length && <option value="">None available</option>}
        {list.map(([id, title]) => (
          <option key={id} value={id}>
            {title}
          </option>
        ))}
      </select>
    </label>
  );
  const opts = (label: string, key: string, list: string[]) =>
    pick(
      label,
      key,
      list.map((x) => [x, x.replaceAll('_', ' ')]),
    );
  const when = (label: string, key: string, minutes: number) =>
    field(
      label + ' · UTC',
      key,
      'datetime-local',
      new Date(Date.parse(s.now) + minutes * 60000).toISOString().slice(0, 16),
    );
  const coords = (
    <>
      {field('Latitude', 'lat', 'number')}
      {field('Longitude', 'lon', 'number')}
    </>
  );
  const site = pick('Location', 'locationId', sites);
  const product = pick(
    'Product',
    'productId',
    s.products.map((p) => [p.id, p.name + ' · ' + p.unit]),
  );
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data: Record<string, unknown> = {};
    for (const input of Array.from(form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select'))) {
      const value = input.value.trim();
      data[input.name] =
        input.type === 'number'
          ? Number(value)
          : input.type === 'datetime-local'
            ? new Date(value + 'Z').toISOString()
            : input instanceof HTMLInputElement && input.type === 'checkbox'
              ? (input as HTMLInputElement).checked
              : value;
    }
    save(true);
    say('');
    show('');
    try {
      if (kind === 'team') {
        const result = await w.client.createAccount(data);
        show(result.password);
        say('Account created. Share this password privately. It is shown once.');
      } else if (kind === 'telemetry') {
        const at = live ? new Date().toISOString() : s.now;
        const result = await w.client.ingestTelemetry([
          {
            ...data,
            eventId: crypto.randomUUID(),
            observedAt: at,
            recordedAt: at,
            seq: Date.parse(at),
            source: 'manual',
          },
        ]);
        say(result.accepted ? 'Reading received' : 'Reading already processed');
      } else {
        if (kind === 'shipment') {
          data.cargo = [{ batchId: data.batchId, qty: data.qty }];
          data.source = 'own';
          delete data.qty;
          delete data.batchId;
        }
        await w.client.record(kind, data);
        say(labels[kind] + ' saved');
      }
      update((x) => x + 1);
      await w.refresh();
    } catch (error) {
      say(error instanceof Error ? error.message : 'Unable to save');
    } finally {
      save(false);
    }
  }
  return (
    <div className="ops-intake">
      <div className="ops-picker">
        {(Object.keys(labels) as Kind[])
          .filter((k) =>
            k === 'team'
              ? live && supervisor
              : k === 'telemetry'
                ? supervisor || w.role === 'dispatcher'
                : canRecord(w.role, k),
          )
          .map((k) => (
            <button
              key={k}
              disabled={busy}
              aria-pressed={kind === k}
              onClick={() => {
                choose(k);
                show('');
                say('');
                select(s.locations[0]?.id ?? '');
                setRole('driver');
              }}
            >
              {labels[k]}
            </button>
          ))}
      </div>
      <form key={kind + revision} onSubmit={send}>
        {kind === 'team' ? (
          <>
            {field('Full name', 'name')}
            {field('Work email', 'email', 'email')}
            {pick('Workspace', 'role', Object.entries(roles))}
            {role === 'buyer' && pick('Assigned location', 'location', sites)}
          </>
        ) : kind === 'telemetry' ? (
          <>
            {pick(
              'Shipment',
              'shipmentId',
              s.shipments.map((x) => [x.id, x.id + ' · ' + x.vehicleId]),
            )}
            {coords}
            {field('Temperature · °C', 'tempC', 'number')}
          </>
        ) : (
          field(labels[kind] + ' ID', 'id')
        )}
        {kind === 'location' && (
          <>
            {field('Name', 'name')}
            {opts('Type', 'kind', ['hub', 'warehouse', 'cold_store', 'retail', 'farm', 'kitchen', 'market'])}
            {field('Region', 'region')}
            {coords}
            {field('Capacity · kg', 'capacityKg', 'number')}
            {field('Docks', 'docks', 'number')}
          </>
        )}
        {kind === 'product' && (
          <>
            {field('Name', 'name')}
            {field('Unit', 'unit')}
            {opts('Category', 'category', ['pharma', 'dairy', 'fresh_produce', 'dry', 'frozen'])}
            {field('Minimum °C', 'tempMinC', 'number')}
            {field('Maximum °C', 'tempMaxC', 'number')}
            {field('Shelf life · h', 'shelfLifeHours', 'number')}
            {field('Unit value · minor units', 'unitValue', 'number')}
          </>
        )}
        {kind === 'vehicle' && (
          <>
            {field('Name', 'name')}
            {site}
            {field('Capacity · kg', 'capacityKg', 'number')}
            {field('Cost / km · minor units', 'costPerKm', 'number')}
            {when('Available from', 'availableFrom', -60)}
            {when('Available to', 'availableTo', 1440)}
            <label>
              <input type="checkbox" name="reefer" /> Refrigerated
            </label>
          </>
        )}
        {kind === 'batch' && (
          <>
            {site}
            {product}
            {field('Lot', 'lot')}
            {field('Quantity', 'qty', 'number')}
            {field('Unit cost · minor units', 'unitCost', 'number')}
            {when('Produced', 'producedAt', -60)}
            {when('Expires', 'expiresAt', 1440)}
            {opts('Eligibility', 'state', ['available', 'quality_hold', 'quarantined'])}
          </>
        )}
        {kind === 'requirement' && (
          <>
            {field('Customer', 'customer')}
            {site}
            {product}
            {field('Required quantity', 'qtyRequested', 'number')}
            {when('Window opens', 'earliestAt', -5)}
            {when('Deadline', 'latestAt', 360)}
            {opts('Priority', 'priority', ['standard', 'essential', 'critical', 'life_safety'])}
            <label>
              <input type="checkbox" name="protected" /> Protected commitment
            </label>
          </>
        )}
        {kind === 'shipment' && (
          <>
            {pick('Origin', 'originLocationId', sites)}
            {pick(
              'Destination',
              'destinationLocationId',
              sites.filter(([id]) => id !== origin),
            )}
            {pick('Vehicle', 'vehicleId', fleet)}
            {pick('Assigned driver', 'driver', drivers)}
            {pick('Batch', 'batchId', batches)}
            {field('Quantity', 'qty', 'number')}
            {field('Distance · km', 'distanceKm', 'number')}
            {when('Departure', 'departAt', 0)}
            {when('ETA', 'etaAt', 120)}
            <small>Creates a planned trip. Physical dispatch is external.</small>
          </>
        )}
        <button className="ops-save" disabled={busy}>
          {busy
            ? 'Saving…'
            : kind === 'team'
              ? 'Create account'
              : kind === 'shipment'
                ? 'Assign trip'
                : kind === 'telemetry'
                  ? 'Send reading'
                  : 'Save ' + labels[kind].toLowerCase()}
          <ArrowUpRight size={16} />
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      {credential && (
        <div className="ops-secret">
          <code>{credential}</code>
          <button
            onClick={() => {
              show('');
              say('');
            }}
          >
            Dismiss
          </button>
        </div>
      )}
      {kind === 'team' &&
        accounts.map((a) => (
          <div className="ops-person" key={a.id}>
            <Check size={15} />
            {a.name}
            <small>{roles[a.role as keyof typeof roles] ?? a.role}</small>
          </div>
        ))}
    </div>
  );
}
