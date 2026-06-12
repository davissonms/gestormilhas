/**
 * JWT helpers (D-08).
 *
 * Access tokens: HS256, 15min TTL, payload = { user_id, tenant_id, role }.
 * Refresh tokens: opaque random string; HMAC-SHA256 hash stored in DB. Rotation
 * on every use (D-17). Verification checks hash match + not revoked + not expired.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { JwtPayload } from '@gestormilhas/shared';
import { prismaBase } from './prisma.js';

export interface AccessPayload {
  user_id: string;
  tenant_id: string;
  role: 'admin' | 'operador';
}

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  if (typeof decoded === 'string') throw new Error('Invalid token shape');
  return decoded as unknown as JwtPayload;
}

function refreshTtlMs(): number {
  // Minimal duration parser — matches our `7d`, `15m`, etc. conventions.
  const spec = env.JWT_REFRESH_TTL;
  const m = spec.match(/^(\d+)([smhd])$/);
  if (!m) throw new Error(`Invalid JWT_REFRESH_TTL: ${spec}`);
  const n = Number(m[1]);
  switch (m[2]) {
    case 's':
      return n * 1000;
    case 'm':
      return n * 60 * 1000;
    case 'h':
      return n * 60 * 60 * 1000;
    case 'd':
      return n * 24 * 60 * 60 * 1000;
    default:
      throw new Error(`Invalid JWT_REFRESH_TTL unit: ${spec}`);
  }
}

export function hashRefreshToken(token: string): string {
  return crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(token).digest('hex');
}

export interface IssuedRefresh {
  token: string; // opaque, sent to client in httpOnly cookie
  tokenHash: string; // stored in DB
  expiresAt: Date;
}

export function issueRefreshToken(): IssuedRefresh {
  const token = crypto.randomBytes(48).toString('base64url');
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(Date.now() + refreshTtlMs());
  return { token, tokenHash, expiresAt };
}

export interface VerifiedRefresh {
  rowId: string;
  user_id: string;
  tenant_id: string;
}

/**
 * Verify a refresh token presented by the client.
 * Throws if hash mismatches, row revoked, or row expired.
 */
export async function verifyRefreshToken(token: string): Promise<VerifiedRefresh> {
  const tokenHash = hashRefreshToken(token);
  const row = await prismaBase.refreshToken.findUnique({ where: { token_hash: tokenHash } });
  if (!row) throw new Error('refresh_token_not_found');
  if (row.revoked_at) throw new Error('refresh_token_revoked');
  if (row.expires_at.getTime() <= Date.now()) throw new Error('refresh_token_expired');
  return { rowId: row.id, user_id: row.user_id, tenant_id: row.tenant_id };
}
