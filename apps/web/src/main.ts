import '@fontsource-variable/manrope/index.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'reactflow/dist/style.css';
if(location.hash==='#enter'){
 localStorage.removeItem('sentinel.session');sessionStorage.removeItem('sentinel.session');
 history.replaceState(null,'',location.pathname);
}
document.documentElement.dataset.mode = localStorage.getItem('sentinel.mode') ?? 'light';
interface RemoteProps {
  apiBase: string;
  mode: 'shell';
}

interface RemoteModule {
  mount(container: HTMLElement, props: RemoteProps): void | Promise<void>;
  unmount?(): void;
}

interface RemoteDefinition {
  id: string;
  title: string;
  dev: string;
  prod: string;
}

const remotes: RemoteDefinition[] = [
  {
    id: 'control-room',
    title: 'Control room',
    dev: 'http://localhost:5174/src/mount.tsx',
    prod: './remotes/control-room/remote.js',
  },
  {
    id: 'assurance',
    title: 'Assurance',
    dev: 'http://localhost:5175/src/mount.tsx',
    prod: './remotes/assurance/remote.js',
  },
];

const root = document.getElementById('root') as HTMLElement;

const status = document.getElementById('shell-status') as HTMLElement;
const statusDetail = document.getElementById('shell-status-detail') as HTMLElement;
const retry = document.getElementById('shell-retry') as HTMLButtonElement;

const config = (window as unknown as { __SC_CONFIG__?: { apiBase?: string } }).__SC_CONFIG__;
const apiBase = config?.apiBase ?? window.location.origin;
const params = new URLSearchParams(window.location.search);
const requested = params.get('remote');
const initial = remotes.some((remote) => remote.id === requested) ? (requested as string) : remotes[0].id;
const active = initial;
let mounted: RemoteModule | undefined;

async function activate(id: string): Promise<void> {
  const remote = remotes.find((entry) => entry.id === id);
  if (!remote) return;

  status.hidden = true;
  try {
    mounted?.unmount?.();
  } catch {
    /* a remote may not implement unmount */
  }
  root.replaceChildren();
  const entry = import.meta.env.DEV ? remote.dev : new URL(remote.prod, window.location.href).href;
  try {
    const module = (await import(/* @vite-ignore */ `${entry}?v=${Date.now()}`)) as RemoteModule;
    mounted = module;
    await module.mount(root, { apiBase, mode: 'shell' });
  } catch (error) {
    root.replaceChildren();
    status.hidden = false;
    statusDetail.textContent = `${remote.title}: ${error instanceof Error ? error.message : String(error)}. Start the remote dev server or rebuild the shell bundle.`;
  }
}

retry.addEventListener('click', () => void activate(active));

if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      /* service worker is progressive enhancement */
    });
  });
}

void activate(active);
