export const kg = (value: number): string => {
  if (!Number.isFinite(value)) return '—';
  return `${Math.round(value)} units`;
};

export const money = (cents: number): string => `${(cents / 100).toFixed(0)}`;

export const time = (iso?: string): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false });
};

export const day = (iso?: string): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  return date.toLocaleDateString([], { timeZone: 'UTC', month: 'short', day: '2-digit' });
};

export const clockTime = (iso?: string): string => `${day(iso)} ${time(iso)}`;

export const pct = (value: number): string => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;

export const hoursUntil = (iso: string, now: string): number =>
  (new Date(iso).getTime() - new Date(now).getTime()) / 3_600_000;

export const relative = (iso: string, now: string): string => {
  const h = hoursUntil(iso, now);
  if (!Number.isFinite(h)) return '—';
  if (h < 0) return `${Math.abs(h).toFixed(0)}h late`;
  if (h < 1) return `${Math.round(h * 60)}m left`;
  return `${h.toFixed(1)}h left`;
};

export const titleCase = (value: string): string =>
  value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
