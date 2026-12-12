import { Platform } from 'react-native';
/**
 * Design System Tokens — SupplyChain Sentinel Premium
 *
 * Orange-themed supply chain intelligence platform
 * Professional data visualization aesthetic
 */

// Core Brand Colors — Orange Primary + Neutral Base
export const colors = {
  // Primary Orange Palette
  orange50: Platform.OS === 'web' ? 'var(--orange50, #FFF7ED)' : '#FFF7ED',
  orange100: Platform.OS === 'web' ? 'var(--orange50)' : '#fff0e6',
  orange200: '#FED7AA',
  orange300: '#FDBA74',
  orange400: '#e98242',
  orange500: '#CC5015', // Primary brand
  orange600: Platform.OS === 'web' ? 'var(--accent)' : '#b84610', // Primary dark
  orange700: Platform.OS === 'web' ? 'var(--accent)' : '#b84610',
  orange800: '#9A3412',
  orange900: '#7C2D12',

  // Neutral Palette
  slate50: '#F8FAFC',
  slate100: Platform.OS === 'web' ? 'var(--slate100, #F1F5F9)' : '#F1F5F9',
  slate200: Platform.OS === 'web' ? 'var(--borderSoft)' : '#e9e9e5',
  slate300: Platform.OS === 'web' ? 'var(--border)' : '#dfdfda',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate600: '#475569',
  slate700: '#334155',
  slate800: '#1E293B',
  slate900: '#0F172A',

  successBg: Platform.OS === 'web' ? 'var(--positive-bg)' : '#e9f5ee',
  errorBg: Platform.OS === 'web' ? 'var(--negative-bg)' : '#fcefeb',
  warningBg: Platform.OS === 'web' ? 'var(--warning-bg)' : '#fcf2de',
  // Semantic Status Colors
  success: Platform.OS === 'web' ? 'var(--success)' : '#247154',
  successDim: Platform.OS === 'web' ? 'var(--success)' : '#247154',
  warning: Platform.OS === 'web' ? 'var(--warning)' : '#956016',
  warningDim: Platform.OS === 'web' ? 'var(--warning)' : '#956016',
  error: Platform.OS === 'web' ? 'var(--danger)' : '#b33e35',
  errorDim: Platform.OS === 'web' ? 'var(--danger)' : '#b33e35',
  info: Platform.OS === 'web' ? 'var(--muted)' : '#686862',
  infoDim: Platform.OS === 'web' ? 'var(--muted)' : '#686862',

  // Surface & Background
  bg: Platform.OS === 'web' ? 'var(--bg, #FAFBFC)' : '#FAFBFC',
  bgDark: '#F8FAFC',
  panel: Platform.OS === 'web' ? 'var(--panel, #FFFFFF)' : '#FFFFFF',
  panelAlt: Platform.OS === 'web' ? 'var(--panelAlt, #F9FAFB)' : '#F9FAFB',
  raised: Platform.OS === 'web' ? 'var(--raised, #FFFFFF)' : '#FFFFFF',
  overlay: 'rgba(15, 23, 42, 0.7)',

  // Borders
  border: Platform.OS === 'web' ? 'var(--border, #E2E8F0)' : '#E2E8F0',
  borderSoft: Platform.OS === 'web' ? 'var(--borderSoft, #F1F5F9)' : '#F1F5F9',
  borderEmphasis: '#CBD5E1',
  borderOrange: '#FED7AA',

  // Text
  text: Platform.OS === 'web' ? 'var(--text, #0F172A)' : '#0F172A',
  textMuted: Platform.OS === 'web' ? 'var(--textMuted, #475569)' : '#475569',
  textFaint: Platform.OS === 'web' ? 'var(--textFaint, #64748B)' : '#64748B',
  textInverse: '#FFFFFF',
  textOrange: '#EA580C',

  // Interactive
  link: '#CC5015',
  linkHover: '#EA580C',
  focus: '#e98242',
};

// Typography Scale — Inter + JetBrains Mono
export const typography = {
  // Font Families
  fontSans: '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  fontMono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  fontDisplay: '"Inter", sans-serif',

  // Font Sizes
  fontSize: {
    xs: 11,
    sm: 13,
    base: 15,
    lg: 17,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
    '5xl': 48,
    '6xl': 60,
  },

  // Font Weights
  fontWeight: {
    normal: '400' as const,
    medium: '500' as const,
    semibold: '600' as const,
    bold: '700' as const,
  },

  // Line Heights
  lineHeight: {
    tight: 1.25,
    snug: 1.375,
    normal: 1.5,
    relaxed: 1.625,
    loose: 2,
  },

  // Letter Spacing
  letterSpacing: {
    tighter: -0.05,
    tight: -0.025,
    normal: 0,
    wide: 0.025,
    wider: 0.05,
  },
};

