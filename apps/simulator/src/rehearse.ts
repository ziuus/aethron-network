import { compound } from './compound.js';
for (const stage of ['initial', 'backup', 'short'] as const) console.log(JSON.stringify(await compound(stage)));
