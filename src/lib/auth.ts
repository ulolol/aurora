export type AuthStatus =
  | 'checking'
  | 'locked'
  | 'unconfigured'
  | 'unlocked'
  | 'offline-blocked';

export interface ServerKeyFlags {
  gemini: boolean;
  tavily: boolean;
}

export interface AuthState {
  status: AuthStatus;
  serverKeys: ServerKeyFlags;
  devBypass?: boolean;
  expiresAt?: number | null;
}

export class AuthExpiredError extends Error {
  constructor(message = 'Session locked or expired. Please enter your PIN again.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

interface AuthApiPayload {
  configured?: boolean;
  authenticated?: boolean;
  expiresAt?: number | null;
  serverKeys?: ServerKeyFlags;
  error?: string;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
}

export async function fetchAuthStatus(): Promise<AuthState> {
  try {
    const res = await fetch('/api/auth', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (import.meta.env.DEV) {
        return {
          status: 'unlocked',
          serverKeys: { gemini: false, tavily: false },
          devBypass: true,
        };
      }
      return {
        status: 'offline-blocked',
        serverKeys: { gemini: false, tavily: false },
      };
    }

    const data = (await res.json()) as AuthApiPayload;
    if (!data.configured) {
      return {
        status: 'unconfigured',
        serverKeys: { gemini: false, tavily: false },
      };
    }

    if (data.authenticated) {
      return {
        status: 'unlocked',
        serverKeys: data.serverKeys || { gemini: false, tavily: false },
        expiresAt: data.expiresAt ?? null,
      };
    }

    return {
      status: 'locked',
      serverKeys: { gemini: false, tavily: false },
    };
  } catch {
    if (import.meta.env.DEV) {
      return {
        status: 'unlocked',
        serverKeys: { gemini: false, tavily: false },
        devBypass: true,
      };
    }
    return {
      status: 'offline-blocked',
      serverKeys: { gemini: false, tavily: false },
    };
  }
}

export async function submitPin(
  pin: string,
  remember: boolean
): Promise<{
  ok: boolean;
  error?: string;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
  serverKeys?: ServerKeyFlags;
  expiresAt?: number | null;
}> {
  const res = await fetch('/api/auth', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin, remember }),
  });

  const data = (await res.json().catch(() => ({}))) as AuthApiPayload;
  if (!res.ok || !data.authenticated) {
    return {
      ok: false,
      error: data.error || `Unlock failed (${res.status})`,
      retryAfterSeconds: data.retryAfterSeconds,
      remainingAttempts: data.remainingAttempts,
    };
  }

  return {
    ok: true,
    serverKeys: data.serverKeys || { gemini: false, tavily: false },
    expiresAt: data.expiresAt ?? null,
  };
}

export async function lockSession(): Promise<void> {
  await fetch('/api/auth', {
    method: 'DELETE',
    credentials: 'same-origin',
  }).catch(() => undefined);
}
