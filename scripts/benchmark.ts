import { cpus, totalmem } from 'node:os';
import { demoSnapshot, runCycle, stableHash } from '@sc/domain';

const network = demoSnapshot();
for (let i = 0; i < 10; i++) runCycle(network);
const durations: number[] = [];
const signatures = new Set<string>();
for (let i = 0; i < 100; i++) {
  const start = performance.now();
  const result = runCycle(network);
  durations.push(performance.now() - start);
  signatures.add(stableHash(result.selected));
}
durations.sort((a, b) => a - b);
console.log(
  JSON.stringify(
    {
      node: process.version,
      cpu: cpus()[0].model,
      memoryBytes: totalmem(),
      requirements: network.requirements.length,
      warmups: 10,
      samples: durations.length,
      medianMs: durations[49],
      p95Ms: durations[94],
      maxMs: durations[99],
      signatures: [...signatures],
    },
    null,
    2,
  ),
);
if (signatures.size !== 1) process.exitCode = 1;
