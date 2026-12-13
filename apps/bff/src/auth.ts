import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { LoginRequest, LoginResponse, Role, TokenPayload, User } from '@sc/contracts';
import { ROLE_PERMISSIONS } from '@sc/contracts';

export interface UserRecord extends User {
  password: string;
}

const DEMO_USERS: UserRecord[] = [
  {
    id: 'Asha',
    name: 'Asha',
    role: 'driver',
    email: 'driver@sc.local',
    password: 'driver',
    permissions: ROLE_PERMISSIONS.driver,
  },
  {
    id: 'u-admin',
    name: 'Ada Admin',
    email: 'admin@sc.local',
    role: 'admin',
    permissions: ROLE_PERMISSIONS.admin,
    password: 'admin',
  },
  {
    id: 'u-dispatcher',
    name: 'Dana Dispatcher',
    email: 'dispatch@sc.local',
    role: 'dispatcher',
    permissions: ROLE_PERMISSIONS.dispatcher,
    password: 'dispatch',
  },
  {
    id: 'u-supervisor',
    name: 'Sam Supervisor',
    email: 'super@sc.local',
    role: 'supervisor',
    permissions: ROLE_PERMISSIONS.supervisor,
    password: 'super',
  },
  {
    id: 'u-quality',
    name: 'Quinn Quality',
    email: 'quality@sc.local',
    role: 'quality',
    permissions: ROLE_PERMISSIONS.quality,
    password: 'quality',
  },
  {
    id: 'u-buyer',
    name: 'Bea Buyer',
    email: 'buyer@sc.local',
    role: 'buyer',
    permissions: ROLE_PERMISSIONS.buyer,
    password: 'buyer',
  },
  {
    id: 'u-operator',
    name: 'Omar Operator',
    email: 'operator@sc.local',
    role: 'operator',
    permissions: ROLE_PERMISSIONS.operator,
    password: 'operator',
  },
  {
    id: 'u-demand',
    name: 'Nia Demand',
    email: 'demand@sc.local',
    role: 'demand_owner',
    permissions: ROLE_PERMISSIONS.demand_owner,
    password: 'demand',
  },
];

export function demoAccountForRole(role: string): UserRecord | undefined {
  return DEMO_USERS.find((u) => u.role === role);
}

/** Demo identities are an explicit simulation boundary; set BFF_USERS to replace them. */
export function userStore(env: NodeJS.ProcessEnv = process.env): UserRecord[] {
  if (!env.BFF_USERS) return env.NODE_ENV === 'production'||env.OPERATING_MODE==='live' ? [] : DEMO_USERS;
  const parsed = JSON.parse(env.BFF_USERS) as UserRecord[];
  if(!Array.isArray(parsed)||parsed.some(u=>!u?.id||!Object.hasOwn(ROLE_PERMISSIONS,u.role))||new Set(parsed.map(u=>u.id)).size!==parsed.length)throw new Error('Invalid configured account');
  if((env.NODE_ENV==='production'||env.OPERATING_MODE==='live')&&(!parsed.length||parsed.some(u=>typeof u.password!=='string'||u.password.length<16||!u.email||!u.name)))throw new Error('Missing account details or weak credential');
  return parsed.map((user) => ({ ...user, permissions: ROLE_PERMISSIONS[user.role as Role] ?? [] }));
}

const b64 = (value: string | Buffer): string => Buffer.from(value).toString('base64url');

export function signToken(
  user: User,
  secret: string,
  ttlSeconds = 8 * 3600,
  now = Math.floor(Date.now() / 1000),
): string {
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: TokenPayload = {
    sub: user.id,
    name: user.name,
    role: user.role,
    permissions: user.permissions,
    iat: now,
    exp: now + ttlSeconds,
  };
  const body = `${header}.${b64(JSON.stringify(payload))}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyToken(token: string, secret: string): TokenPayload | undefined {
  const parts = token.split('.');
  if (parts.length !== 3) return undefined;
  const [header, body, signature] = parts;
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
  } catch {
    return undefined;
  }
  if (!payload.exp || payload.exp * 1000 <= Date.now()) return undefined;
  if (!ROLE_PERMISSIONS[payload.role]) return undefined;
  return { ...payload, permissions: ROLE_PERMISSIONS[payload.role] };
}

const digest = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

export function login(users: UserRecord[], request: LoginRequest, secret: string): LoginResponse | undefined {
  if (typeof request?.email !== 'string' || typeof request.password !== 'string') return undefined;
  const email = request.email.trim().toLowerCase();
  const user = users.find((candidate) => candidate.email.toLowerCase() === email || candidate.id === request.email);
  if (!user || !timingSafeEqual(digest(user.password), digest(request.password))) return undefined;
  const { password: _password, ...publicUser } = user;
  return { token: signToken(publicUser, secret), user: publicUser };
}
