// End-to-end tests for the admin portal API, on an in-memory Postgres (PGlite).
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { deflateSync } from 'node:zlib';

const PASSWORD = 'test-only-password';
for (const key of ['VERCEL', 'VERCEL_ENV', 'DATABASE_URL', 'POSTGRES_URL', 'DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING', 'RESEND_API_KEY',
  'GOOGLE_SERVICE_ACCOUNT_JSON', 'GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GOOGLE_OAUTH_REFRESH_TOKEN']) delete process.env[key];
Object.assign(process.env, {
  ARVENO_PGLITE_DIR: 'memory://', CONTRACT_ADMIN_USERNAME: 'Admin', CONTRACT_ADMIN_PASSWORD: PASSWORD, ADMIN_SESSION_SECRET: 's'.repeat(40), GOOGLE_DRIVE_CONTRACTS_FOLDER_ID: 'contracts-root'
});

const { default: admin } = await import('../api/admin.js');
const { default: sign } = await import('../api/sign.js');
const { closeDb, one, query } = await import('../lib/admin/db.js');
const { fileInDrive } = await import('../lib/admin/filing.js');
const { setLines, setPrice, setTotal, split } = await import('../src/admin/pricing.js');
const model = await import('../lib/admin/contract-model.js');

let server;
let base;
let session = '';
let visitor = 1;

before(async () => {
  server = http.createServer((req, res) => (req.url.startsWith('/api/admin/') ? admin : sign)(req, res));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await call('login', { method: 'POST', body: { username: 'Admin', password: PASSWORD } });
  assert.equal(login.status, 200);
  session = login.cookie.split(';')[0];
});
after(async () => { server.close(); await closeDb(); });

async function call(path, { method = 'GET', body, headers = {}, root = '/api/admin/', ip = '198.51.100.1' } = {}) {
  const response = await fetch(base + root + path, {
    method, body: body ? JSON.stringify(body) : method === 'POST' ? '{}' : undefined,
    headers: { 'X-Requested-With': 'arveno-admin', 'X-Forwarded-For': ip, Cookie: session, ...headers }
  });
  const type = response.headers.get('content-type') || '';
  return {
    status: response.status, cookie: response.headers.get('set-cookie') || '', headers: response.headers,
    data: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer())
  };
}
const open = (token, options = {}) => call(token, { root: '/api/sign/', headers: { Cookie: '' }, ip: `203.0.113.${visitor}`, ...options });
const submit = (token, body) => open(token, { method: 'POST', body });

