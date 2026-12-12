import { Search, Sun, Moon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
export function Tools({ tabs }: { tabs: { label: string; open: () => void }[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [q, query] = useState('');
  const [dark, set] = useState(document.documentElement.dataset.mode === 'dark');
  function show() {
    query('');
    ref.current?.showModal();
    ref.current?.querySelector('input')?.focus();
  }
  useEffect(() => {
    function press(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  const matches = tabs.filter((t) => t.label.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 18);
  return (
    <div className="controls">
      <button onClick={show} title="Go to workspace (Ctrl / ⌘ K)">
        <Search size={17} />
        <span>Search Sentinel</span>
        <kbd>⌘ K</kbd>
      </button>
      <button
        aria-label="Toggle theme"
        onClick={() => {
          const mode = dark ? 'light' : 'dark';
          document.documentElement.dataset.mode = mode;
          localStorage.setItem('sentinel.mode', mode);
          set(!dark);
        }}
      >
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </button>
      <dialog className="palette" ref={ref} aria-label="Go to workspace">
        <input
          placeholder="Go to…"
          value={q}
          onChange={(e) => query(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches.length) {
              ref.current?.close();
              matches[0].open();
            }
          }}
        />
        {matches.map((t) => (
          <button
            key={t.label}
            onClick={() => {
              ref.current?.close();
              t.open();
            }}
          >
            {t.label}
          </button>
        ))}
        {!matches.length && 'No matches'}
        <button onClick={() => ref.current?.close()}>Close</button>
      </dialog>
    </div>
  );
}
