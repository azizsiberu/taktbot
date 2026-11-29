import crypto from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { ServerConfig } from '../config.js';

const COOKIE_NAME = 'takt_session';

function signSession(secret: string): string {
  return crypto.createHmac('sha256', secret).update('takt-authenticated-v1').digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAuthEnabled(config: ServerConfig): boolean {
  return Boolean(config.authPassword.trim() || config.authToken.trim());
}

export function isRequestAuthenticated(c: Context, config: ServerConfig): boolean {
  if (!isAuthEnabled(config)) return true;

  const authHeader = c.req.header('authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (config.internalToken && safeEqual(token, config.internalToken)) {
      return true;
    }
    if (config.authToken && safeEqual(token, config.authToken)) {
      return true;
    }
    if (config.authPassword && safeEqual(token, config.authPassword)) {
      return true;
    }
  }

  const cookieVal = getCookie(c, COOKIE_NAME);
  if (cookieVal && safeEqual(cookieVal, signSession(config.sessionSecret))) {
    return true;
  }

  return false;
}

export function createAuthMiddleware(config: ServerConfig): MiddlewareHandler {
  return async (c, next) => {
    const pathname = new URL(c.req.url).pathname;
    if (
      pathname === '/api/health' ||
      pathname === '/api/auth/status' ||
      pathname === '/api/auth/login' ||
      pathname === '/api/auth/logout'
    ) {
      return next();
    }

    if (!isRequestAuthenticated(c, config)) {
      return c.json({ error: 'Authentication required' }, 401);
    }

    return next();
  };
}

export function verifyCredentials(secretInput: string, config: ServerConfig): boolean {
  if (!isAuthEnabled(config)) return true;
  if (config.authPassword && safeEqual(secretInput, config.authPassword)) return true;
  if (config.authToken && safeEqual(secretInput, config.authToken)) return true;
  return false;
}

export function setAuthCookie(c: Context, config: ServerConfig): void {
  setCookie(c, COOKIE_NAME, signSession(config.sessionSecret), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: config.nodeEnv === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

export function clearAuthCookie(c: Context): void {
  deleteCookie(c, COOKIE_NAME, { path: '/' });
}