/** A real RGBA PNG; `ink` false gives a blank canvas. */
function png(ink = true, width = 60, height = 20) {
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buffer) => { let c = 0xffffffff; for (const b of buffer) c = table[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0); out.write(type, 4, 'latin1'); data.copy(out, 8);
    out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  if (ink) for (let x = 4; x < width - 4; x++) { const at = 10 * (width * 4 + 1) + 1 + x * 4; raw[at + 2] = 90; raw[at + 3] = 255; }
  return `data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}

// Made-up prices. This repository is public, so real package prices stay out of it.
const PRICES = { foundation: [300, 0], ai_visibility: [500, 700], lead_engine: [900, 800], growth_engine: [1200, 3000] };
/** What the form does: type the totals, get a price on every service. */
const offers = (line, column) => !line.key || model.SERVICES[line.key][column].length > 0;
function linesFor(services, monthly, setup, custom = []) {
  let form = { lines: [...services.map((k) => ({ key: k })), ...custom] };
  form = { ...form, ...setTotal(form, 'setup', String(setup), offers) };
  return setTotal(form, 'monthly', String(monthly), offers).lines;
}
function fields(key = 'lead_engine', patch = {}) {
  const p = model.PACKAGES[key];
  const [monthly, setup] = PRICES[key];
  const { services = p.services, custom = [], ...rest } = patch;
  const typed = { monthly_fee: monthly, regular_setup_fee: setup, ...rest };
  return {
    business_name: 'Test Roofing Co', contact_name: 'Pat Lee', email: 'pat@example.com', lines: linesFor(services, typed.monthly_fee, typed.regular_setup_fee, custom),
    term: key === 'foundation' ? '12' : '6', roi_guarantee: key === 'lead_engine', min_ad_budget: services.includes('google_ads') ? '1500' : '', setup_start_date: '2027-01-05', ...typed
  };
}
const create = (f, draft_id) => call('contracts', { method: 'POST', body: { fields: f, draft_id } });
const tokenOf = (result) => result.data.url.split('/sign/')[1];
const textOf = (agreement) => JSON.stringify(agreement);
const goodSignature = (agreement) => ({ typed_name: 'Pat Lee', typed_business: agreement.client.business_name, consent: true, signature: png(), variant: agreement.variant });

async function signed(patch = {}, key) {
  visitor++;
  const made = await create(fields(key, patch));
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const token = tokenOf(made);
  const { data } = await open(token);
  const done = await submit(token, goodSignature(data.agreement));
  assert.equal(done.status, 200, JSON.stringify(done.data));
  return { id: made.data.id, token, reference: made.data.reference };
}

test('packages only tick services, carry no prices, and the offer starts off', async () => {
  const { data } = await call('config');
  for (const p of data.packages) assert.deepEqual(Object.keys(p).sort(), ['key', 'name', 'services']);
  assert.equal(data.offer_default_on, false);
  assert.deepEqual(data.settings, { default_signer: 'salman', offer: { enabled: false, percent: 40, deadline: '2026-12-31' } });
});

test('discount math and installments work in cents', () => {
  assert.deepEqual([1000, 1000, 2000].map((v) => model.discountedCents(v * 100, 40) / 100), [600, 600, 1200]);
  assert.deepEqual([1000, 1000, 2000].map((v) => model.discountedCents(v * 100, 50) / 100), [500, 500, 1000]);
  assert.deepEqual(model.installments(100000), [33334, 33333, 33333]);
});

test('the offer deadline is the end of the day in Eastern Time', () => {
  const offer = { deadline: '2026-12-31' };
  assert.equal(model.offerOpen(offer, new Date('2027-01-01T04:59:59Z')), true);
  assert.equal(model.offerOpen(offer, new Date('2027-01-01T05:00:00Z')), false);
});

test('agreement wording follows the options', () => {
  const build = (key, patch) => {
    const offer = { ...model.DEFAULT_OFFER, deadline: '2999-12-31' };
    const { fields: f, errors } = model.readFields(fields(key, patch), offer);
    assert.deepEqual(errors, {});
    return model.buildAgreement(f);
  };
  const titles = (a) => a.variants.regular.clauses.map((c) => c.title);
  const lead = build('lead_engine');
  assert.deepEqual(titles(lead), ['Parties and Services', 'Scope of Work and Price Breakdown', 'Fees, Setup, and Term', 'ROI Guarantee', 'Revenue Logging and Verification',
    'Client Responsibilities', 'Ownership and Confidentiality', 'Results and Liability', 'General']);
  assert.deepEqual(lead.variants.regular.clauses.map((c) => c.n), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.match(textOf(lead), /Closed Revenue/);
  assert.match(textOf(lead), /Except for an express guarantee/);
  assert.match(textOf(lead), /\$1,500 USD per month/);
  assert.ok(!titles(build('growth_engine')).includes('ROI Guarantee'));
  assert.ok(titles(build('growth_engine')).includes('Revenue Logging and Verification'));
  assert.ok(!titles(build('foundation')).includes('Revenue Logging and Verification'));
  assert.ok(titles(build('foundation', { services: ['website', 'crm'] })).includes('Revenue Logging and Verification'));
  assert.doesNotMatch(textOf(build('foundation')), /Except for an express guarantee|advertising budget/);
  assert.doesNotMatch(textOf(lead), /7-day setup promise/);
  assert.match(textOf(build('lead_engine', { include_setup_promise: true })), /7-day setup promise/);
  assert.match(textOf(build('ai_visibility', { term: 'month_to_month' })), /30 days' written notice/);
  assert.match(textOf(build('ai_visibility', { early_termination: 'one_month' })), /one month's fee \(\$500 USD\)/);
  const offer = build('growth_engine', { discount_on: true, discount_percent: 40 });
  assert.equal(offer.variants.offer.fees.setup_due_cents, 180000);
  assert.equal(offer.variants.regular.fees.setup_due_cents, 300000);
  assert.match(JSON.stringify(offer.variants.offer), /40% off the regular setup fee/);
  for (const key of Object.keys(model.PACKAGES)) {
    const text = textOf(build(key, { roi_guarantee: true, services: [...new Set([...model.PACKAGES[key].services, 'crm'])], regular_setup_fee: 800, include_setup_promise: true, discount_on: true, discount_percent: 40 }));
    assert.doesNotMatch(text, /money back|risk-free|pays for itself|guaranteed leads|guaranteed rankings|top of google|gross profit|TLM|undefined|\[(term|package|minimum|client)/i);
  }
});

test('login: generic error, CSRF checks, session cookie and sign-out', async () => {
  const bad = await call('login', { method: 'POST', body: { username: 'admin', password: PASSWORD }, ip: '192.0.2.1' });
  assert.deepEqual([bad.status, bad.data.error], [401, 'Invalid username or password']);
  const good = await call('login', { method: 'POST', body: { username: 'Admin', password: PASSWORD }, ip: '192.0.2.2', headers: { 'X-Forwarded-Host': 'www.arvenogrowth.com' } });
  assert.match(good.cookie, /HttpOnly; SameSite=Lax; Max-Age=2592000; Secure/);
  assert.equal((await call('clients', { headers: { Cookie: '' } })).status, 401);
  assert.equal((await call('clients', { headers: { Cookie: `${session}x` } })).status, 401);
  assert.equal((await call('clients', { method: 'POST', headers: { 'X-Requested-With': '' } })).status, 403);
  assert.equal((await call('clients', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.match((await call('logout', { method: 'POST' })).cookie, /arveno_admin=; .*Max-Age=0/);
});

test('login locks after five failures, even in parallel, and for the right password too', async () => {
  const attempt = (password) => call('login', { method: 'POST', body: { username: 'Admin', password }, ip: '192.0.2.50' });
  const tries = await Promise.all(Array.from({ length: 8 }, () => attempt('wrong')));
  assert.equal(tries.filter((t) => t.status === 401).length, 5);
  assert.equal(tries.filter((t) => t.status === 429).length, 3);
  assert.equal((await attempt(PASSWORD)).status, 429);
});

test('Create is blocked until required details are present', async () => {
  for (const key of ['ai_visibility', 'lead_engine', 'growth_engine']) {
    const result = await create(fields(key, { term: '' }));
    assert.equal(result.status, 400);
    assert.ok(result.data.errors.term);
  }
  assert.equal((await create(fields('lead_engine', { min_ad_budget: '', business_name: 'Budget Later Ltd' }))).status, 200);
  assert.ok((await create(fields('lead_engine', { custom: [{ name: 'Guaranteed leads' }] }))).data.errors.services);
});

test('the link stores only a hash, lasts 7 days, and the frozen text cannot drift', async () => {
  const made = await create(fields('lead_engine', { business_name: 'Freeze HVAC' }));
  const token = tokenOf(made);
  assert.equal(Buffer.from(token, 'base64url').length, 32);
  const row = await one('select *, row_to_json(k)::text as dump from arveno_contracts k where id = $1', [made.data.id]);
  assert.ok(!row.dump.includes(token));
  assert.ok(Math.abs(new Date(row.token_expires_at) - Date.now() - 7 * 86400e3) < 60_000);
  const original = model.PACKAGES.lead_engine.name;
  const first = (await open(token)).data.agreement;
  model.PACKAGES.lead_engine.name = 'Changed';
  const second = (await open(token)).data.agreement;
  model.PACKAGES.lead_engine.name = original;
  assert.deepEqual(second, first);
  assert.equal(first.signer.name, 'Salman Musa');
  await query("update arveno_contracts set snapshot_json = jsonb_set(snapshot_json, '{title}', '\"Tampered\"') where id = $1", [made.data.id]);
  assert.equal((await submit(token, goodSignature(first))).status, 409);
});

test('signing validates, then produces one signed PDF, without Drive', async () => {
  visitor++;
  const made = await create(fields('lead_engine', { business_name: 'Sign  Here Plumbing' }));
  const token = tokenOf(made);
  const { data } = await open(token);
  assert.equal(data.state, 'open');
  assert.equal((await open(`${token}/pdf`)).status, 409);
  const good = goodSignature(data.agreement);
  for (const patch of [{ signature: null }, { signature: png(false) }, { signature: 'data:image/png;base64,AAAA' }, { typed_name: 'P' }, { typed_business: 'Other Co' }, { consent: false }]) {
    assert.equal((await submit(token, { ...good, ...patch })).status, 400, JSON.stringify(patch).slice(0, 60));
  }
  const results = await Promise.all([1, 2, 3].map(() => submit(token, { ...good, typed_business: ' sign here   PLUMBING ' })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
  const pdf = await open(`${token}/pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
  assert.match(decodeURIComponent(pdf.headers.get('content-disposition')), /\d{4}-\d{2}-\d{2} - Sign Here Plumbing - Lead Engine - Signed Agreement\.pdf/);
  assert.deepEqual((await call(`contracts/${made.data.id}/pdf`)).data, pdf.data);
  // The body fonts must really contain their letters, or the PDF prints with gaps.
  const { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = await import('pdf-lib');
  const { default: fontkit } = await import('@pdf-lib/fontkit');
  const objects = (await PDFDocument.load(pdf.data)).context;
  const embedded = objects.enumerateIndirectObjects().map(([, o]) => o.dict ?? o)
    .flatMap((d) => ['FontFile2', 'FontFile3'].map((k) => d.get?.(PDFName.of(k)))).filter(Boolean).map((ref) => objects.lookup(ref, PDFRawStream));
  const bodyFonts = embedded.map((stream) => Buffer.from(decodePDFRawStream(stream).decode())).filter((bytes) => bytes.length > 100_000);
  assert.equal(bodyFonts.length, 2);
  for (const bytes of bodyFonts) {
    const font = fontkit.create(bytes);
    for (const ch of 'AMSaemnopw037') assert.ok(font.glyphForCodePoint(ch.codePointAt(0)).path.commands.length > 3, `${font.postscriptName} is missing ${ch}`);
  }
  const row = await one('select k.status, k.drive_status, k.signer_ip, c.status as client from arveno_contracts k join arveno_clients c on c.id = k.client_id where k.id = $1', [made.data.id]);
  assert.deepEqual(row, { status: 'signed', drive_status: 'not_configured', signer_ip: `203.0.113.${visitor}`, client: 'active' });
  assert.equal((await one("select count(*)::int as n from arveno_files where kind = 'signed_pdf' and contract_id = $1", [made.data.id])).n, 1);
});

