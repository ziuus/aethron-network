import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type pg from 'pg';
import { ROLE_PERMISSIONS, type User } from '@sc/contracts';
import { z } from 'zod';

const derive = promisify(scrypt);
const account = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: z.string().email().max(160).toLowerCase(),
    role: z.enum(['supervisor', 'dispatcher', 'buyer', 'driver']),
    location: z.string().max(96).optional(),
  })
  .strict();
export class Team {
  constructor(private pool: pg.Pool) {}
  async list(driversOnly: boolean) {
    const rows = await this.pool.query(
      'SELECT id,name,role,scopes FROM users WHERE NOT $1::boolean OR role=$2 ORDER BY name',
      [driversOnly, 'driver'],
    );
    return rows.rows;
  }
  async create(input: unknown, actor: string) {
    const result = account.safeParse(input);
    if (!result.success) throw Object.assign(new Error('Check name, email and role'), { statusCode: 400 });
    const { name, email, role, location } = result.data;
    const id = 'op-' + randomBytes(10).toString('hex');
    const password = randomBytes(18).toString('base64url');
    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(password, salt, 64)) as Buffer;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      if (
        role === 'buyer' &&
        (!location || !(await client.query('SELECT id FROM locations WHERE id=$1', [location])).rowCount)
      )
        throw Object.assign(new Error('Choose a warehouse location'), { statusCode: 400 });
      await client.query('INSERT INTO users(id,name,email,role,password_hash,scopes) VALUES ($1,$2,$3,$4,$5,$6)', [
        id,
        name,
        email,
        role,
        salt + ':' + hash.toString('hex'),
        JSON.stringify(role === 'buyer' ? [location] : []),
      ]);
      await client.query('COMMIT');
      return { id, name, role, email, password, createdBy: actor };
    } catch (e) {
      await client.query('ROLLBACK');
      if ((e as { code?: string }).code === '23505')
        throw Object.assign(new Error('Account already exists'), { statusCode: 409 });
      throw e;
    } finally {
      client.release();
    }
  }
  async verify(input: unknown): Promise<User | null> {
    const parsed = z
      .object({ email: z.string().trim().max(160).toLowerCase(), password: z.string().max(256) })
      .safeParse(input);
    if (!parsed.success) return null;
    const { email, password } = parsed.data;
    const {
      rows: [row],
    } = await this.pool.query('SELECT * FROM users WHERE email=$1', [email]);
    const [salt, expected] = (row?.password_hash ?? 'missing:').split(':');
    const hash = (await derive(password, salt, 64)) as Buffer;
    if (!row || expected?.length !== 128 || !timingSafeEqual(hash, Buffer.from(expected, 'hex'))) return null;
    const role: User['role'] = row.role;
    if (!['supervisor', 'buyer', 'dispatcher', 'driver'].includes(role)) return null;
    return { id: row.id, email, name: row.name, role, permissions: ROLE_PERMISSIONS[role] };
  }
}
