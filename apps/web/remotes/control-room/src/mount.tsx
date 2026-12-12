import {Tools} from "./Tools";
import { createRoot, type Root } from 'react-dom/client';
import { AppShell } from '@sc/ui';

export interface RemoteProps {
  apiBase: string;
  mode?: 'shell' | 'standalone';
}

let root: Root | undefined;

export function mount(container: HTMLElement, props: RemoteProps): void {
  root = createRoot(container);
  root.render(<AppShell tools={tabs=><Tools tabs={tabs}/>} apiBase={props.apiBase} />);
}

export function unmount(): void {
  root?.unmount();
  root = undefined;
}
