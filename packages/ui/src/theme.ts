import { Platform } from 'react-native';
export const colors = {
  bg: Platform.OS === 'web' ? 'var(--bg, #F8FAFC)' : '#F8FAFC',
  panel: Platform.OS === 'web' ? 'var(--panel, #FFFFFF)' : '#FFFFFF',
  panelAlt: Platform.OS === 'web' ? 'var(--panelAlt, #F1F5F9)' : '#F1F5F9',
  raised: Platform.OS === 'web' ? 'var(--raised, #FFFFFF)' : '#FFFFFF',
  border: Platform.OS === 'web' ? 'var(--border, #CBD5E1)' : '#CBD5E1',
  borderSoft: Platform.OS === 'web' ? 'var(--borderSoft, #E2E8F0)' : '#E2E8F0',
  text: Platform.OS === 'web' ? 'var(--text, #0F172A)' : '#0F172A',
  muted: Platform.OS === 'web' ? 'var(--muted, #475569)' : '#475569',
  faint: Platform.OS === 'web' ? 'var(--faint, #52647A)' : '#52647A',
  lime: Platform.OS === 'web' ? 'var(--accent)' : '#b84610',
  limeDim: '#e67231',
  accentSoft: Platform.OS === 'web' ? 'var(--orange50)' : '#fff0e6',
  amber: Platform.OS === 'web' ? 'var(--warning)' : '#956016',
  red: Platform.OS === 'web' ? 'var(--danger)' : '#b33e35',
  blue: Platform.OS === 'web' ? 'var(--muted)' : '#666661',
  teal: Platform.OS === 'web' ? 'var(--success)' : '#247154',
  violet: Platform.OS === 'web' ? 'var(--muted)' : '#666661',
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
