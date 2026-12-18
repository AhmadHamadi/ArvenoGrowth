import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { isQualified, buildUserData, verifyCalendlySignature, sha256 } from '../lib/funnel.js';
import { handleQualify } from '../api/qualify.js';
import { handleBooking } from '../api/booking-webhook.js';
import { handleStage } from '../api/ghl-stage-webhook.js';

const req = { headers: { 'x-forwarded-for': '203.0.113.9', 'user-agent': 'test-agent', cookie: '_fbp=fb.1.1.abc' } };
const base = { trade: 'roofing', state: 'TX', revenue: '25-50k', timeline: 'Next 30 days', name: 'Pat Lee', business: 'Lee Roofing', email: 'Pat@Example.com', phone: '(512) 555-0134', zip: '78701', tracking: { fbclid: 'XYZ', ad_id: '123' } };

test('gate: residential + 7 states + $10k+/month only', () => {
  assert.equal(isQualified({ trade: 'roofing', state: 'TX', revenue: '10-25k' }), true);
  assert.equal(isQualified({ trade: 'roofing', state: 'TX', revenue: '100k+' }), true);
  assert.equal(isQualified({ trade: 'commercial-only', state: 'TX', revenue: '25-50k' }), false);
  assert.equal(isQualified({ trade: 'hvac', state: 'OTHER', revenue: '50-100k' }), false);
  assert.equal(isQualified({ trade: 'hvac', state: 'GA', revenue: 'under-10k' }), false);
  assert.equal(isQualified({ trade: 'hvac', state: 'GA', revenue: '' }), false);
});

for (const [label, patch] of [['under 10k', { revenue: 'under-10k' }], ['out of state', { state: 'OTHER' }], ['commercial', { trade: 'commercial-only' }]]) {
  test(`unqualified (${label}) never calls Meta`, async () => {
    let metaCalls = 0;
    const out = await handleQualify({ ...base, ...patch }, req, { sendMetaEvent: async () => { metaCalls++; }, ghlUpsert: async () => ({ id: 'c1' }) });
    assert.equal(out.json.qualified, false);
    assert.equal(out.json.redirect, '/free-resources');
    assert.equal(metaCalls, 0);
  });
}

test('no state on the form still qualifies; Vercel region is used for GHL only', async () => {
  let up;
  const { state, ...noState } = base;
  const out = await handleQualify(noState, { ...req, headers: { ...req.headers, 'x-vercel-ip-country': 'US', 'x-vercel-ip-country-region': 'OH' } },
    { sendMetaEvent: async () => {}, ghlUpsert: async (c) => { up = c; return { id: 'c9' }; } });
  assert.equal(out.json.qualified, true);
  assert.equal(up.state, 'OH');
});

test('qualified sends one QualifiedLead with hashed match keys', async () => {
  const calls = [];
  const out = await handleQualify({ ...base, smsConsent: true }, req, { sendMetaEvent: async (e) => { calls.push(e); }, ghlUpsert: async () => ({ id: 'contact42' }) });
  assert.equal(out.json.qualified, true);
  assert.equal(calls.length, 1);
  const e = calls[0];
  assert.equal(e.eventName, 'QualifiedLead');
  assert.equal(e.value, 100);
  assert.match(e.eventId, /^ql_contact42_\d{8}$/);
  const u = e.userData;
  assert.deepEqual(u.em, [sha256('pat@example.com')]);
  assert.deepEqual(u.ph, [sha256('15125550134')]);
  assert.deepEqual(u.fn, [sha256('pat')]);
  assert.deepEqual(u.ln, [sha256('lee')]);
  assert.deepEqual(u.st, [sha256('tx')]);
  assert.deepEqual(u.external_id, [sha256('contact42')]);
  assert.equal(u.fbp, 'fb.1.1.abc');
  assert.match(u.fbc, /^fb\.1\.\d+\.XYZ$/);
  assert.equal(u.client_ip_address, '203.0.113.9');
  assert.equal(u.client_user_agent, 'test-agent');
});

test('no business name or zip still qualifies; gclid stored for Google Ads', async () => {
  let fields;
  const out = await handleQualify({ trade: 'hvac', state: 'FL', revenue: '50-100k', timeline: 'As soon as possible', name: 'Sam', email: 's@x.co', phone: '3055550100', tracking: { gclid: 'G123' } }, req,
    { sendMetaEvent: async () => {}, ghlUpsert: async (c) => { fields = c.fields; return { id: 'c9' }; } });
  assert.equal(out.json.qualified, true);
  assert.equal(fields.google_gclid, 'G123');
  assert.equal(fields.lead_source, 'google');
});

