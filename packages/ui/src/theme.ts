export const colors = {
  bg: '#F8FAFC',
  panel: '#FFFFFF',
  panelAlt: '#F1F5F9',
  raised: '#FFFFFF',
  border: '#CBD5E1',
  borderSoft: '#E2E8F0',
  text: '#0F172A',
  muted: '#475569',
  faint: '#52647A',
  lime: '#C2410C',
  limeDim: '#EA580C',
  amber: '#B45309',
  red: '#DC2626',
  blue: '#2563EB',
  teal: '#15803D',
  violet: '#6D28D9',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 18, xl: 26, xxl: 38 };

export const radius = { sm: 8, md: 12, lg: 18, pill: 999 };

export const mono = 'ui-monospace, SFMono-Regular, Menlo, monospace';

export const statusTone = (status: string): keyof typeof colors => {
  if (['verified', 'fulfilled', 'resolved', 'arrived'].includes(status)) return 'teal';
  if (['rejected', 'failed', 'missed', 'critical'].includes(status)) return 'red';
  if (['reserved', 'authorized', 'dispatched', 'partially_executed', 'delayed'].includes(status)) return 'amber';
  if (['proposed', 'validated', 'in_transit', 'open'].includes(status)) return 'blue';
  return 'muted';
};
