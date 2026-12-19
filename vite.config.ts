import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';

const MAX_LOCAL_BODY_BYTES = 25 * 1024 * 1024;

function auroraLocalApiPlugin(): Plugin {
  return {
    name: 'aurora-local-api',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      for (const [k, v] of Object.entries(env)) {
        if (k === 'AURORA_PIN' || k === 'APP_PIN' || k === 'AURORA_SESSION_SECRET' || k === 'GEMINI_API_KEY' || k === 'TAVILY_API_KEY') {
          if (!process.env[k] && v) process.env[k] = v;
        }
      }

      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const rawUrl = req.url || '/';
        if (!rawUrl.startsWith('/api/auth') && !rawUrl.startsWith('/api/proxy')) {
          return next();
        }

        // Only intercept locally when AURORA_PIN/APP_PIN is configured; otherwise let frontend detect 404 dev mode
        if (!process.env.AURORA_PIN && !process.env.APP_PIN) {
          return next();
        }

        try {
          const host = req.headers.host || 'localhost:5173';
          const url = new URL(rawUrl, `http://${host}`);
          const method = (req.method || 'GET').toUpperCase();

          const headers = new Headers();
          for (const [key, val] of Object.entries(req.headers)) {
            if (typeof val === 'string') headers.set(key, val);
            else if (Array.isArray(val)) headers.set(key, val.join(', '));
          }

          let bodyBuffer: Buffer | undefined;
          if (method !== 'GET' && method !== 'HEAD') {
            const chunks: Buffer[] = [];
            let totalBytes = 0;
            for await (const chunk of req) {
              const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
              totalBytes += buf.length;
              if (totalBytes > MAX_LOCAL_BODY_BYTES) {
                res.statusCode = 413;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ error: 'Request body too large.' }));
                return;
              }
              chunks.push(buf);
            }
            bodyBuffer = Buffer.concat(chunks);
          }

          const webRequest = new Request(url.toString(), {
            method,
            headers,
            body: bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
          });

          let webResponse: Response;
          if (url.pathname === '/api/auth') {
            const authMod = await server.ssrLoadModule('/api/auth.ts');
            const handler = authMod[method] as ((r: Request) => Promise<Response>) | undefined;
            webResponse = handler
              ? await handler(webRequest)
              : new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405 });
          } else {
            const proxyMod = await server.ssrLoadModule('/api/proxy.ts');
            const handler = proxyMod[method] as ((r: Request) => Promise<Response>) | undefined;
            webResponse = handler
              ? await handler(webRequest)
              : new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405 });
          }

          res.statusCode = webResponse.status;
          webResponse.headers.forEach((val, key) => {
            if (key.toLowerCase() === 'set-cookie') {
              const existing = res.getHeader('Set-Cookie');
              const nextCookies = Array.isArray(existing)
                ? [...existing, val]
                : existing
                  ? [String(existing), val]
                  : [val];
              res.setHeader('Set-Cookie', nextCookies);
            } else {
              res.setHeader(key, val);
            }
          });

          if (!webResponse.body) {
            res.end();
            return;
          }

          const nodeStream = Readable.fromWeb(
            webResponse.body as unknown as import('node:stream/web').ReadableStream
          );
          nodeStream.pipe(res);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'Local API error',
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), auroraLocalApiPlugin()],
  base: '/',
  server: {
    host: '127.0.0.1',
    fs: {
      strict: true,
      deny: ['.env', '.env.*', '*.{crt,pem,key}', '**/.git/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
