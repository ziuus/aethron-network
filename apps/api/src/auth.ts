import type { FastifyRequest } from 'fastify';
import type { Permission, Role } from '@sc/contracts';
import type { Actor } from './store.js';

const ALL: Permission[] = ['read', 'alert:ack', 'plan:authorize', 'plan:execute', 'plan:replan', 'draft:commit', 'simulator:run', 'admin'];

export const PERMISSIONS: Record<Role, Permission[]> = {
  operator: ['read', 'alert:ack', 'plan:replan'],
  dispatcher: ['read', 'alert:ack', 'plan:authorize', 'plan:execute', 'plan:replan'],
  supervisor: ALL,
  buyer: ['read', 'alert:ack', 'plan:authorize', 'draft:commit', 'plan:replan'],
  quality: ['read', 'alert:ack', 'plan:authorize', 'plan:replan'],
  demand_owner: ['read', 'alert:ack', 'plan:authorize'],
  admin: ALL,
};

const ROLES = new Set<Role>(['operator', 'dispatcher', 'supervisor', 'buyer', 'quality', 'demand_owner', 'admin']);

/**
 * The API sits behind the BFF, which verifies the JWT. These headers are a
 * development/test boundary; production sets them only from the verified token.
 * Authorization is re-checked here against the authoritative plan.
 */
export function actorFrom(request: FastifyRequest): Actor {
  const id = String(request.headers['x-actor-id'] ?? 'anonymous');
  const rawRole = String(request.headers['x-actor-role'] ?? 'operator');
  const role: Role = ROLES.has(rawRole as Role) ? (rawRole as Role) : 'operator';
  const rawScope = request.headers['x-actor-scope'];
  const scope = typeof rawScope === 'string' ? rawScope.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  return { id, role, permissions: PERMISSIONS[role], scope };
}

export function hasPermission(actor: Actor, permission: Permission): boolean {
  return actor.permissions.includes(permission);
}