test('expired, renewed, revoked and voided links', async () => {
  const made = await create(fields('lead_engine', { business_name: 'Link Life Decks' }));
  const { id } = made.data;
  const old = tokenOf(made);
  await query("update arveno_contracts set token_expires_at = now() - interval '1 minute' where id = $1", [id]);
  const expired = await open(old);
  assert.deepEqual([expired.status, expired.data.error], [410, 'This signing link has expired. Please ask Arveno Growth to send you a new one.']);
  const fresh = tokenOf(await call(`contracts/${id}/renew`, { method: 'POST' }));
  assert.equal((await open(old)).status, 404);
  assert.equal((await open(fresh)).status, 200);
  assert.equal((await call(`contracts/${id}/revoke`, { method: 'POST' })).status, 200);
  assert.equal((await open(fresh)).status, 410);
  const again = tokenOf(await call(`contracts/${id}/renew`, { method: 'POST' }));
  const { data } = await open(again);
  assert.equal((await call(`contracts/${id}/void`, { method: 'POST' })).status, 200);
  assert.equal((await submit(again, goodSignature(data.agreement))).status, 410);
  assert.equal((await call(`contracts/${id}/renew`, { method: 'POST' })).status, 409);
  assert.equal((await open('x'.repeat(43))).status, 404);
});

