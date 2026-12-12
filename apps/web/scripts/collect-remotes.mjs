import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const webDist = path.join(root, 'dist');
const remotes = [
  { id: 'control-room', from: path.join(root, 'remotes/control-room/dist') },
  { id: 'assurance', from: path.join(root, 'remotes/assurance/dist') },
];

for (const remote of remotes) {
  const target = path.join(webDist, 'remotes', remote.id);
  if (!fs.existsSync(remote.from)) {
    console.warn(`[web] remote ${remote.id} has no dist; run its build first`);
    continue;
  }
  fs.mkdirSync(target, { recursive: true });
  fs.cpSync(remote.from, target, { recursive: true });
  console.log(`[web] bundled remote ${remote.id} -> ${path.relative(root, target)}`);
}

const manifest = remotes.map((remote) => ({
  id: remote.id,
  entry: `./remotes/${remote.id}/remote.js`,
  title: remote.id === 'control-room' ? 'Control room' : 'Decision assurance',
}));
fs.writeFileSync(path.join(webDist, 'remotes.json'), JSON.stringify({ remotes: manifest }, null, 2));

// MapLibre resolves its module worker and shared runtime relative to the renderer chunk.
for (const file of ['maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']) {
  fs.copyFileSync(
    new URL(import.meta.resolve('maplibre-gl/dist/' + file)),
    path.join(webDist, 'remotes/control-room', file),
  );
}
