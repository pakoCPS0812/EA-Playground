import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

interface ApiRouteMatch {
  pattern: RegExp;
  modulePath: string;
}

const API_ROUTES: ApiRouteMatch[] = [
  { pattern: /^\/api\/health$/, modulePath: '/api/health.ts' },
  { pattern: /^\/api\/auth\/[^/]+$/, modulePath: '/api/auth/[action].ts' },
  { pattern: /^\/api\/friends$/, modulePath: '/api/friends/index.ts' },
  { pattern: /^\/api\/admin\/users$/, modulePath: '/api/admin/users.ts' },
  { pattern: /^\/api\/games$/, modulePath: '/api/games/index.ts' },
  { pattern: /^\/api\/games\/[^/]+$/, modulePath: '/api/games/[id].ts' },
  { pattern: /^\/api\/games\/[^/]+\/rounds$/, modulePath: '/api/games/[id]/rounds.ts' },
  { pattern: /^\/api\/games\/[^/]+\/settle$/, modulePath: '/api/games/[id]/settle.ts' },
  { pattern: /^\/api\/games\/[^/]+\/save$/, modulePath: '/api/games/[id]/save.ts' },
  { pattern: /^\/api\/mahjong$/, modulePath: '/api/mahjong/index.ts' },
  { pattern: /^\/api\/texas$/, modulePath: '/api/texas/index.ts' },
  { pattern: /^\/api\/spinwheel\/[^/]+$/, modulePath: '/api/spinwheel/[resource].ts' },
];

async function readRequestBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

function writeJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function vercelApiDevPlugin(mode: string): Plugin {
  return {
    name: 'vercel-api-dev-bridge',
    configureServer(server) {
      const env = loadEnv(mode, process.cwd(), '');
      if (!process.env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_URL) {
        process.env.UPSTASH_REDIS_REST_URL = env.UPSTASH_REDIS_REST_URL;
      }
      if (!process.env.UPSTASH_REDIS_REST_TOKEN && env.UPSTASH_REDIS_REST_TOKEN) {
        process.env.UPSTASH_REDIS_REST_TOKEN = env.UPSTASH_REDIS_REST_TOKEN;
      }
      if (!process.env.KV_REST_API_URL && env.KV_REST_API_URL) {
        process.env.KV_REST_API_URL = env.KV_REST_API_URL;
      }
      if (!process.env.KV_REST_API_TOKEN && env.KV_REST_API_TOKEN) {
        process.env.KV_REST_API_TOKEN = env.KV_REST_API_TOKEN;
      }
      if (!process.env.ADMIN_USERNAMES && env.ADMIN_USERNAMES) {
        process.env.ADMIN_USERNAMES = env.ADMIN_USERNAMES;
      }

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url ?? '/';
        if (!rawUrl.startsWith('/api/') && rawUrl !== '/api') {
          next();
          return;
        }

        const host = req.headers.host ?? 'localhost:5173';
        const fullUrl = new URL(rawUrl, `http://${host}`);
        const pathname = fullUrl.pathname;

        const match = API_ROUTES.find((route) => route.pattern.test(pathname));
        if (!match) {
          writeJson(res, 404, { error: `API route not found: ${pathname}` });
          return;
        }

        try {
          const mod = await server.ssrLoadModule(match.modulePath);
          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method] as ((request: Request) => Promise<Response>) | undefined;

          if (typeof handler !== 'function') {
            writeJson(res, 405, { error: `Method ${method} not allowed` });
            return;
          }

          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value === undefined) continue;
            if (Array.isArray(value)) {
              for (const item of value) headers.append(key, item);
            } else {
              headers.set(key, value);
            }
          }

          const hasBody = method !== 'GET' && method !== 'HEAD';
          const bodyBuffer = hasBody ? await readRequestBody(req) : undefined;
          const webReq = new Request(fullUrl.toString(), {
            method,
            headers,
            body: hasBody && bodyBuffer && bodyBuffer.length > 0 ? new Uint8Array(bodyBuffer) : undefined,
          });

          const webRes = await handler(webReq);
          res.statusCode = webRes.status;
          const setCookies =
            typeof webRes.headers.getSetCookie === 'function' ? webRes.headers.getSetCookie() : [];
          webRes.headers.forEach((value, key) => {
            if (key.toLowerCase() === 'set-cookie') return;
            res.setHeader(key, value);
          });
          if (setCookies.length > 0) {
            res.setHeader('Set-Cookie', setCookies);
          }
          const arrayBuffer = await webRes.arrayBuffer();
          res.end(Buffer.from(arrayBuffer));
        } catch (err) {
          console.error('[api-dev-bridge] error:', err);
          writeJson(res, 500, {
            error: err instanceof Error ? err.message : 'Internal server error',
          });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), vercelApiDevPlugin(mode)],
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-icons';
          }
        },
      },
    },
  },
}));
