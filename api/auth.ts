import {
  DEFAULT_REMEMBER_TTL_SECONDS,
  DEFAULT_SESSION_TTL_SECONDS,
  MAX_PIN_LENGTH,
  buildClearCookie,
  buildSessionCookie,
  checkRateLimit,
  clearFailures,
  createSessionToken,
  getClientIp,
  getConfiguredPin,
  getServerKeyFlags,
  getSessionSecret,
  isAllowedOrigin,
  isHttpsRequest,
  isRequestAuthenticated,
  jsonResponse,
  recordFailure,
  verifyPinConstantTime,
} from './_lib/auth.js';

export const config = {
  runtime: 'nodejs',
};

export async function GET(request: Request): Promise<Response> {
  const status = isRequestAuthenticated(request);
  return jsonResponse({
    configured: status.configured,
    authenticated: status.authenticated,
    expiresAt: status.expiresAt ?? null,
    serverKeys: status.authenticated
      ? getServerKeyFlags()
      : { gemini: false, tavily: false },
  });
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return jsonResponse({ error: 'Cross-origin request rejected.' }, 403);
  }

  const expectedPin = getConfiguredPin();
  if (!expectedPin) {
    return jsonResponse(
      {
        configured: false,
        authenticated: false,
        error: 'AURORA_PIN is not configured on the server.',
      },
      503
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return jsonResponse(
      {
        configured: true,
        authenticated: false,
        error: `Too many failed attempts. Try again in ${limit.retryAfterSeconds}s.`,
        retryAfterSeconds: limit.retryAfterSeconds,
        remainingAttempts: 0,
      },
      429,
      { 'Retry-After': String(limit.retryAfterSeconds) }
    );
  }

  let submittedPin = '';
  let remember = false;
  try {
    const rawBody = await request.json();
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return jsonResponse(
        { configured: true, authenticated: false, error: 'Invalid JSON request body.' },
        400
      );
    }
    const body = rawBody as { pin?: unknown; remember?: unknown };
    submittedPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    remember = Boolean(body.remember);
  } catch {
    return jsonResponse(
      { configured: true, authenticated: false, error: 'Invalid JSON request body.' },
      400
    );
  }

  if (!submittedPin) {
    return jsonResponse(
      { configured: true, authenticated: false, error: 'Please enter your PIN.' },
      400
    );
  }

  if (submittedPin.length > MAX_PIN_LENGTH) {
    return jsonResponse(
      { configured: true, authenticated: false, error: 'PIN exceeds maximum allowed length.' },
      400
    );
  }

  if (!verifyPinConstantTime(submittedPin, expectedPin)) {
    const failure = recordFailure(ip);
    if (failure.locked) {
      return jsonResponse(
        {
          configured: true,
          authenticated: false,
          error: `Too many incorrect attempts. Locked for ${failure.retryAfterSeconds}s.`,
          retryAfterSeconds: failure.retryAfterSeconds,
          remainingAttempts: 0,
        },
        429,
        { 'Retry-After': String(failure.retryAfterSeconds) }
      );
    }

    return jsonResponse(
      {
        configured: true,
        authenticated: false,
        error: `Incorrect PIN. ${failure.remainingAttempts} attempt${failure.remainingAttempts === 1 ? '' : 's'} remaining.`,
        remainingAttempts: failure.remainingAttempts,
      },
      401
    );
  }

  clearFailures(ip);

  const secret = getSessionSecret();
  const ttlSeconds = remember ? DEFAULT_REMEMBER_TTL_SECONDS : DEFAULT_SESSION_TTL_SECONDS;
  const { token, expiresAt } = createSessionToken(secret, ttlSeconds);
  const cookie = buildSessionCookie(token, {
    maxAgeSeconds: remember ? DEFAULT_REMEMBER_TTL_SECONDS : undefined,
    secure: isHttpsRequest(request),
  });

  return jsonResponse(
    {
      configured: true,
      authenticated: true,
      expiresAt,
      serverKeys: getServerKeyFlags(),
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

export async function DELETE(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return jsonResponse({ error: 'Cross-origin request rejected.' }, 403);
  }

  const cookie = buildClearCookie(isHttpsRequest(request));
  return jsonResponse(
    {
      configured: Boolean(getConfiguredPin()),
      authenticated: false,
      serverKeys: { gemini: false, tavily: false },
    },
    200,
    { 'Set-Cookie': cookie }
  );
}
