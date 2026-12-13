import { Platform } from 'react-native';
/**
 * Design System Tokens — Aethron Network
 *
 * Premium Industrial Minimalism
 * Warm-white surfaces, charcoal depth, restrained orange accents
 */

// Core Brand Colors — Premium Industrial Palette
export const colors = {
  // Primary Orange Palette — Restrained Accent
  orange50: Platform.OS === 'web' ? 'var(--orange50, #FFF7ED)' : '#FFF7ED',
  orange100: Platform.OS === 'web' ? 'var(--orange50)' : '#FFF4E6',
  orange200: '#FFE4CC',
  orange300: '#FFD1A3',
  orange400: '#FFB366',
  orange500: '#EA580C', // Primary brand accent
  orange600: Platform.OS === 'web' ? 'var(--accent)' : '#C74A0A', // Primary dark
  orange700: Platform.OS === 'web' ? 'var(--accent)' : '#A33D08',
  orange800: '#7C2D12',
  orange900: '#5A1F0A',

  // Neutral Palette — Warm White to Charcoal
  slate50: '#FAFAF9', // Warm white
  slate100: Platform.OS === 'web' ? 'var(--slate100, #F5F5F4)' : '#F5F5F4', // Warm light
  slate200: Platform.OS === 'web' ? 'var(--borderSoft)' : '#E7E5E4', // Soft border
  slate300: Platform.OS === 'web' ? 'var(--border)' : '#D6D3D1', // Border
  slate400: '#A8A29E', // Muted
  slate500: '#78716C', // Mid gray
  slate600: '#57534E', // Charcoal light
  slate700: '#44403C', // Charcoal
  slate800: '#292524', // Charcoal dark
  slate900: '#1C1917', // Deep charcoal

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

  // Surface & Background — Warm White Base
  bg: Platform.OS === 'web' ? 'var(--bg, #FAFAF9)' : '#FAFAF9', // Warm white
  bgDark: '#F5F5F4', // Slightly darker warm
  panel: Platform.OS === 'web' ? 'var(--panel, #FFFFFF)' : '#FFFFFF', // Pure white panels
  panelAlt: Platform.OS === 'web' ? 'var(--panelAlt, #FAFAF9)' : '#FAFAF9', // Warm white alt
  raised: Platform.OS === 'web' ? 'var(--raised, #FFFFFF)' : '#FFFFFF',
  overlay: 'rgba(28, 25, 23, 0.7)', // Charcoal overlay

  // Borders — Minimal & Clean
  border: Platform.OS === 'web' ? 'var(--border, #E7E5E4)' : '#E7E5E4', // Soft warm border
  borderSoft: Platform.OS === 'web' ? 'var(--borderSoft, #F5F5F4)' : '#F5F5F4', // Barely there
  borderEmphasis: '#D6D3D1', // Stronger when needed
  borderOrange: '#FFE4CC', // Soft orange border

  // Text — Charcoal Primary
  text: Platform.OS === 'web' ? 'var(--text, #1C1917)' : '#1C1917', // Deep charcoal
  textMuted: Platform.OS === 'web' ? 'var(--textMuted, #57534E)' : '#57534E', // Charcoal light
  textFaint: Platform.OS === 'web' ? 'var(--textFaint, #78716C)' : '#78716C', // Mid gray
  textInverse: '#FAFAF9', // Warm white on dark
  textOrange: '#EA580C', // Accent text

  // Interactive — Restrained Orange
  link: '#EA580C', // Primary orange
  linkHover: '#C74A0A', // Darker on hover
  focus: '#EA580C', // Orange focus ring
};

// Typography Scale — Quicksand + JetBrains Mono
export const typography = {
  // Font Families
  fontSans: '"Quicksand", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  fontMono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  fontDisplay: '"Quicksand", sans-serif',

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

// Shadows — Subtle Elevation (Minimal)
export const shadows = {
  sm: '0 1px 2px rgba(0, 0, 0, 0.04)', // Barely visible
  md: '0 2px 8px rgba(0, 0, 0, 0.06)', // Soft lift
  lg: '0 4px 16px rgba(0, 0, 0, 0.08)', // Moderate depth
  xl: '0 8px 24px rgba(0, 0, 0, 0.1)', // Strong elevation
  '2xl': '0 16px 48px rgba(0, 0, 0, 0.12)', // Maximum depth
  orange: '0 4px 16px rgba(234, 88, 12, 0.15)', // Soft orange glow
  inner: 'inset 0 1px 2px rgba(0, 0, 0, 0.04)', // Subtle inner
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

// Supply Chain Specific Colors — Industrial Palette
export const supplyChainColors = {
  // Temperature Zones
  tempCritical: '#DC2626', // Warm red
  tempWarning: '#EA580C', // Orange
  tempNormal: '#059669', // Emerald green

  // Priority Levels
  priorityCritical: '#DC2626',
  priorityHigh: '#EA580C',
  priorityMedium: '#F59E0B',
  priorityLow: '#3B82F6',

  // Resource Types
  vaccine: '#7C3AED', // Violet
  medicine: '#EC4899', // Pink
  equipment: '#0D9488', // Teal
  supply: '#6366F1', // Indigo

  // Vehicle Status
  vehicleActive: '#059669', // Emerald
  vehicleIdle: '#78716C', // Gray
  vehicleMaintenance: '#EA580C', // Orange
  vehicleOffline: '#57534E', // Muted charcoal

  // Facility Types
  warehouse: '#3B82F6', // Blue
  hospital: '#DC2626', // Red
  clinic: '#EA580C', // Orange
  lab: '#7C3AED', // Violet
};

// Map & Visualization Colors — Monochromatic with Selective Orange
export const visualizationColors = {
  // Heatmap Scale (Warm Monochrome to Orange)
  heatmap: [
    '#F5F5F4', // Lightest warm
    '#E7E5E4',
    '#D6D3D1',
    '#A8A29E',
    '#FFE4CC', // Soft orange
    '#FFD1A3',
    '#FFB366',
    '#EA580C', // Primary orange
    '#C74A0A',
    '#A33D08', // Deepest orange
  ],

  // Route Colors — Minimal Palette
  routePrimary: '#EA580C', // Orange primary
  routeSecondary: '#78716C', // Charcoal muted
  routeAlternate: '#7C3AED', // Violet accent
  routeBackup: '#059669', // Emerald accent

  // Chart Palette — Restrained Industrial
  chart: [
    '#EA580C', // Orange (primary)
    '#78716C', // Charcoal
    '#059669', // Emerald
    '#7C3AED', // Violet
    '#F59E0B', // Amber
    '#3B82F6', // Blue
    '#0D9488', // Teal
    '#DC2626', // Red (critical)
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
