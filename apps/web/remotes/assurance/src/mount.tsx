import { createRoot, type Root } from 'react-dom/client';
import { AssuranceApp } from './AssuranceApp';

export interface RemoteProps {
  apiBase: string;
  mode?: 'shell' | 'standalone';
}

let root: Root | undefined;

export function mount(container: HTMLElement, props: RemoteProps): void {
  root = createRoot(container);
  root.render(<AssuranceApp apiBase={props.apiBase} />);
}

export function unmount(): void {
  root?.unmount();
  root = undefined;
}
