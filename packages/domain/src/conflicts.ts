import type { RecoveryPlan } from '@sc/contracts';
import { parseISO } from './time.js';

// A coordinated split belongs in one plan. Separate plans must not promise
// the same demand, stock lot, shipment or overlapping equipment window.
export function competes(a: RecoveryPlan, b: RecoveryPlan): boolean {
  if (
    a.expectedService.some(
      (x) => x.qty > 0 && b.expectedService.some((y) => y.qty > 0 && y.requirementId === x.requirementId),
    )
  )
    return true;
  return a.actions.some((x) =>
    b.actions.some((y) => {
      if ('shipmentId' in x && 'shipmentId' in y && x.shipmentId === y.shipmentId) return true;
      if (
        x.kind === 'reallocate' &&
        y.kind === 'reallocate' &&
        x.batchId === y.batchId &&
        x.fromLocationId === y.fromLocationId
      )
        return true;
      return x.resourceClaims.some((l) =>
        y.resourceClaims.some(
          (r) =>
            l.resourceId === r.resourceId && parseISO(l.start) < parseISO(r.end) && parseISO(r.start) < parseISO(l.end),
        ),
      );
    }),
  );
}
