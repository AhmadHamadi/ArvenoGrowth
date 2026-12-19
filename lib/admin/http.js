import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export const safeEqual = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(),
  crypto.createHash('sha256').update(String(b)).digest()
);

export function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function sendFile(res, { bytes, mime, filename, inline = false }) {
  const ascii = filename.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '');
  res.statusCode = 200;
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition',
    `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`);
  res.end(Buffer.from(bytes));
}

const MAX_BODY = 1_500_000;

/** JSON object body, whether the platform already parsed it or not. */
export async function readJson(req) {
  let body;
  try {
    body = req.body;
    if (body === undefined) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BODY) throw new HttpError(413, 'That request is too large.');
        chunks.push(chunk);
      }
      body = Buffer.concat(chunks).toString('utf8');
    }
    if (Buffer.isBuffer(body)) body = body.toString('utf8');
    if (typeof body === 'string') body = body ? JSON.parse(body) : {};
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'The request was not valid JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'The request was not valid JSON.');
  return body;
}

export const clientIp = (req) =>
  String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || 'unknown';

export const userAgent = (req) => String(req.headers['user-agent'] || '').slice(0, 400);

export const requestHost = (req) => String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();

export const isLocalHost = (req) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(requestHost(req));

/** Reject a browser request that came from another site. */
export function assertSameOrigin(req) {
  const { origin } = req.headers;
  if (!origin) return;
  let host = '';
  try { host = new URL(origin).host; } catch { /* "null" or malformed */ }
  if (host !== requestHost(req)) throw new HttpError(403, 'This request came from another site and was blocked.');
}

export function cookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return '';
}

/** Path below the API root, from the vercel.json rewrite (?path=) or the raw URL. */
export function subPath(req, root) {
  const url = new URL(req.url, 'http://internal');
  const raw = url.pathname.startsWith(`${root}/`)
    ? url.pathname.slice(root.length + 1)
    : [].concat(req.query?.path ?? url.searchParams.get('path') ?? '').join('/');
  return raw.split('/').filter(Boolean).map((part) => {
    try { return decodeURIComponent(part); } catch { return part; }
  });
}

export function handleErrors(label, handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (res.headersSent) { res.end(); return; }
      if (error.code === 'DB_NOT_CONFIGURED') {
        sendJson(res, 503, { error: 'Database not connected yet. Nothing was saved.', code: 'DB_NOT_CONFIGURED' });
      } else if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message, ...error.extra });
      } else {
        console.error(`[${label}]`, error.message);
        sendJson(res, 500, { error: 'Something went wrong on our side. Please try again.' });
      }
    }
  };
}