test('signing after the offer deadline needs a fresh look and uses the regular setup fee', async () => {
  await call('settings', { method: 'PUT', body: { default_signer: 'salman', offer: { enabled: true, percent: 40, deadline: '2999-12-31' } } });
  assert.equal((await call('config')).data.offer_default_on, true);
  visitor++;
  const made = await create(fields('growth_engine', { business_name: 'Late Landscaping', discount_on: true, discount_percent: 40 }));
  const token = tokenOf(made);
  const seen = (await open(token)).data.agreement;
  assert.equal(seen.fees.setup_due_cents, 180000);
  // Move the frozen deadline into the past, keeping the hash valid, as if time had passed.
  const { snapshot_json: snapshot } = await one('select snapshot_json from arveno_contracts where id = $1', [made.data.id]);
  snapshot.offer_deadline = '2020-01-01';
  const { sha256 } = await import('../lib/admin/http.js');
  await query('update arveno_contracts set snapshot_json = $1::jsonb, snapshot_sha256 = $2 where id = $3', [JSON.stringify(snapshot), sha256(model.canonicalJson(snapshot)), made.data.id]);
  const stale = await submit(token, goodSignature(seen));
  assert.deepEqual([stale.status, stale.data.state], [409, 'reload']);
  const now = (await open(token)).data.agreement;
  assert.equal(now.fees.setup_due_cents, 300000);
  assert.equal((await submit(token, goodSignature(now))).status, 200);
  const row = await one('select setup_fee_due, signed_variant from arveno_contracts where id = $1', [made.data.id]);
  assert.deepEqual([Number(row.setup_fee_due), row.signed_variant], [3000, 'regular']);
  assert.ok(await one("select 1 as x from arveno_contract_events where contract_id = $1 and type = 'offer_expired'", [made.data.id]));
  await call('settings', { method: 'PUT', body: { default_signer: 'salman', offer: model.DEFAULT_OFFER } });
});

test('drafts, duplicates, client linking and saved signatures', async () => {
  const draft = await call('contracts/drafts', { method: 'POST', body: { lines: [{ key: 'gbp' }], business_name: 'Draft Electric' } });
  assert.equal(draft.status, 200);
  const made = await create(fields('ai_visibility', { business_name: 'Draft Electric' }), draft.data.id);
  assert.deepEqual([made.data.id, made.data.reference], [draft.data.id, draft.data.reference]);
  assert.equal((await create(fields('ai_visibility', { business_name: 'Draft Electric' }), draft.data.id)).status, 409);
  const copy = await call(`contracts/${made.data.id}/duplicate`, { method: 'POST' });
  assert.notEqual(copy.data.reference, made.data.reference);
  assert.equal((await call('signatures/salman', { method: 'PUT', body: { image: png() } })).status, 200);
  await create(fields('foundation', { business_name: ' draft   ELECTRIC ' }));
  const { data } = await call('clients');
  const matches = data.filter((c) => c.business_name.toLowerCase().includes('draft'));
  assert.equal(matches.length, 1);
  assert.equal(matches[0].contract_count, 3);
  assert.equal(matches[0].status, 'contract_sent');
  const last = await create(fields('foundation', { business_name: 'Signature Saved Co' }));
  assert.match((await open(tokenOf(last))).data.agency_signature, /^data:image\/png;base64,/);
  assert.equal((await call('signatures/salman', { method: 'DELETE' })).status, 200);
});

