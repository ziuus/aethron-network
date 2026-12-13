export type { DemoRoleKey, Workspace, ScreenContext, ScreenSlots, Tab } from './AppShell';
export { AppShell } from './AppShell';
export { LoginScreen, type LoginScreenProps } from './screens/LoginScreen';
export { OverviewScreen } from './screens/OverviewScreen';
export { RequirementsScreen } from './screens/RequirementsScreen';
export { PlansScreen } from './screens/PlansScreen';
export { ShipmentsScreen } from './screens/ShipmentsScreen';
export { AlertsScreen } from './screens/AlertsScreen';
export { createHttpClient, type DemoResult, type UiClient, type PlanAction } from './client';
export { colors, space, radius, statusTone } from './theme';
export * from './format';

// Legacy components (internal use only)
export { T, Panel, Divider, Empty, Row, Pill, Bar, Field, Metric, Brand } from './components';
export { Button as LegacyButton, Badge as LegacyBadge } from './components';

// Premium Design System (primary interface)
export * from './design-system';
export * from './visual';
