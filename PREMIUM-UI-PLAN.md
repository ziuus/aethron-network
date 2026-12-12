# SupplyChain Sentinel — Premium UI Implementation Plan

**Branch**: `feat/premium-ui`  
**Status**: Phase 1 - Architecture inspection complete

---

## Architecture Analysis

### Existing Structure ✅
- **Microfrontend**: Shell + 2 remotes (control-room, assurance)
- **Cross-platform**: React Native + React Native Web (single codebase)
- **Shared UI**: `packages/ui` with screens, components, theme
- **Build system**: Vite for web, Expo for native
- **Tests**: 52 passing tests (domain logic, API, BFF, safety)

### Current Design System
**Location**: `packages/ui/src/theme.ts`, `components.tsx`

**Colors**:
- Background: `#F8FAFC`
- Panel: `#FFFFFF`
- Text: `#0F172A`
- Primary (lime): `#C2410C`, `#EA580C`

**Components**:
- Basic: T (text), Panel, Badge, Button, Metric, Bar, Field
- Simple styling with StyleSheet
- React Native primitives (View, Text, Pressable, TextInput)

**Screens**:
- LoginScreen
- OverviewScreen
- RequirementsScreen
- PlansScreen
- ShipmentsScreen
- AlertsScreen
- InventoryScreen
- SimulationScreen

---

## Implementation Strategy

### Phase 2: Design System Foundation (CURRENT)
1. ✅ Create new design tokens system
2. ✅ Install essential web-only dependencies
3. ✅ Create premium component library with platform adapters
4. ✅ Set up Tailwind CSS for web (.web.tsx files only)

### Phase 3: Premium Component Library
Focus on creating adaptable components that work in React Native with web enhancements:

**Core Components**:
- Command palette (web-only with keyboard shortcuts)
- Enhanced navigation with animations
- Premium cards with hover states
- Advanced charts (web: ECharts, native: react-native-svg)
- Interactive maps (web: MapLibre, native: react-native-maps fallback)
- Toast/notification system with Sonner
- Modal/drawer system
- Table with sorting/filtering

**Animation Strategy**:
- Web: Motion library
- Native: Reanimated (if installed, otherwise graceful degradation)
- Shared layout transitions where possible

### Phase 4: Key Screen Transformations
Priority order based on impact:

1. **Login Screen** - Premium brand experience
2. **Overview/Dashboard** - Map-first operational command center
3. **Recovery Studio (Plans)** - Interactive recovery graph
4. **Shipments** - Temperature monitoring with charts
5. **Alerts** - Linear-inspired incident inbox
6. **Inventory** - Professional data grid

### Phase 5: Cross-Platform Verification
- Build web shell + remotes
- Export Android/iOS bundles
- Test responsive layouts
- Verify all 52 tests still pass

---

## Technical Constraints

### MUST PRESERVE
- ✅ Microfrontend architecture (shell + remotes)
- ✅ Single codebase cross-platform (React Native + Web)
- ✅ Shared `packages/ui` for components
- ✅ BFF/API contracts and backend
- ✅ All 52 existing tests
- ✅ Expo version (no forced upgrades)

### Platform-Specific Isolation
- **Web-only**: `.web.tsx` files, Tailwind, shadcn, MapLibre, ECharts
- **Native**: React Native primitives, platform-specific maps/charts
- **Shared**: Domain logic, API client, state management, design tokens

### Dependency Strategy
- Install web deps in `apps/web` or web-specific workspaces
- Keep `packages/ui/package.json` minimal (React Native compatible)
- Use conditional imports: `Platform.OS === 'web'`
- Create adapter pattern for complex components

---

## Design Language

### Color Palette (Updated)
**Primary Brand**: `#EA580C` (Orange)
**Navigation**: `#111827` (Dark charcoal)
**Light Workspace**: `#F8FAFC`
**Surface**: `#FFFFFF`

**Semantic**:
- Success: `#16A34A`
- Critical: `#DC2626`
- Warning: `#D97706`
- Info: `#2563EB`

**Dark Theme**:
- Background: `#0A0A0A`
- Surface: `#171717`
- Border: `#262626`

### Typography
- **Primary**: Geist or Inter
- **Mono**: Geist Mono or JetBrains Mono
- **Scales**: 11px (labels), 13px (body), 15px (emphasis), 18px (headings), 24px (titles)
- **Features**: Tabular nums for metrics, -0.02em tracking for headings

### Component Principles
- **Restrained animations**: 150-250ms, ease-out
- **Subtle shadows**: max 0 4px 12px rgba(0,0,0,0.08)
- **Consistent spacing**: 4px base grid (4, 8, 12, 16, 20, 24, 32, 40, 48)
- **Professional density**: Comfortable but not wasteful of space
- **Clear hierarchy**: Visual weight matches information importance

---

## Premium Component Sources

### Adopted Components
Selectively adapt source code (not full library installs):

1. **React Bits** (animated backgrounds)
   - Grid Motion for login background
   - Count Up for metrics

2. **Magic UI** (interactive elements)
   - Number Ticker
   - Animated Beam for recovery connections

3. **Motion Primitives** (transitions)
   - Page transitions
   - Drawer animations

4. **shadcn/ui** (base components)
   - Command palette
   - Dialogs/sheets
   - Form components
   - Data table

### Integration Approach
- Extract component source into `packages/ui/src/premium/`
- Adapt to work with React Native StyleSheet where possible
- Create `.web.tsx` overrides for web-specific implementations
- Unify under Sentinel design tokens
- Keep bundle size reasonable (<500KB additional for web)

---

## Implementation Notes

### Token Budget
Due to token constraints, implementation will focus on:
1. Core design system (tokens, base components)
2. One fully transformed screen (Overview → Command Center)
3. Premium login experience
4. Recovery studio visual upgrade
5. Documentation of remaining work

### Testing Strategy
- Run `npm test` after each major change
- Verify `npm run build:web` succeeds
- Test native export: `cd apps/native && npx expo export`
- Visual inspection with browser DevTools
- Screenshot capture for review

### Git Strategy
- All work in `feat/premium-ui` branch
- Atomic commits per screen/component
- Clear commit messages
- Final PR with before/after screenshots

---

## Success Criteria

### Must Have
- ✅ All 52 tests passing
- ✅ Web builds successfully
- ✅ Native exports successfully
- Professional visual quality (no AI-generic look)
- Cohesive orange/charcoal brand
- Functional light/dark themes
- Responsive layouts (desktop, tablet, mobile)
- Smooth animations (not overdone)
- Accessible (WCAG contrast, keyboard nav)

### Nice to Have
- Interactive command palette (web)
- Advanced map visualization
- Real-time WebSocket indicators
- Animated recovery graph
- Chart zoom/pan interactions
- Split panels with resize

---

**Next Step**: Install essential dependencies and create design token system

