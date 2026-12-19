import { isAllowedOrigin, isRequestAuthenticated, jsonResponse } from './_lib/auth.js';

export const config = {
  runtime: 'nodejs',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const SAFE_MODEL_REGEX = /^[a-zA-Z0-9._-]+$/;
const SAFE_INTERACTION_ID_REGEX = /^[a-zA-Z0-9._:=+-]+$/;

type ProxyAction =
  | 'gemini-stream'
  | 'gemini-generate'
  | 'interactions-create'
  | 'interactions-get'
  | 'tavily-search';

interface ProxyRequestBody {
  action?: ProxyAction;
  model?: string;
  interactionId?: string;
  payload?: Record<string, unknown>;
}

export async function POST(request: Request): Promise<Response> {
  if (!isAllowedOrigin(request)) {
    return jsonResponse({ error: 'Cross-origin request rejected.' }, 403);
  }

  const auth = isRequestAuthenticated(request);
  if (!auth.configured || !auth.authenticated) {
    return jsonResponse(
      { error: 'Unauthorized: valid Aurora PIN session required.' },
      401
    );
  }

  let body: ProxyRequestBody;
  try {
    const rawBody = await request.json();
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
    }
    body = rawBody as ProxyRequestBody;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (
    body.payload !== undefined &&
    (typeof body.payload !== 'object' || body.payload === null || Array.isArray(body.payload))
  ) {
    return jsonResponse({ error: 'Invalid payload object.' }, 400);
  }

  const action = body.action;
  if (!action) {
    return jsonResponse({ error: 'Missing proxy action.' }, 400);
  }

  if (action === 'tavily-search') {
    const tavilyKey = (process.env.TAVILY_API_KEY || '').trim();
    if (!tavilyKey) {
      return jsonResponse(
        { error: 'TAVILY_API_KEY is not configured on the server.' },
        503
      );
    }

    const upstream = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(body.payload || {}),
        api_key: tavilyKey,
      }),
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    return jsonResponse(
      { error: 'GEMINI_API_KEY is not configured on the server.' },
      503
    );
  }

  if (action === 'gemini-stream' || action === 'gemini-generate') {
    const model = String(body.model || 'gemini-4-hydrogen').trim();
    if (!SAFE_MODEL_REGEX.test(model)) {
      return jsonResponse({ error: 'Invalid model identifier.' }, 400);
    }

    const endpoint =
      action === 'gemini-stream'
        ? `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
        : `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;

    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify(body.payload || {}),
    });

    if (action === 'gemini-stream' && upstream.ok && upstream.body) {
      return new Response(upstream.body, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (action === 'interactions-create') {
    const upstream = await fetch(`${GEMINI_API_BASE}/interactions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify(body.payload || {}),
    });

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (action === 'interactions-get') {
    const interactionId = String(body.interactionId || '').trim();
    if (
      !interactionId ||
      interactionId.includes('..') ||
      !SAFE_INTERACTION_ID_REGEX.test(interactionId)
    ) {
      return jsonResponse({ error: 'Invalid interactionId.' }, 400);
    }

    const upstream = await fetch(
      `${GEMINI_API_BASE}/interactions/${encodeURIComponent(interactionId)}`,
      {
        method: 'GET',
        headers: { 'x-goog-api-key': geminiKey },
      }
    );

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  return jsonResponse({ error: 'Unsupported proxy action.' }, 400);
}
