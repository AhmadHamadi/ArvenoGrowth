/* Shared server helpers for the /contractor-call funnel.
 *
 * Every outside call (GHL, Meta CAPI) is a no-op when its env vars are
 * missing, so the funnel works before those accounts are wired.
 *
 * Env:
 *   META_PIXEL_ID, META_CAPI_TOKEN, META_TEST_EVENT_CODE (optional)
 *   GHL_API_KEY, GHL_LOCATION_ID
 *   CALENDLY_WEBHOOK_SIGNING_KEY, WEBHOOK_SECRET
 */
import crypto from 'node:crypto';

export const QUALIFYING_STATES = ['TX', 'FL', 'NC', 'GA', 'SC', 'TN', 'AL'];
export const DISQUALIFYING_TRADES = ['commercial-only', 'not-a-contractor'];
// Monthly revenue floor: USD 10k+ (Ahmad, 2026-12-17).
export const QUALIFYING_REVENUE = ['10-25k', '25-50k', '50-100k', '100k+'];
export const CONSENT_VERSION = 'tcpa-2026-11-25-v1';
export const CONSENT_TEXT =
  'I agree to receive calls and text messages from Arveno Growth (Ahmad Hamadi Consulting Inc.) about my requested call and its services at the number provided, including messages sent with automated technology. Consent is not a condition of any purchase. Message frequency varies; message and data rates may apply. Reply STOP, QUIT, END, REVOKE, OPT OUT, CANCEL or UNSUBSCRIBE to opt out of calls and texts, or HELP for help.';

/** Pure gate: the only place qualification is decided.
 * Location is handled by ad geo-targeting (Ahmad, 2026-12-17: no state question
 * on the form). A state is only checked if a caller explicitly sends one. */
export function isQualified({ trade, state, revenue }) {
  return Boolean(trade) && !DISQUALIFYING_TRADES.includes(trade)
    && (!state || QUALIFYING_STATES.includes(state))
    && QUALIFYING_REVENUE.includes(revenue);
}

export const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const norm = (v) => String(v ?? '').trim().toLowerCase();

export function usPhoneDigits(p) {
  const d = String(p ?? '').replace(/\D/g, '');
  if (d.length === 10) return `1${d}`;
  if (d.length === 11 && d[0] === '1') return d;
  return '';
}

export function clientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return req.headers?.['x-real-ip'] || req.socket?.remoteAddress || '';
}

export function readCookie(req, name) {
  const m = String(req.headers?.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : '';
}

/** fbc from the _fbc cookie, else built from fbclid. */
export function buildFbc(cookieFbc, fbclid, nowMs = Date.now()) {
  if (cookieFbc) return cookieFbc;
  return fbclid ? `fb.1.${nowMs}.${fbclid}` : '';
}

/** Meta user_data with hashed PII (EMQ keys) and raw technical keys. */
export function buildUserData({ email, phone, firstName, lastName, state, externalId, fbc, fbp, ip, ua }) {
  const u = { country: [sha256('us')] };
  if (email) u.em = [sha256(norm(email))];
  const ph = usPhoneDigits(phone);
  if (ph) u.ph = [sha256(ph)];
  if (firstName) u.fn = [sha256(norm(firstName))];
  if (lastName) u.ln = [sha256(norm(lastName))];
  if (state) u.st = [sha256(norm(state))];
  if (externalId) u.external_id = [sha256(norm(externalId))];
  if (fbc) u.fbc = fbc;
  if (fbp) u.fbp = fbp;
  if (ip) u.client_ip_address = ip;
  if (ua) u.client_user_agent = ua;
  return u;
}

/** Sends one server event to Meta. Returns { skipped } when not configured. */
export async function sendMetaEvent({ eventName, eventId, value, currency = 'CAD', userData, sourceUrl, actionSource = 'website', fetchImpl = fetch }) {
  const pixel = process.env.META_PIXEL_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!pixel || !token) return { skipped: true };
  const event = {
    event_name: eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: actionSource,
    user_data: userData,
    custom_data: value != null ? { value: Number(value), currency } : undefined
  };
  if (sourceUrl && actionSource === 'website') event.event_source_url = sourceUrl;
  const body = { data: [event] };
  if (process.env.META_TEST_EVENT_CODE) body.test_event_code = process.env.META_TEST_EVENT_CODE;
  const res = await fetchImpl(`https://graph.facebook.com/v21.0/${pixel}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!res.ok) throw new Error(`Meta CAPI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return { sent: true };
}

const GHL_BASE = 'https://services.leadconnectorhq.com';
function ghlHeaders() {
  return { Authorization: `Bearer ${process.env.GHL_API_KEY}`, Version: '2021-07-28', 'Content-Type': 'application/json', Accept: 'application/json' };
}

/** Upserts a GHL contact. Custom fields go by key; create those keys in GHL first. */
export async function ghlUpsert({ firstName, lastName, email, phone, companyName, state, postalCode, tags = [], fields = {} }, fetchImpl = fetch) {
  if (!process.env.GHL_API_KEY || !process.env.GHL_LOCATION_ID) return { skipped: true };
  const res = await fetchImpl(`${GHL_BASE}/contacts/upsert`, {
    method: 'POST', headers: ghlHeaders(),
    body: JSON.stringify({
      locationId: process.env.GHL_LOCATION_ID, firstName, lastName, email, phone, companyName, state, postalCode,
      source: 'Meta VSL funnel', tags,
      customFields: Object.entries(fields).filter(([, v]) => v !== '' && v != null).map(([key, field_value]) => ({ key, field_value: String(field_value) }))
    })
  });
  if (!res.ok) throw new Error(`GHL upsert ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = await res.json();
  return { id: json?.contact?.id || '' };
}

export async function ghlAddTags(contactId, tags, fetchImpl = fetch) {
  if (!process.env.GHL_API_KEY || !contactId) return { skipped: true };
  const res = await fetchImpl(`${GHL_BASE}/contacts/${encodeURIComponent(contactId)}/tags`, {
    method: 'POST', headers: ghlHeaders(), body: JSON.stringify({ tags })
  });
  if (!res.ok) throw new Error(`GHL tags ${res.status}`);
  return { ok: true };
}

/** Calendly-Webhook-Signature: "t=<ts>,v1=<hex hmac of `${t}.${raw}`>". */
export function verifyCalendlySignature(header, rawBody, key, toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000)) {
  if (!header || !key) return false;
  const parts = Object.fromEntries(String(header).split(',').map((p) => p.split('=').map((s) => s.trim())));
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(nowSec - Number(parts.t)) > toleranceSec) return false;
  const expected = crypto.createHmac('sha256', key).update(`${parts.t}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(String(parts.v1));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function secretMatches(given, expected) {
  if (!given || !expected) return false;
  const a = Buffer.from(String(given)); const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* Reads the exact request bytes for signature checks. Vercel's Node helper
 * parses req.body lazily on first access, so the stream is read BEFORE
 * req.body is touched. Only if the stream was already consumed do we fall
 * back to a string/Buffer body; a parsed object cannot be verified. */
export async function readRawBody(req) {
  if (req && typeof req[Symbol.asyncIterator] === 'function' && req.readable !== false && !req.readableEnded) {
    const chunks = [];
    for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
    if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  }
  const b = req?.body;
  if (typeof b === 'string') return b;
  if (Buffer.isBuffer(b)) return b.toString('utf8');
  return '';
}

export function splitName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return { firstName: parts[0] || '', lastName: parts.slice(1).join(' ') };
}

export const today = () => new Date().toISOString().slice(0, 10);
