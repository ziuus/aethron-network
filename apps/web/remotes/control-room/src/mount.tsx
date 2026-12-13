import { lazy, Suspense } from 'react';
const Studio = lazy(() => import('./Studio'));
import { Desktop } from './Desktop';
import { DriverView } from './DriverView';
import { WebLogin } from './WebLogin';
import { DemandScreen } from './screens/Demand';
import { ShipmentsScreen } from './screens/Shipments';
import { InventoryScreen } from './screens/Inventory';
import { RecoveryScreen } from './screens/Recovery';
import { AlertsScreen } from './screens/Alerts';
import { DemoScreen } from './screens/Demo';
import { createRoot, type Root } from 'react-dom/client';
import { AppShell } from '@sc/ui';

export interface RemoteProps {
  apiBase: string;
  mode?: 'shell' | 'standalone';
}

let root: Root | undefined;

export function mount(container: HTMLElement, props: RemoteProps): void {
  root = createRoot(container);
  root.render(
    <AppShell
      studio={(s, open) => (
        <Suspense fallback={<p>Loading workspace…</p>}>
          <Studio snapshot={s} open={open} />
        </Suspense>
      )}
      frame={(w) => <Desktop {...w} />}
      driverScreen={(p) => <DriverView {...p} />}
      loginScreen={(p) => <WebLogin {...p} />}
      screens={{
        requirements: (ctx) => <DemandScreen ctx={ctx} />,
        shipments: (ctx) => <ShipmentsScreen ctx={ctx} />,
        inventory: (ctx) => <InventoryScreen ctx={ctx} />,
        plans: (ctx) => <RecoveryScreen ctx={ctx} />,
        alerts: (ctx) => <AlertsScreen ctx={ctx} />,
        simulation: (ctx) => <DemoScreen ctx={ctx} />,
      }}
      apiBase={props.apiBase}
    />,
  );
}

export function unmount(): void {
  root?.unmount();
  root = undefined;
}
