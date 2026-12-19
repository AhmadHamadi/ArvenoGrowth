// Makes `npm run dev` (and `vite preview`) behave like Vercel: applies the vercel.json
// rewrites and runs the functions in /api. Restart the server after editing api/ or lib/.
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';

export function compileRewrites(rewrites) {
  return rewrites.map(({ source, destination }) => ({
    pattern: new RegExp(`^${source.split('(.*)').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.*)')}$`),
    destination
  }));
}

export function applyRewrites(rules, url) {
  const [path, search = ''] = url.split('?');
  for (const { pattern, destination } of rules) {
    const found = path.match(pattern);
    if (!found) continue;
    const [to, extra = ''] = destination.replace(/\$(\d)/g, (_, i) => found[i] ?? '').split('?');
    const query = [search, extra].filter(Boolean).join('&');
    return to + (query ? `?${query}` : '');
  }
  return url;
}

async function runFunction(root, req, res, next) {
  const url = new URL(req.url, 'http://localhost');
  const name = url.pathname.match(/^\/api\/([\w-]+)$/)?.[1];
  const file = name && `${root}/api/${name}.js`;
  if (!file || !existsSync(file)) return next();
  const { default: handler } = await import(pathToFileURL(file).href);

  // The small part of Vercel's request/response helpers that the functions use.
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  req.query = Object.fromEntries(url.searchParams);
  if (raw) {
    const type = String(req.headers['content-type'] || '');
    if (type.includes('json')) { try { req.body = JSON.parse(raw); } catch { req.body = raw; } }
    else req.body = type.includes('urlencoded') ? Object.fromEntries(new URLSearchParams(raw)) : raw;
  } else req.body = {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); return res; };
  res.send = (body) => { res.end(body); return res; };
  return handler(req, res);
}

export default function devApi() {
  let root;
  const install = (server) => {
    // .env files fill gaps only. Vercel's own system variables would switch off local mode.
    for (const [key, value] of Object.entries(loadEnv('development', root, ''))) {
      if (!key.startsWith('VERCEL') && process.env[key] === undefined && value) process.env[key] = value;
    }
    const rules = compileRewrites(JSON.parse(readFileSync(`${root}/vercel.json`, 'utf8')).rewrites);
    server.middlewares.use((req, res, next) => {
      req.url = applyRewrites(rules, req.url);
      if (!req.url.startsWith('/api/')) return next();
      return runFunction(root, req, res, next).catch((error) => {
        console.error('[dev-api]', error);
        if (!res.headersSent) res.statusCode = 500;
        res.end('{"error":"Local server error. See the terminal."}');
      });
    });
  };
  return {
    name: 'arveno-dev-api',
    configResolved(config) { root = config.root; },
    configureServer: install,
    configurePreviewServer: install
  };
}