test('honeypot is dropped without events', async () => {
  let n = 0;
  const out = await handleQualify({ ...base, website: 'spam' }, req, { sendMetaEvent: async () => { n++; }, ghlUpsert: async () => { n++; return {}; } });
  assert.equal(out.json.qualified, false);
  assert.equal(n, 0);
});

test('Calendly signature check', () => {
  const key = 'k'; const raw = '{"a":1}'; const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', key).update(`${t}.${raw}`).digest('hex');
  assert.equal(verifyCalendlySignature(`t=${t},v1=${v1}`, raw, key), true);
  assert.equal(verifyCalendlySignature(`t=${t},v1=${'0'.repeat(64)}`, raw, key), false);
  assert.equal(verifyCalendlySignature(`t=${t - 3600},v1=${v1}`, raw, key), false);
});

test('booking webhook: bad signature rejected, valid one sends one Schedule', async () => {
  process.env.CALENDLY_WEBHOOK_SIGNING_KEY = 'sk';
  const raw = JSON.stringify({ event: 'invitee.created', payload: { uri: 'https://api.calendly.com/x/invitees/INV1', name: 'Pat Lee', email: 'pat@example.com', tracking: { salesforce_uuid: 'contact42', utm_term: 'XYZ' } } });
  const calls = [];
  const deps = { sendMetaEvent: async (e) => { calls.push(e); }, ghlUpsert: async () => ({}) };
  const bad = await handleBooking({ headers: { 'calendly-webhook-signature': 't=1,v1=00' }, raw }, deps);
  assert.equal(bad.status, 401);
  const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', 'sk').update(`${t}.${raw}`).digest('hex');
  const ok = await handleBooking({ headers: { 'calendly-webhook-signature': `t=${t},v1=${v1}` }, raw }, deps);
  assert.equal(ok.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].eventName, 'Schedule');
  assert.equal(calls[0].eventId, 'sched_INV1');
  assert.equal(calls[0].value, 300);
});

test('stage webhook needs the secret and maps showed/won', async () => {
  process.env.WEBHOOK_SECRET = 'shh';
  const calls = [];
  const deps = { sendMetaEvent: async (e) => { calls.push(e); } };
  assert.equal((await handleStage({ headers: {}, body: { stage: 'showed', opportunityId: 'o1' } }, deps)).status, 401);
  await handleStage({ headers: { 'x-webhook-secret': 'shh' }, body: { stage: 'showed', opportunityId: 'o1', email: 'a@b.co' } }, deps);
  await handleStage({ headers: { 'x-webhook-secret': 'shh' }, body: { stage: 'won', opportunityId: 'o1', value: 12000, email: 'a@b.co' } }, deps);
  assert.deepEqual(calls.map((c) => [c.eventName, c.eventId, c.value, c.actionSource]), [
    ['ShowedCall', 'show_o1', 800, 'system_generated'],
    ['Purchase', 'purch_o1', 12000, 'system_generated']
  ]);
});

test('raw body is read from the stream before req.body is touched', async () => {
  const { Readable } = await import('node:stream');
  const { readRawBody } = await import('../lib/funnel.js');
  const req = Readable.from([Buffer.from('{"a":'), Buffer.from('1}')]);
  let touched = false;
  Object.defineProperty(req, 'body', { get() { touched = true; return { a: 1 }; } });
  assert.equal(await readRawBody(req), '{"a":1}');
  assert.equal(touched, false);
});

test('GHL booking ignored while Calendly is the provider (no double Schedule)', async () => {
  process.env.WEBHOOK_SECRET = 'shh'; delete process.env.BOOKING_PROVIDER;
  let n = 0;
  const out = await handleBooking({ headers: { 'x-webhook-secret': 'shh' }, raw: JSON.stringify({ appointmentId: 'A1', email: 'a@b.co' }) }, { sendMetaEvent: async () => { n++; }, ghlUpsert: async () => ({}) });
  assert.equal(out.json.ignored, 'ghl booking disabled');
  assert.equal(n, 0);
});

test('external_id is normalized before hashing', () => {
  assert.deepEqual(buildUserData({ externalId: ' AbC ' }).external_id, [sha256('abc')]);
});

test('buildUserData skips empty keys', () => {
  const u = buildUserData({ email: 'a@b.co' });
  assert.deepEqual(Object.keys(u).sort(), ['country', 'em']);
});