test('dashboard totals count signed contracts for active clients, per currency', async () => {
  const before = (await call('dashboard')).data;
  const get = (d, currency, key) => d.totals.find((t) => t.currency === currency)?.[key] || 0;
  const { id } = await signed({ business_name: 'Totals Co', currency: 'CAD' }, 'ai_visibility');
  const added = (await call('dashboard')).data;
  assert.equal(get(added, 'CAD', 'mrr') - get(before, 'CAD', 'mrr'), 500);
  assert.equal(get(added, 'CAD', 'setup') - get(before, 'CAD', 'setup'), 700);
  assert.equal(get(added, 'USD', 'mrr'), get(before, 'USD', 'mrr'));
  assert.equal(added.counts.active, before.counts.active + 1);
  const { client_id: client } = await one('select client_id from arveno_contracts where id = $1', [id]);
  await call(`clients/${client}`, { method: 'PATCH', body: { status: 'paused' } });
  assert.equal(get((await call('dashboard')).data, 'CAD', 'mrr'), get(before, 'CAD', 'mrr'));
});

/* A small stand-in for Google Drive that understands the queries we send. */
function fakeDrive() {
  const files = [];
  const fail = new Set();
  const add = (file) => { const f = { id: `f${files.length + 1}`, webViewLink: `https://drive.example/f${files.length + 1}`, trashed: false, ...file }; files.push(f); return f; };
  return {
    files, fail,
    get: async (id) => files.find((f) => f.id === id) || Promise.reject(Object.assign(new Error('missing'), { status: 404 })),
    list: async (q) => {
      const name = q.match(/name = '((?:\\.|[^'])*)'/)?.[1].replace(/\\(.)/g, '$1');
      const parent = q.match(/'([^']*)' in parents/)?.[1];
      const props = [...q.matchAll(/key='(\w+)' and value='([^']*)'/g)];
      return files.filter((f) => (!name || f.name === name) && (!parent || f.parents.includes(parent))
        && (!q.includes('google-apps.folder') || f.mimeType.includes('folder')) && props.every(([, k, v]) => f.appProperties?.[k] === v));
    },
    createFolder: async (name, parent) => { if (fail.has('folder') && !name.startsWith('_')) throw new Error('folder refused'); return add({ name, parents: [parent], mimeType: 'application/vnd.google-apps.folder' }); },
    move: async (id, from, to) => Object.assign(files.find((f) => f.id === id), { parents: [to] }),
    upload: async (meta, mime, bytes) => { if (fail.has(meta.appProperties.arvenoKind)) throw new Error('storage quota exceeded'); return add({ ...meta, bytes }); }
  };
}

test('Drive: one client folder, PDF plus Google Doc, retries never duplicate', async () => {
  const first = await signed({ business_name: "O'Brien / Sons: Roofing" });
  const second = await signed({ business_name: "O'Brien / Sons: Roofing" });
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = '{}';
  const drive = fakeDrive();
  const connect = async () => drive;
  const names = (type) => drive.files.filter((f) => f.mimeType === type).map((f) => f.name);

  drive.fail.add('doc');
  assert.equal((await fileInDrive(first.id, connect)).status, 'partial');
  drive.fail.clear();
  assert.equal((await fileInDrive(first.id, connect)).status, 'uploaded');
  assert.equal((await fileInDrive(first.id, connect)).status, 'uploaded');
  assert.deepEqual(names('application/vnd.google-apps.folder'), ["O'Brien - Sons- Roofing"]);
  assert.equal(drive.files.length, 3);

  assert.equal((await fileInDrive(second.id, connect)).status, 'uploaded');
  assert.equal(names('application/vnd.google-apps.folder').length, 1);
  const pdfs = names('application/pdf');
  assert.match(pdfs[0], /^\d{4}-\d{2}-\d{2} - O'Brien - Sons- Roofing - Lead Engine - Signed Agreement\.pdf$/);
  assert.ok(pdfs[1].endsWith(`Signed Agreement (${second.reference}).pdf`));
  assert.match(names('application/vnd.google-apps.document')[0], /Signed Agreement \(Google Doc\)$/);

  // The Doc copy carries every clause and the PDF's hash.
  const html = drive.files.find((f) => f.mimeType.endsWith('document')).bytes.toString();
  const { data } = await call(`contracts/${first.id}`);
  assert.match(html, /Copy for reference\. The signed PDF is the official record\./);
  assert.ok(html.includes(data.contract.pdf_sha256));
  const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\*\*/g, '');
  const words = (b) => (b.t === 'price' ? [...b.rows.flatMap((r) => [r.name, r.price, ...r.items]), ...b.totals.flatMap((r) => [r.label, r.price])] : [b.text]);
  for (const clause of data.agreement.clauses) for (const text of clause.blocks.flatMap(words)) assert.ok(plain(html).includes(plain(text)), text.slice(0, 50));
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
});

