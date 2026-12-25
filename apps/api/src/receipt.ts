import type { Requirement } from '@sc/contracts';
import { applyService } from '@sc/domain';

/**
 * Allocate only verified, usable receipt units against matching destination
 * requirements at the receiving/inspection time. Anything not actually
 * credited remains physical stock for the caller to persist.
 */
export function allocateVerifiedReceipt(requirements: Requirement[], qty: number, verifiedAt: string) {
  const targets = [...requirements].sort(
    (a, b) => Date.parse(a.latestAt) - Date.parse(b.latestAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  let remaining = qty;
  const updated: Requirement[] = [];
  for (const req of targets) {
    if (remaining <= 0) break;
    if (req.status === 'fulfilled' || req.status === 'cancelled') continue;
    const { onTime, late } = applyService(req, remaining, verifiedAt);
    const credited = onTime + late;
    if (credited <= 0) continue;
    remaining -= credited;
    updated.push(req);
  }
  return { remaining, updated };
}
