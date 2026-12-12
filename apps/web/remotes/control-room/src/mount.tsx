import { lazy, Suspense } from 'react';
const Studio = lazy(() => import('./Studio'));
import { Desktop } from './Desktop';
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
      apiBase={props.apiBase}
    />,
  );
}

export function unmount(): void {
  root?.unmount();
  root = undefined;
}
