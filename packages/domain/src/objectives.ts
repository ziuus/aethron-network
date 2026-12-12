import type { ObjectiveTuple } from '@sc/contracts';
import { OBJECTIVE_ORDER } from '@sc/contracts';

export const ZERO_OBJECTIVE: ObjectiveTuple = {
  imminentSevereHarm: 0,
  prospectiveCritical: 0,
  protectedBreach: 0,
  unmetDemand: 0,
  otifMiss: 0,
  exposure: 0,
  cost: 0,
  churn: 0,
};

function cmp(a: number, b: number): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/** Lexicographic comparison. Negative means a is strictly better (smaller). */
export function compareObjectives(a: ObjectiveTuple, b: ObjectiveTuple): number {
  for (const key of OBJECTIVE_ORDER) {
    const c = cmp(a[key], b[key]);
    if (c !== 0) return c;
  }
  return 0;
}

/** Componentwise maximum — the risk-averse worst case across bounded scenarios. */
export function worstObjective(tuples: ObjectiveTuple[]): ObjectiveTuple {
  if (tuples.length === 0) return { ...ZERO_OBJECTIVE };
  const out = { ...tuples[0] };
  for (const tuple of tuples.slice(1)) {
    for (const key of OBJECTIVE_ORDER) out[key] = Math.max(out[key], tuple[key]);
  }
  return out;
}

export function sumsObjective(tuples: ObjectiveTuple[]): ObjectiveTuple {
  const out = { ...ZERO_OBJECTIVE };
  for (const tuple of tuples) {
    for (const key of OBJECTIVE_ORDER) out[key] += tuple[key];
  }
  return out;
}

export function dominates(a: ObjectiveTuple, b: ObjectiveTuple): boolean {
  let strictlyBetter = false;
  for (const key of OBJECTIVE_ORDER) {
    if (a[key] > b[key]) return false;
    if (a[key] < b[key]) strictlyBetter = true;
  }
  return strictlyBetter;
}

export function objectiveEquals(a: ObjectiveTuple, b: ObjectiveTuple): boolean {
  return OBJECTIVE_ORDER.every((key) => a[key] === b[key]);
}

export function formatObjective(tuple: ObjectiveTuple): string {
  return OBJECTIVE_ORDER.map((k) => `${k}=${Math.round(tuple[k])}`).join(' ');
}
