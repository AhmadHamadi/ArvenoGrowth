import crypto from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { getDb } from './db.js';
import { HttpError, clientIp, cookie, isLocalHost, safeEqual } from './http.js';

const COOKIE = 'arveno_admin';
const DAYS = 30;
const DATA = new URL('../../.data/', import.meta.url);
const deployed = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

/** Local development only: create a value once and keep it in the gitignored .data folder. */
function localValue(file, make) {
  const path = new URL(file, DATA);
  try { return readFileSync(path, 'utf8').trim(); } catch { /* first run */ }
  mkdirSync(DATA, { recursive: true });
  const value = make();
  writeFileSync(path, value, { mode: 0o600 });
  return value;
}

let warned = false;
export function credentials() {
  const { CONTRACT_ADMIN_USERNAME: username, CONTRACT_ADMIN_PASSWORD: password } = process.env;
  if (username && password) return { username, password };
  if (deployed()) return null;
  // The repository is public, so no default password lives in the source.
  const local = { username: username || 'Admin', password: password || localValue('admin-password', () => crypto.randomBytes(9).toString('base64url')) };
  if (!warned) {
    warned = true;
    console.warn('[admin] CONTRACT_ADMIN_USERNAME / CONTRACT_ADMIN_PASSWORD are not both set. Local login uses "Admin" and the password saved in .data/admin-password.');
  }
  return local;
}

export function sessionSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET || '';
  if (secret.length >= 32) return secret;
  if (deployed()) return null;
  return localValue('session-secret', () => crypto.randomBytes(32).toString('hex'));
}

export const loginConfigured = () => Boolean(credentials() && sessionSecret());

const hmac = (value, secret) => crypto.createHmac('sha256', secret).update(value).digest('base64url');
/** Ties a session to the current login, so changing the password signs everyone out. */
const version = (creds, secret) => hmac(`v1\n${creds.username}\n${creds.password}`, secret).slice(0, 16);

function cookieHeader(req, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isLocalHost(req) ? '' : '; Secure'}`;
}

export function issueSession(req, res, now = Date.now()) {
  const creds = credentials();
  const secret = sessionSecret();
  if (!creds || !secret) throw new HttpError(503, 'Admin login is not configured.', { code: 'LOGIN_NOT_CONFIGURED' });
  const iat = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ iat, exp: iat + DAYS * 86400, v: version(creds, secret) })).toString('base64url');
  res.setHeader('Set-Cookie', cookieHeader(req, `${payload}.${hmac(payload, secret)}`, DAYS * 86400));
}

export const clearSession = (req, res) => res.setHeader('Set-Cookie', cookieHeader(req, '', 0));

export function hasSession(req, now = Date.now()) {
  const creds = credentials();
  const secret = sessionSecret();
  const [payload, signature, extra] = cookie(req, COOKIE).split('.');
  if (!creds || !secret || !payload || !signature || extra !== undefined) return false;
  if (!safeEqual(signature, hmac(payload, secret))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > now / 1000 && safeEqual(data.v, version(creds, secret));
  } catch {
    return false;
  }
}

/* ---------- rate limits ---------- */

const memory = new Map();
function memoryHit(key, minutes) {
  const since = Date.now() - minutes * 60_000;
  const hits = (memory.get(key) || []).filter((t) => t > since);
  hits.push(Date.now());
  memory.set(key, hits);
  if (memory.size > 5000) memory.delete(memory.keys().next().value);
  return hits.length;
}

/**
 * Records an attempt before it is judged, so parallel requests cannot slip past the count.
 * Returns the attempt id; throws 429 once `max` unsuccessful attempts exist in the window.
 */
export async function rateLimit(req, { kind, max, minutes, message }) {
  const ip = clientIp(req);
  let id = null;
  let count;
  let db;
  try {
    db = await getDb();
  } catch {
    count = memoryHit(`${kind}:${ip}`, minutes);
  }
  if (db) {
    if (Math.random() < 0.02) await db.query("delete from arveno_login_attempts where attempted_at < now() - interval '2 days'");
    [{ id }] = await db.query('insert into arveno_login_attempts (kind, ip) values ($1, $2) returning id', [kind, ip]);
    [{ count }] = await db.query(
      `select count(*)::int as count from arveno_login_attempts
       where kind = $1 and ip = $2 and not success and attempted_at > now() - make_interval(mins => $3::int)`,
      [kind, ip, minutes]
    );
  }
  if (count > max) {
    // A blocked try should not extend the lockout.
    if (id) await db.query('delete from arveno_login_attempts where id = $1', [id]);
    throw new HttpError(429, message);
  }
  return async () => { if (id) await db.query('update arveno_login_attempts set success = true where id = $1', [id]); };
}

export async function login(req, res, { username, password }) {
  const creds = credentials();
  if (!creds || !sessionSecret()) throw new HttpError(503, 'Admin login is not configured.', { code: 'LOGIN_NOT_CONFIGURED' });
  const succeeded = await rateLimit(req, {
    kind: 'login', max: 5, minutes: 15,
    message: 'Too many sign-in attempts. Wait 15 minutes and try again.'
  });
  const userOk = safeEqual(username ?? '', creds.username);
  const passOk = safeEqual(password ?? '', creds.password);
  if (!(userOk && passOk)) throw new HttpError(401, 'Invalid username or password');
  await succeeded();
  issueSession(req, res);
}
