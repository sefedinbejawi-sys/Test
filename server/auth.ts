import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_SESSION_SECRET;
}

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  role: 'admin' | 'waiter';
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

interface TokenPayload {
  uid: number;
  username: string;
  displayName: string;
  role: 'admin' | 'waiter';
  exp: number;
}

export function signStaffToken(user: AuthUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 16, // 16 hours shift
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyStaffToken(token: string | undefined | null): AuthUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  if (!timingSafeStringEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;

    // Special env-override admin (uid = 0)
    if (parsed.uid === 0 && parsed.role === 'admin') {
      const envAdminUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
      const envPass = process.env.ADMIN_PASSCODE?.trim();
      if (envPass && parsed.username === envAdminUser) {
        return {
          id: 0,
          username: envAdminUser,
          display_name: 'المدير / Admin',
          role: 'admin',
        };
      }
      return null;
    }

    const row = db
      .prepare('SELECT id, username, display_name, role, is_active FROM users WHERE id = ?')
      .get(parsed.uid) as
      | { id: number; username: string; display_name: string; role: 'admin' | 'waiter'; is_active: number }
      | undefined;

    if (!row || row.is_active !== 1) return null;
    return {
      id: row.id,
      username: row.username,
      display_name: row.display_name,
      role: row.role,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim();
}

export function requireAuth(roles?: ('admin' | 'waiter')[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const user = verifyStaffToken(token);
    if (!user) {
      res.status(401).json({ error: 'غير مصرح. يرجى تسجيل الدخول / Non autorisé.' });
      return;
    }
    if (roles && !roles.includes(user.role)) {
      res.status(403).json({ error: 'صلاحيات غير كافية / Accès refusé.' });
      return;
    }
    req.user = user;
    next();
  };
}