test('Drive: files that landed in _Unfiled move to the client folder on retry', async () => {
  const { id } = await signed({ business_name: 'Unfiled Garage Doors' });
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = '{}';
  const drive = fakeDrive();
  drive.fail.add('folder');
  assert.equal((await fileInDrive(id, async () => drive)).status, 'partial');
  drive.fail.clear();
  assert.equal((await fileInDrive(id, async () => drive)).status, 'uploaded');
  const folder = drive.files.find((f) => f.name === 'Unfiled Garage Doors');
  assert.ok(drive.files.filter((f) => f.appProperties).every((f) => f.parents[0] === folder.id));
  assert.equal((await fileInDrive(id, async () => { throw new Error('offline'); })).status, 'partial');
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
});

test('Drive: overlapping filings take turns, and a stale lease expires', async () => {
  const a = await signed({ business_name: 'Overlap Plumbing' });
  const b = await signed({ business_name: 'Overlap Plumbing' });
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON = '{}';
  const drive = fakeDrive();
  const slow = Object.fromEntries(Object.entries(drive).map(([k, v]) => [k, typeof v !== 'function' ? v
    : async (...args) => { await new Promise((done) => setTimeout(done, 15)); return v(...args); }]));
  const connect = async () => slow;

  const results = await Promise.all([a.id, a.id, b.id].map((id) => fileInDrive(id, connect)));
  assert.deepEqual(results.map((r) => r.status), ['uploaded', 'uploaded', 'uploaded']);
  assert.equal(drive.files.length, 5); // one folder, then a PDF and a Doc for each agreement

  await query("insert into arveno_leases (name, holder, expires_at) values ('drive', 'crashed', now() + interval '1 minute')");
  await assert.rejects(fileInDrive(a.id, connect, 0), { status: 409 });
  await query("update arveno_leases set expires_at = now() - interval '1 second'");
  assert.equal((await fileInDrive(a.id, connect, 0)).status, 'uploaded');
  assert.equal(await one('select name from arveno_leases'), null);
  delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
});

