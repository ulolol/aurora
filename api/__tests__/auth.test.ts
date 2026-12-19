import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DELETE, GET, POST } from '../auth.js';
import { POST as PROXY_POST } from '../proxy.js';
import { getClientIp, resetRateLimiterForTests } from '../_lib/auth.js';

function extractCookieValue(setCookieHeader: string | null): string {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0] || '';
}

describe('Aurora Vercel PIN Gate & Proxy API', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetRateLimiterForTests();
    process.env = { ...originalEnv };
    delete process.env.AURORA_PIN;
    delete process.env.APP_PIN;
    delete process.env.AURORA_SESSION_SECRET;
    delete process.env.GEMINI_API_KEY;
    delete process.env.TAVILY_API_KEY;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetRateLimiterForTests();
  });

  it('fails closed when AURORA_PIN is not configured', async () => {
    const getRes = await GET(new Request('https://aurora.vercel.app/api/auth'));
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { configured: boolean; authenticated: boolean };
    expect(getJson.configured).toBe(false);
    expect(getJson.authenticated).toBe(false);

    const postRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '1234' }),
      })
    );
    expect(postRes.status).toBe(503);
  });

  it('authenticates with valid PIN, issues HttpOnly cookie, and validates subsequent requests', async () => {
    process.env.AURORA_PIN = '246810';
    process.env.GEMINI_API_KEY = 'server-gem-key';

    const unlockRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.10',
        },
        body: JSON.stringify({ pin: '246810', remember: true }),
      })
    );

    expect(unlockRes.status).toBe(200);
    const setCookie = unlockRes.headers.get('set-cookie');
    expect(setCookie).toContain('aurora_gate_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Secure');

    const unlockJson = (await unlockRes.json()) as {
      authenticated: boolean;
      serverKeys: { gemini: boolean; tavily: boolean };
    };
    expect(unlockJson.authenticated).toBe(true);
    expect(unlockJson.serverKeys).toEqual({ gemini: true, tavily: false });

    const cookieHeader = extractCookieValue(setCookie);
    const checkRes = await GET(
      new Request('https://aurora.vercel.app/api/auth', {
        headers: { cookie: cookieHeader },
      })
    );
    const checkJson = (await checkRes.json()) as { authenticated: boolean };
    expect(checkJson.authenticated).toBe(true);

    // Tampered cookie must be rejected
    const tamperedRes = await GET(
      new Request('https://aurora.vercel.app/api/auth', {
        headers: { cookie: `${cookieHeader}tampered` },
      })
    );
    const tamperedJson = (await tamperedRes.json()) as { authenticated: boolean };
    expect(tamperedJson.authenticated).toBe(false);

    // DELETE clears the cookie
    const lockRes = await DELETE(
      new Request('https://aurora.vercel.app/api/auth', { method: 'DELETE' })
    );
    expect(lockRes.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('rate limits after 5 wrong PIN attempts per IP', async () => {
    process.env.AURORA_PIN = '998877';

    for (let i = 0; i < 4; i++) {
      const res = await POST(
        new Request('https://aurora.vercel.app/api/auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.55',
          },
          body: JSON.stringify({ pin: '000000' }),
        })
      );
      expect(res.status).toBe(401);
    }

    const fifthRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.55',
        },
        body: JSON.stringify({ pin: '000000' }),
      })
    );
    expect(fifthRes.status).toBe(429);
    expect(fifthRes.headers.get('retry-after')).toBeTruthy();
  });

  it('blocks unauthenticated proxy requests and rejects unsafe model IDs', async () => {
    process.env.AURORA_PIN = '1357';
    process.env.GEMINI_API_KEY = 'server-gem-key';

    const unauthRes = await PROXY_POST(
      new Request('https://aurora.vercel.app/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'gemini-generate', model: 'gemini-4-hydrogen' }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const loginRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '1357' }),
      })
    );
    const cookieHeader = extractCookieValue(loginRes.headers.get('set-cookie'));

    const ssrfRes = await PROXY_POST(
      new Request('https://aurora.vercel.app/api/proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          action: 'gemini-generate',
          model: '../evil',
          payload: {},
        }),
      })
    );
    expect(ssrfRes.status).toBe(400);
  });

  it('rejects cross-origin and cross-site state-changing requests while allowing same-origin', async () => {
    process.env.AURORA_PIN = '1357';
    process.env.GEMINI_API_KEY = 'server-gem-key';

    const crossOriginAuth = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'aurora.vercel.app',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ pin: '1357' }),
      })
    );
    expect(crossOriginAuth.status).toBe(403);

    const crossSiteDelete = await DELETE(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'DELETE',
        headers: {
          host: 'aurora.vercel.app',
          'sec-fetch-site': 'cross-site',
        },
      })
    );
    expect(crossSiteDelete.status).toBe(403);

    const crossOriginProxy = await PROXY_POST(
      new Request('https://aurora.vercel.app/api/proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'aurora.vercel.app',
          origin: 'https://evil.example',
        },
        body: JSON.stringify({ action: 'gemini-generate', model: 'gemini-4-hydrogen' }),
      })
    );
    expect(crossOriginProxy.status).toBe(403);

    const sameOriginAuth = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          host: 'aurora.vercel.app',
          origin: 'https://aurora.vercel.app',
          'sec-fetch-site': 'same-origin',
        },
        body: JSON.stringify({ pin: '1357' }),
      })
    );
    expect(sameOriginAuth.status).toBe(200);
  });

  it('prioritizes Vercel-managed IP headers over spoofed x-forwarded-for', () => {
    const reqVercel = new Request('https://aurora.vercel.app/api/auth', {
      headers: {
        'x-forwarded-for': '198.51.100.99',
        'x-real-ip': '203.0.113.5',
        'x-vercel-forwarded-for': '192.0.2.10, 10.0.0.1',
      },
    });
    expect(getClientIp(reqVercel)).toBe('192.0.2.10');

    const reqRealIp = new Request('https://aurora.vercel.app/api/auth', {
      headers: {
        'x-forwarded-for': '198.51.100.99',
        'x-real-ip': '203.0.113.5',
      },
    });
    expect(getClientIp(reqRealIp)).toBe('203.0.113.5');
  });

  it('rejects oversized PINs and malformed proxy payloads', async () => {
    process.env.AURORA_PIN = '1357';
    process.env.GEMINI_API_KEY = 'server-gem-key';

    const longPinRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: 'a'.repeat(129) }),
      })
    );
    expect(longPinRes.status).toBe(400);

    const loginRes = await POST(
      new Request('https://aurora.vercel.app/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: '1357' }),
      })
    );
    const cookieHeader = extractCookieValue(loginRes.headers.get('set-cookie'));

    const arrayPayloadRes = await PROXY_POST(
      new Request('https://aurora.vercel.app/api/proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          action: 'gemini-generate',
          model: 'gemini-4-hydrogen',
          payload: ['not', 'an', 'object'],
        }),
      })
    );
    expect(arrayPayloadRes.status).toBe(400);

    const primitivePayloadRes = await PROXY_POST(
      new Request('https://aurora.vercel.app/api/proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          action: 'gemini-generate',
          model: 'gemini-4-hydrogen',
          payload: 'invalid-string',
        }),
      })
    );
    expect(primitivePayloadRes.status).toBe(400);
  });
});