// Spacing Scale — 4px base unit
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  '3xl': 48,
  '4xl': 64,
  '5xl': 96,
  '6xl': 128,
};

// Border Radius
export const radius = {
  none: 0,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  '2xl': 24,
  full: 9999,
};

// Shadows — Elevation system
export const shadows = {
  sm: '0 1px 2px rgba(0, 0, 0, 0.05)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
  '2xl': '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
  orange: '0 4px 14px rgba(249, 115, 22, 0.25)',
  inner: 'inset 0 2px 4px rgba(0, 0, 0, 0.06)',
};

// Z-Index Layers
export const zIndex = {
  base: 0,
  dropdown: 1000,
  sticky: 1100,
  overlay: 1200,
  modal: 1300,
  popover: 1400,
  toast: 1500,
  tooltip: 1600,
};

// Transitions & Animation
export const motion = {
  duration: {
    fast: 150,
    base: 200,
    slow: 300,
    slower: 500,
  },
  easing: {
    default: 'cubic-bezier(0.4, 0, 0.2, 1)',
    in: 'cubic-bezier(0.4, 0, 1, 1)',
    out: 'cubic-bezier(0, 0, 0.2, 1)',
    inOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
  },
};

// Breakpoints — Mobile-first responsive design
export const breakpoints = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
};

// Icon Sizes
export const iconSize = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
  '2xl': 48,
};

// Status Color Mapping
export const statusColors = {
  verified: colors.success,
  fulfilled: colors.success,
  resolved: colors.success,
  arrived: colors.success,

  rejected: colors.error,
  failed: colors.error,
  missed: colors.error,
  critical: colors.error,

  reserved: colors.warning,
  authorized: colors.warning,
  dispatched: colors.warning,
  partially_executed: colors.warning,
  delayed: colors.warning,

  proposed: colors.info,
  validated: colors.info,
  in_transit: colors.info,
  open: colors.info,

  default: colors.textMuted,
};

// Supply Chain Specific Colors
export const supplyChainColors = {
  // Temperature Zones
  tempCritical: '#DC2626',
  tempWarning: '#F59E0B',
  tempNormal: '#10B981',

  // Priority Levels
  priorityCritical: '#DC2626',
  priorityHigh: '#CC5015',
  priorityMedium: '#F59E0B',
  priorityLow: '#3B82F6',

  // Resource Types
  vaccine: '#8B5CF6',
  medicine: '#EC4899',
  equipment: '#14B8A6',
  supply: '#6366F1',

  // Vehicle Status
  vehicleActive: '#10B981',
  vehicleIdle: '#94A3B8',
  vehicleMaintenance: '#F59E0B',
  vehicleOffline: '#64748B',

  // Facility Types
  warehouse: '#3B82F6',
  hospital: '#EF4444',
  clinic: '#CC5015',
  lab: '#8B5CF6',
};

// Map & Visualization Colors
export const visualizationColors = {
  // Heatmap Scale (Blue to Orange to Red)
  heatmap: [
    '#DBEAFE',
    '#93C5FD',
    '#60A5FA',
    '#3B82F6',
    '#FED7AA',
    '#FDBA74',
    '#e98242',
    '#CC5015',
    '#EF4444',
    '#DC2626',
  ],

  // Route Colors
  routePrimary: '#CC5015',
  routeSecondary: '#3B82F6',
  routeAlternate: '#8B5CF6',
  routeBackup: '#10B981',

  // Chart Palette
  chart: [
    '#CC5015', // Orange
    '#3B82F6', // Blue
    '#10B981', // Green
    '#8B5CF6', // Purple
    '#F59E0B', // Amber
    '#EC4899', // Pink
    '#14B8A6', // Teal
    '#EF4444', // Red
  ],
};

// Component-Specific Tokens
export const components = {
  button: {
    height: {
      sm: 32,
      md: 40,
      lg: 48,
    },
    padding: {
      sm: { vertical: spacing.xs, horizontal: spacing.md },
      md: { vertical: spacing.sm, horizontal: spacing.lg },
      lg: { vertical: spacing.md, horizontal: spacing.xl },
    },
  },
  input: {
    height: {
      sm: 36,
      md: 44,
      lg: 52,
    },
  },
  card: {
    padding: {
      sm: spacing.md,
      md: spacing.lg,
      lg: spacing.xl,
    },
  },
};

// Export combined theme for easy consumption
export const theme = {
  colors,
  typography,
  spacing,
  radius,
  shadows,
  zIndex,
  motion,
  breakpoints,
  iconSize,
  statusColors,
  supplyChainColors,
  visualizationColors,
  components,
};

export type Theme = typeof theme;