test('hand-picked services and a typed price: every combination of offers stays consistent', () => {
  const now = new Date('2026-12-18T17:00:00Z');
  const offer = { enabled: false, percent: 40, deadline: '2026-12-31' };
  const flags = [false, true];
  let checked = 0;
  for (const [key, service] of Object.entries(model.SERVICES)) for (const crm of flags) for (const roi of flags) for (const promise of flags)
    for (const setup of [0, 750.5]) for (const discount of flags) for (const payment_schedule of ['full', 'installments']) for (const term of Object.keys(model.TERMS)) {
      if (key === 'landing_page' && !crm) continue; // no monthly work on its own; checked separately
      const services = crm ? [...new Set([key, 'crm'])] : [key];
      const tracked = services.includes('crm');
      const { fields: f, errors } = model.readFields({
        business_name: 'Combo Co', contact_name: 'Pat', email: 'p@example.com', lines: linesFor(services, '1234.56', setup), monthly_fee: '1,234.56', regular_setup_fee: setup, term, payment_schedule,
        roi_guarantee: roi, include_setup_promise: promise, setup_start_date: '2027-01-05', discount_on: discount, discount_percent: 25, discount_deadline: '2027-01-31',
        min_ad_budget: key === 'google_ads' ? '1500' : ''
      }, offer, now);
      assert.deepEqual(Object.keys(errors).sort(), [...(promise && !setup ? ['include_setup_promise'] : []), ...(roi && !tracked ? ['roi_guarantee'] : [])].sort());
      if (Object.keys(errors).length) continue;
      const doc = model.buildAgreement(f);
      const discounted = discount && setup > 0;
      assert.deepEqual(Object.keys(doc.variants), discounted ? ['offer', 'regular'] : ['regular']);
      assert.equal(doc.offer_deadline, discounted ? '2027-01-31' : null);
      for (const [name, v] of Object.entries(doc.variants)) {
        const text = JSON.stringify({ summary: v.summary, clauses: v.clauses });
        const [setupTable, monthlyTable] = v.clauses[1].blocks.filter((b) => b.t === 'price');
        const worth = (rows) => rows.reduce((n, r) => n + (r.price === 'Included' ? 0 : Math.round(Number(r.price.replace(/[^\d.]/g, '')) * 100)), 0);
        assert.deepEqual([worth(setupTable.rows), worth(monthlyTable.rows)], [setup * 100, 123456]);
        assert.ok(setupTable.rows.every((r) => r.items.length) && monthlyTable.rows.every((r) => r.items.length));
        assert.equal(setupTable.totals.at(-1).price, setup ? model.money(v.fees.setup_due_cents, 'USD') : 'No charge');
        assert.equal(setupTable.totals.length, name === 'offer' ? 3 : 1);
        const titles = v.clauses.map((c) => c.title);
        assert.deepEqual([v.fees.monthly_cents, v.fees.setup_due_cents], [123456, name === 'offer' ? 56288 : setup * 100]);
        assert.ok(text.includes(JSON.stringify(service.label).slice(1, -1)) && text.includes('$1,234.56 USD per month'));
        assert.equal(titles.includes('ROI Guarantee'), roi);
        assert.equal(titles.includes('Revenue Logging and Verification'), tracked || key === 'reporting');
        assert.equal(text.includes('7-day setup promise:'), promise);
        assert.equal(text.includes('minimum monthly Google advertising budget'), key === 'google_ads');
        assert.equal(text.includes('25% off'), name === 'offer');
        assert.equal(text.includes('There is no setup fee'), !setup);
        assert.equal(text.includes('three monthly installments'), payment_schedule === 'installments' && setup > 0);
        assert.equal(text.includes('installment 3 of 3'), payment_schedule === 'installments' && setup > 0);
        assert.doesNotMatch(text, /undefined|null|NaN|\[(term|minimum|client|agreement)|selected package|gross profit|money back/i);
      }
      checked++;
    }
  assert.ok(checked > 1500, String(checked));
});

test('service prices and totals stay in step', () => {
  assert.deepEqual(split(802, 5), ['161', '161', '160', '160', '160']);
  assert.deepEqual(split('100.01', 2), ['50.01', '50']);
  assert.deepEqual(split(0, 2), ['0', '0']);
  let form = { monthly_fee: '', regular_setup_fee: '', lines: [{ key: 'google_ads' }, { key: 'landing_page' }] };
  form = { ...form, ...setTotal(form, 'setup', '1,000', offers) };
  form = { ...form, ...setTotal(form, 'monthly', '900', offers) };
  assert.deepEqual(form.lines.map((l) => [l.setup, l.monthly]), [['500', '900'], ['500', undefined]]);
  // An untouched split is shared again when a service is added.
  form = setLines(form, [...form.lines, { key: 'crm' }], offers);
  assert.deepEqual(form.lines.map((l) => l.setup), ['334', '333', '333']);
  assert.deepEqual(form.lines.map((l) => l.monthly), ['450', undefined, '450']);
  // Prices set by hand change the total and survive later changes.
  form = { ...form, ...setPrice(form, 0, 'setup', '700') };
  assert.equal(form.regular_setup_fee, '1366');
  form = setLines(form, form.lines.slice(0, 2), offers);
  assert.deepEqual([form.regular_setup_fee, form.lines[0].setup, form.monthly_fee], ['1033', '700', '900']);
});

test('the server refuses an itemized price that does not add up', () => {
  const read = (patch) => model.readFields({ ...fields('lead_engine'), ...patch }, model.DEFAULT_OFFER, new Date('2026-12-18T17:00:00Z')).errors;
  assert.match(read({ monthly_fee: '901' }).monthly_fee, /add up to \$900 USD, not \$901 USD/);
  assert.match(read({ regular_setup_fee: '1,900' }).regular_setup_fee, /add up to \$800 USD, not \$1,900 USD/);
  assert.match(read({ lines: [{ key: 'landing_page', setup: '800' }], roi_guarantee: false }).monthly_fee, /None of the chosen services has monthly work/);
  assert.match(read({ lines: [{ name: 'Mystery work', setup: '800', monthly: '900' }], roi_guarantee: false }).services, /Describe what/);
  assert.ok(read({ lines: [{ setup: '800', monthly: '900' }], roi_guarantee: false }).services);
});

test('a service added by hand is listed once per price', () => {
  const tables = (setup, monthly) => {
    const { fields: f, errors } = model.readFields({ ...fields('lead_engine'), lines: [{ name: 'Truck wraps', detail: 'Design\nPrint files', setup, monthly }, { key: 'reporting', setup: '10', monthly: '20' }],
      roi_guarantee: false, regular_setup_fee: 10 + Number(setup), monthly_fee: 20 + Number(monthly) }, model.DEFAULT_OFFER, new Date('2026-12-18T17:00:00Z'));
    assert.deepEqual(errors, {});
    return model.buildAgreement(f).variants.regular.clauses[1].blocks.filter((b) => b.t === 'price').slice(0, 2).map((b) => b.rows.find((r) => r.name === 'Truck wraps'));
  };
  assert.deepEqual(tables('300', '50'), [{ name: 'Truck wraps', items: ['Design', 'Print files'], price: '$300 USD' }, { name: 'Truck wraps', items: ['Ongoing monthly work for this service'], price: '$50 USD' }]);
  assert.deepEqual(tables('0', '50'), [undefined, { name: 'Truck wraps', items: ['Design', 'Print files'], price: '$50 USD' }]);
  assert.deepEqual(tables('0', '0'), [{ name: 'Truck wraps', items: ['Design', 'Print files'], price: 'Included' }, undefined]);
});

test('package names appear only when the services match, and dates are checked', () => {
  const read = (patch) => model.readFields(fields('lead_engine', patch), model.DEFAULT_OFFER, new Date('2026-12-18T17:00:00Z'));
  assert.equal(read({ monthly_fee: '850' }).fields.package_key, 'lead_engine');
  const custom = read({ services: ['crm', 'google_ads'], package_key: 'lead_engine' }).fields;
  assert.equal(custom.package_key, 'custom');
  assert.equal(model.buildAgreement(custom).package.name, 'Marketing Services');
  assert.deepEqual(custom.services, ['google_ads', 'crm']);
  assert.ok(read({ lines: [{ key: 'made_up' }] }).errors.services);
  assert.deepEqual(read({ services: [], custom: [{ name: 'Truck wrap design', detail: 'Two mock-ups\nPrint files' }], roi_guarantee: false }).errors, {});
  assert.deepEqual([read({ regular_setup_fee: '', lines: linesFor(['crm'], 900, ''), roi_guarantee: false })].map((r) => [r.errors, r.fields.regular_setup_fee]), [[{}, 0]]);
  assert.ok(read({ regular_setup_fee: 'lots' }).errors.regular_setup_fee);
  assert.ok(read({ setup_start_date: '2026-12-01' }).errors.setup_start_date);
  assert.ok(read({ discount_on: true, discount_percent: 40, discount_deadline: '2026-12-17' }).errors.discount_deadline);
  assert.match(textOf(model.buildAgreement(read({}).fields)), /or on the day the Client has signed and made the setup payment/);
  assert.match(textOf(model.buildAgreement(read({ setup_start_date: '', include_setup_promise: true }).fields)), /Setup starts on the day the Client has signed and made the setup payment/);
  assert.match(textOf(model.buildAgreement(read({ min_ad_budget: '' }).fields)), /to be inserted after research/);
  assert.match(textOf(model.buildAgreement(read({ term: 'tbd' }).fields)), /Until the parties agree a term in writing, either party may end/);
});

test('emailing the signing link: create, resend, failures and non-production', async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  let status = 200;
  globalThis.fetch = (url, options) => {
    if (!String(url).startsWith('https://api.resend.com/')) return realFetch(url, options);
    sent.push(JSON.parse(options.body));
    return Promise.resolve(new Response(status === 200 ? '{"id":"1"}' : 'mailbox rejected', { status }));
  };
  const send = (patch, email = true) => call('contracts', { method: 'POST', body: { fields: fields('lead_engine', patch), email } });
  try {
    process.env.RESEND_API_KEY = 'test';
    const local = await send({ business_name: 'Local Mail Co' });
    assert.deepEqual([local.status, local.data.email.sent, sent.length], [200, false, 0]);

    process.env.VERCEL_ENV = 'production';
    assert.equal((await send({ business_name: 'Link Only Co' }, false)).data.email, undefined);
    assert.equal(sent.length, 0);
    const made = await send({ business_name: 'Smith & <Sons>', contact_name: 'Pat Smith' });
    assert.deepEqual(made.data.email, { sent: true, to: 'pat@example.com' });
    assert.equal(sent[0].to[0], 'pat@example.com');
    assert.match(made.data.url, /^https:\/\/www\.arvenogrowth\.com\/sign\/[\w-]{43}$/);
    assert.ok(sent[0].text.includes(made.data.url) && sent[0].html.includes(`href="${made.data.url}"`));
    assert.ok(!sent[0].html.includes('<Sons>') && sent[0].text.includes('Smith & <Sons>'));
    assert.equal((await open(tokenOf(made))).data.state, 'open');

    status = 422;
    const again = await call(`contracts/${made.data.id}/renew`, { method: 'POST', body: { email: true } });
    assert.equal(again.data.email.sent, false);
    assert.match(again.data.email.error, /422/);
    assert.equal((await open(tokenOf(made))).status, 404);
    assert.equal((await open(tokenOf(again))).status, 200);
    const { data } = await call(`contracts/${made.data.id}`);
    assert.equal(data.contract.client_email, 'pat@example.com');
    const types = data.events.map((e) => e.type);
    assert.ok(types.includes('link_emailed') && types.includes('link_email_failed'));
    assert.ok(!JSON.stringify(data).includes(tokenOf(again)));
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;
    delete process.env.VERCEL_ENV;
  }
});
