import crypto from 'node:crypto';

export const COOKIE_NAME = 'aurora_gate_session';
export const DEFAULT_REMEMBER_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const DEFAULT_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours token lifetime (session cookie)
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const MAX_PIN_LENGTH = 128;
export const MAX_RATE_LIMIT_ENTRIES = 10_000;

interface RateLimitEntry {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();

export function resetRateLimiterForTests(): void {
  rateLimitStore.clear();
}

export function getConfiguredPin(env: NodeJS.ProcessEnv = process.env): string {
  return (env.AURORA_PIN || env.APP_PIN || '').trim();
}

export function getSessionSecret(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = (env.AURORA_SESSION_SECRET || '').trim();
  if (explicit) return explicit;
  const pin = getConfiguredPin(env);
  return crypto.createHash('sha256').update(`${pin}:aurora-v2-session-secret`).digest('hex');
}

export function getServerKeyFlags(env: NodeJS.ProcessEnv = process.env): {
  gemini: boolean;
  tavily: boolean;
} {
  return {
    gemini: Boolean((env.GEMINI_API_KEY || '').trim()),
    tavily: Boolean((env.TAVILY_API_KEY || '').trim()),
  };
}

export function verifyPinConstantTime(submitted: string, expected: string): boolean {
  if (!expected || typeof submitted !== 'string') return false;
  const a = crypto.createHash('sha256').update(submitted).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface SessionPayload {
  v: number;
  iat: number;
  exp: number;
}

export function createSessionToken(
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now()
): { token: string; expiresAt: number } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ttlSeconds;
  const payload: SessionPayload = { v: 1, iat, exp };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return {
    token: `${encodedPayload}.${sig}`,
    expiresAt: exp * 1000,
  };
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  nowMs: number = Date.now()
): { valid: boolean; expiresAt?: number } {
  if (!token || !secret) return { valid: false };
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return { valid: false };

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return { valid: false };
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (
      payload.v !== 1 ||
      typeof payload.exp !== 'number' ||
      payload.exp * 1000 <= nowMs
    ) {
      return { valid: false };
    }
    return { valid: true, expiresAt: payload.exp * 1000 };
  } catch {
    return { valid: false };
  }
}

export function parseCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return undefined;
}

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return request.url.startsWith('https://');
}

export function buildSessionCookie(
  token: string,
  opts: { maxAgeSeconds?: number; secure: boolean }
): string {
  const segments = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (typeof opts.maxAgeSeconds === 'number') {
    segments.push(`Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`);
  }
  if (opts.secure) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

export function buildClearCookie(secure: boolean): string {
  const segments = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) {
    segments.push('Secure');
  }
  return segments.join('; ');
}

export function getClientIp(request: Request): string {
  const vercelXff = request.headers.get('x-vercel-forwarded-for');
  if (vercelXff) {
    const first = vercelXff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const xff = request.headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

function pruneRateLimitStore(nowMs: number): void {
  if (rateLimitStore.size < MAX_RATE_LIMIT_ENTRIES) return;
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.lockedUntil <= nowMs && nowMs - entry.firstFailureAt > LOCKOUT_WINDOW_MS) {
      rateLimitStore.delete(key);
    }
  }
  while (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (oldestKey === undefined) break;
    rateLimitStore.delete(oldestKey);
  }
}

export function isAllowedOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const origin = request.headers.get('origin')?.trim();
  if (!origin) {
    return true;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const headerHost = request.headers.get('host')?.trim();
  let expectedHost = forwardedHost || headerHost;
  if (!expectedHost) {
    try {
      expectedHost = new URL(request.url).host;
    } catch {
      return false;
    }
  }

  return originUrl.host.toLowerCase() === expectedHost.toLowerCase();
}

export function checkRateLimit(
  ip: string,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  const entry = rateLimitStore.get(ip);
  if (!entry) {
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }

  if (entry.lockedUntil > nowMs) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.lockedUntil - nowMs) / 1000)),
      remainingAttempts: 0,
    };
  }

  if (nowMs - entry.firstFailureAt > LOCKOUT_WINDOW_MS) {
    rateLimitStore.delete(ip);
    return { allowed: true, retryAfterSeconds: 0, remainingAttempts: MAX_FAILED_ATTEMPTS };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - entry.failures),
  };
}

export function recordFailure(
  ip: string,
  nowMs: number = Date.now()
): { locked: boolean; retryAfterSeconds: number; remainingAttempts: number } {
  const current = rateLimitStore.get(ip);
  if (!current || nowMs - current.firstFailureAt > LOCKOUT_WINDOW_MS) {
    pruneRateLimitStore(nowMs);
    rateLimitStore.set(ip, {
      failures: 1,
      firstFailureAt: nowMs,
      lockedUntil: 0,
    });
    return {
      locked: false,
      retryAfterSeconds: 0,
      remainingAttempts: MAX_FAILED_ATTEMPTS - 1,
    };
  }

  const nextFailures = current.failures + 1;
  const lockedUntil = nextFailures >= MAX_FAILED_ATTEMPTS ? nowMs + LOCKOUT_WINDOW_MS : 0;
  rateLimitStore.set(ip, {
    failures: nextFailures,
    firstFailureAt: current.firstFailureAt,
    lockedUntil,
  });

  if (lockedUntil > 0) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil(LOCKOUT_WINDOW_MS / 1000),
      remainingAttempts: 0,
    };
  }

  return {
    locked: false,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_FAILED_ATTEMPTS - nextFailures),
  };
}

export function clearFailures(ip: string): void {
  rateLimitStore.delete(ip);
}

export function isRequestAuthenticated(
  request: Request,
  env: NodeJS.ProcessEnv = process.env
): { configured: boolean; authenticated: boolean; expiresAt?: number } {
  const pin = getConfiguredPin(env);
  if (!pin) {
    return { configured: false, authenticated: false };
  }
  const secret = getSessionSecret(env);
  const token = parseCookie(request.headers.get('cookie'), COOKIE_NAME);
  const verified = verifySessionToken(token, secret);
  return {
    configured: true,
    authenticated: verified.valid,
    expiresAt: verified.expiresAt,
  };
}

export function jsonResponse(
  body: Record<string, unknown>,
  status: number = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}
