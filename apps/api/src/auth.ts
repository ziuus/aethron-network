import type { Permission, Role } from '@sc/contracts';
import { ROLE_PERMISSIONS } from '@sc/contracts';

export { ROLE_PERMISSIONS as PERMISSIONS };

const ROLES = new Set<Role>([
  'driver',
  'operator',
  'dispatcher',
  'supervisor',
  'buyer',
  'quality',
  'demand_owner',
  'admin',
]);

export interface Actor {
  id: string;
  role: Role;
  permissions: Permission[];
  scope?: string[];
}

export interface AuthRequest {
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

const header = (req: AuthRequest, name: string): string | undefined => {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

export function actorFrom(request: AuthRequest): Actor {
  const role = header(request, 'x-actor-role') as Role | undefined;
  const id = header(request, 'x-actor-id');
  if (!role || !ROLES.has(role)) throw Object.assign(new Error('missing or invalid x-actor-role'), { statusCode: 401 });
  if (!id) throw Object.assign(new Error('missing x-actor-id'), { statusCode: 401 });
  const scope = header(request, 'x-actor-scope');
  return { id, role, permissions: ROLE_PERMISSIONS[role], scope: scope ? scope.split(',') : undefined };
}

export function hasPermission(actor: Actor, permission: Permission): boolean {
  return actor.permissions.includes(permission) || actor.permissions.includes('admin');
}
