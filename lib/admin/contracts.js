import crypto from 'node:crypto';
import { one, query, tx } from './db.js';
import { HttpError, clientIp, sha256, userAgent } from './http.js';
import { getFile, getSettings } from './settings.js';
import {
  AGENCY, PACKAGES, SIGNERS, activeVariant, buildAgreement, canonicalJson, normalizeName, readFields
} from './contract-model.js';
import { easternDate, easternDateTime } from './dates.js';
import { readSignature } from './png.js';
import { sendTransactionalEmail } from '../transactional-email.js';

const LINK_DAYS = 7;
const SITE_ORIGIN = 'https://www.arvenogrowth.com';
const isId = (id) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '');
const dollars = (cents) => (cents / 100).toFixed(2);

export function addEvent(db, contractId, type, actor, { req, meta = {} } = {}) {
  return db.query(
    'insert into arveno_contract_events (contract_id, type, actor, ip, user_agent, meta_json) values ($1,$2,$3,$4,$5,$6::jsonb)',
    [contractId, type, actor, req ? clientIp(req) : null, req ? userAgent(req) : null, JSON.stringify(meta)]
  );
}

/* ---------- links ---------- */

function newToken() {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: sha256(token) };
}

/** Production links always use the public site. Local and preview links point at themselves, with a warning. */
function signingLink(req, token) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (process.env.VERCEL_ENV === 'production') return { url: `${SITE_ORIGIN}/sign/${token}`, warning: '' };
  const deployed = Boolean(process.env.VERCEL);
  return {
    url: `${deployed ? 'https' : 'http'}://${host}/sign/${token}`,
    warning: `This link points to a ${deployed ? 'preview deployment' : 'local test site'}. Do not send it to a client.`
  };
}

const linkResult = (req, row, token) => ({
  id: row.id,
  reference: row.reference,
  ...signingLink(req, token),
  expires_at: row.token_expires_at,
  expires_label: easternDateTime(row.token_expires_at)
});

/** Why a signing link cannot be emailed from here, or '' when it can. */
export function emailProblem() {
  if (!process.env.RESEND_API_KEY) return 'Email is not connected yet (RESEND_API_KEY).';
  return process.env.VERCEL_ENV === 'production' ? '' : 'Signing links are only emailed from the live site.';
}

/** The agreement already exists, so a failed email is reported next to a link that can still be copied. */
async function emailLink(req, row, link) {
  const { client, signer } = row.snapshot_json;
  const to = client.email;
  try {
    const problem = emailProblem();
    if (problem) throw new Error(problem);
    const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const before = [`Hi ${client.contact_name},`, `The agreement between ${client.business_name} and ${AGENCY.name} is ready for you to read and sign.`];
    const after = [
      `The link works until ${link.expires_label}. After you sign, you can download your signed copy from the same page.`,
      `Questions? Reply to this email or call ${AGENCY.phone}.`,
      `${signer.name}\n${AGENCY.name}`
    ];
    const html = (list) => list.map((text) => `<p>${esc(text).replace(/\n/g, '<br>')}</p>`).join('');
    await sendTransactionalEmail({
      to,
      subject: `Your ${AGENCY.name} agreement is ready to sign`,
      text: [...before, `Read and sign: ${link.url}`, ...after].join('\n\n'),
      html: `<div style="font:16px/1.55 Arial,sans-serif;color:#0F172A;max-width:560px">${html(before)}<p style="margin:26px 0"><a href="${esc(link.url)}" style="display:inline-block;padding:13px 22px;border-radius:8px;background:#0F59F5;color:#ffffff;font-weight:bold;text-decoration:none">Read and sign the agreement</a></p>${html(after)}</div>`
    });
  } catch (error) {
    console.error('[link-email] failed for', row.reference, error.message);
    await addEvent({ query }, row.id, 'link_email_failed', 'system', { meta: { to, errors: [error.message.slice(0, 200)] } }).catch(() => {});
    return { sent: false, to, error: error.message.slice(0, 200) };
  }
  await addEvent({ query }, row.id, 'link_emailed', 'admin', { req, meta: { to } }).catch(() => {});
  return { sent: true, to };
}

async function issue(req, row, token, email) {
  const link = linkResult(req, row, token);
  return email ? { ...link, email: await emailLink(req, row, link) } : link;
}

/* ---------- reading ---------- */

export const expireOldLinks = () => query(
  "update arveno_contracts set status = 'expired' where status in ('sent','viewed') and token_expires_at <= now()"
);

const LIST_COLUMNS = `k.id, k.client_id, k.reference, k.package_key, k.status, k.currency, k.monthly_fee, k.regular_setup_fee,
  k.setup_discount_percent, k.setup_fee_due, k.term, k.token_expires_at, k.link_revoked_at, k.sent_at, k.first_viewed_at,
  k.signed_at, k.drive_folder_id, k.drive_link, k.drive_doc_link, k.drive_status, k.email_status, k.created_at, k.updated_at,
  k.snapshot_json->'client'->>'email' as client_email,
  coalesce(c.business_name, nullif(k.fields_json->>'business_name', ''), 'Untitled draft') as business_name`;

function present(row) {
  return {
    ...row,
    package_name: PACKAGES[row.package_key]?.name || 'Custom',
    monthly_fee: Number(row.monthly_fee),
    regular_setup_fee: Number(row.regular_setup_fee),
    setup_fee_due: Number(row.setup_fee_due),
    setup_discount_percent: Number(row.setup_discount_percent)
  };
}

export async function listContracts(clientId = null) {
  await expireOldLinks();
  const rows = await query(
    `select ${LIST_COLUMNS} from arveno_contracts k left join arveno_clients c on c.id = k.client_id
     where $1::uuid is null or k.client_id = $1::uuid order by k.created_at desc`, [clientId]
  );
  return rows.map(present);
}

export async function contractRow(id) {
  const row = isId(id) && await one('select * from arveno_contracts where id = $1', [id]);
  if (!row) throw new HttpError(404, 'That agreement was not found.');
  return row;
}

export async function getContract(id) {
  await contractRow(id);
  await expireOldLinks();
  const row = await one(`select ${LIST_COLUMNS}, k.fields_json, k.snapshot_json, k.snapshot_sha256, k.signed_variant,
    k.signer_typed_name, k.signer_typed_business, k.pdf_sha256
    from arveno_contracts k left join arveno_clients c on c.id = k.client_id where k.id = $1`, [id]);
  const events = await query(
    'select type, actor, ip, meta_json, created_at from arveno_contract_events where contract_id = $1 order by created_at, id', [id]
  );
  const { snapshot_json: snapshot, ...contract } = present(row);
  return { contract, agreement: snapshot ? agreementView(snapshot, row.signed_variant) : null, events };
}

/** The single version of a frozen agreement that should be shown, signed or printed. */
export function agreementView(snapshot, variant) {
  const { variants, ...rest } = snapshot;
  const key = variant || activeVariant(snapshot);
  return { ...rest, variant: key, ...variants[key] };
}

/* ---------- drafting and creating ---------- */

export async function preview(input) {
  const { offer } = await getSettings();
  const { fields, errors } = readFields(input, offer);
  return { agreement: agreementView(buildAgreement(fields)), errors };
}

async function nextReference(t) {
  const year = easternDate().slice(0, 4);
  const [{ n }] = await t.query(
    `insert into arveno_settings (key, value_json) values ($1, '1'::jsonb)
     on conflict (key) do update set value_json = to_jsonb((arveno_settings.value_json #>> '{}')::int + 1)
     returning (value_json #>> '{}')::int as n`, [`reference_${year}`]
  );
  return `AG-${year}-${String(n).padStart(4, '0')}`;
}

async function linkClient(t, f) {
  let [client] = f.client_id ? await t.query('select id from arveno_clients where id = $1', [f.client_id]) : [];
  if (!client) {
    [client] = await t.query(
      `select id from arveno_clients where lower(regexp_replace(trim(business_name), '\\s+', ' ', 'g')) = $1 order by created_at limit 1`,
      [normalizeName(f.business_name)]
    );
  }
  const values = [f.contact_name, f.contact_title, f.email, f.phone, f.client_address];
  if (client) {
    // Fill gaps only. The tracker's own details win over what was typed for one agreement.
    await t.query(`update arveno_clients set contact_name = coalesce(nullif(contact_name,''),$1), contact_title = coalesce(nullif(contact_title,''),$2),
      email = coalesce(nullif(email,''),$3), phone = coalesce(nullif(phone,''),$4), client_address = coalesce(nullif(client_address,''),$5),
      status = case when status = 'lead' then 'contract_sent' else status end, updated_at = now() where id = $6`, [...values, client.id]);
    return client.id;
  }
  const [created] = await t.query(`insert into arveno_clients (contact_name, contact_title, email, phone, client_address, business_name, status)
    values ($1,$2,$3,$4,$5,$6,'contract_sent') returning id`, [...values, f.business_name]);
  return created.id;
}

/** Column values shared by drafts and created agreements. */
function columns(f, feesNow) {
  return {
    package_key: f.package_key,
    currency: f.currency,
    monthly_fee: f.monthly_fee || 0,
    regular_setup_fee: f.regular_setup_fee || 0,
    setup_discount_percent: feesNow.discount_percent,
    setup_fee_due: dollars(feesNow.setup_due_cents),
    setup_payment_schedule: f.payment_schedule,
    term: f.term,
    min_ad_budget: f.ad_budget_tbd ? 'After research' : f.min_ad_budget,
    agreement_date: f.agreement_date,
    setup_start_date: f.setup_start_date,
    include_setup_promise: f.include_setup_promise,
    roi_guarantee: f.roi_guarantee,
    signer_key: f.signer_key,
    fields_json: JSON.stringify(f)
  };
}

const JSONB = new Set(['fields_json', 'snapshot_json']);
const placeholder = (key, i) => `$${i + 1}${JSONB.has(key) ? '::jsonb' : ''}`;

async function upsert(t, id, values) {
  const keys = Object.keys(values);
  const params = Object.values(values);
  const [row] = id
    ? await t.query(`update arveno_contracts set ${keys.map((k, i) => `${k} = ${placeholder(k, i)}`).join(', ')}, updated_at = now()
        where id = $${keys.length + 1} and status = 'draft' returning *`, [...params, id])
    : await t.query(`insert into arveno_contracts (${keys.join(', ')}) values (${keys.map(placeholder).join(', ')}) returning *`, params);
  if (!row) throw new HttpError(409, 'That draft was already created or removed. Refresh the page.');
  return row;
}

export async function saveDraft(input, id = null) {
  const { offer } = await getSettings();
  const { fields } = readFields(input, offer);
  const feesNow = agreementView(buildAgreement(fields)).fees;
  if (id && !isId(id)) throw new HttpError(404, 'That draft was not found.');
  return tx(async (t) => {
    const [client] = fields.client_id ? await t.query('select id from arveno_clients where id = $1', [fields.client_id]) : [];
    const values = { client_id: client?.id || null, ...columns(fields, feesNow) };
    if (!id) values.reference = await nextReference(t);
    const row = await upsert(t, id, values);
    return { id: row.id, reference: row.reference };
  });
}

/** Create: validate, freeze, sign for Arveno, and issue the 7-day link. */
export async function createAgreement(req, input, draftId = null, email = false) {
  const settings = await getSettings();
  const { fields, errors } = readFields(input, settings.offer);
  if (Object.keys(errors).length) throw new HttpError(400, 'Some details still need attention.', { errors });
  if (draftId && !isId(draftId)) throw new HttpError(404, 'That draft was not found.');
  const { token, hash } = newToken();
  const image = await getFile(settings.signatures[fields.signer_key]);

  const row = await tx(async (t) => {
    const clientId = await linkClient(t, fields);
    const [draft] = draftId ? await t.query('select reference from arveno_contracts where id = $1', [draftId]) : [];
    const reference = draft?.reference || await nextReference(t);
    const snapshot = buildAgreement(fields, {
      reference,
      signer: {
        key: fields.signer_key,
        ...SIGNERS[fields.signer_key],
        signed_at: new Date().toISOString(),
        signature_file_id: image?.id || null,
        signature_sha256: image?.sha256 || null
      }
    });
    const created = await upsert(t, draftId, {
      ...columns({ ...fields, client_id: clientId }, agreementView(snapshot).fees),
      client_id: clientId,
      reference,
      status: 'sent',
      snapshot_json: JSON.stringify(snapshot),
      snapshot_sha256: sha256(canonicalJson(snapshot)),
      token_hash: hash,
      token_expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString(),
      sent_at: new Date().toISOString()
    });
    await addEvent(t, created.id, 'created', 'admin', { req, meta: { reference, arveno_signer: snapshot.signer.name } });
    return created;
  });
  return issue(req, row, token, email);
}

export async function duplicate(id) {
  const row = await contractRow(id);
  const fields = { ...row.fields_json, client_id: row.client_id, agreement_date: easternDate(), setup_start_date: '' };
  return saveDraft(fields);
}

export async function renewLink(req, id, email = false) {
  await contractRow(id);
  const { token, hash } = newToken();
  const row = await tx(async (t) => {
    const [updated] = await t.query(
      `update arveno_contracts set token_hash = $1, token_expires_at = now() + make_interval(days => ${LINK_DAYS}), link_revoked_at = null,
         status = 'sent', sent_at = now(), updated_at = now()
       where id = $2 and status in ('sent','viewed','expired','revoked') returning *`, [hash, id]
    );
    if (!updated) throw new HttpError(409, 'Only an unsigned agreement can get a new link.');
    await addEvent(t, id, 'link_renewed', 'admin', { req });
    return updated;
  });
  return issue(req, row, token, email);
}

export async function revokeLink(req, id) {
  await contractRow(id);
  await tx(async (t) => {
    // Revoking a signed agreement only closes the client's download link. It stays signed.
    const rows = await t.query(
      `update arveno_contracts set link_revoked_at = now(), updated_at = now(), status = case when status = 'signed' then status else 'revoked' end
       where id = $1 and status in ('sent','viewed','expired','signed') and link_revoked_at is null returning id`, [id]
    );
    if (!rows.length) throw new HttpError(409, 'There is no active link to revoke.');
    await addEvent(t, id, 'link_revoked', 'admin', { req });
  });
}

export async function voidContract(req, id) {
  await contractRow(id);
  await tx(async (t) => {
    const rows = await t.query(
      "update arveno_contracts set status = 'void', updated_at = now() where id = $1 and status in ('draft','sent','viewed') returning id", [id]
    );
    if (!rows.length) throw new HttpError(409, 'Only a draft or an unsigned, sent agreement can be voided.');
    await addEvent(t, id, 'voided', 'admin', { req });
  });
}

/* ---------- client signing ---------- */

const GONE = {
  expired: 'This signing link has expired. Please ask Arveno Growth to send you a new one.',
  closed: 'This signing link is no longer active. Please contact Arveno Growth.'
};

export async function contractByToken(token) {
  const row = /^[A-Za-z0-9_-]{43}$/.test(token || '')
    ? await one('select * from arveno_contracts where token_hash = $1', [sha256(token)]) : null;
  if (!row) throw new HttpError(404, 'We could not find this agreement. Check the link or contact Arveno Growth.');
  if (row.link_revoked_at || ['revoked', 'void'].includes(row.status)) throw new HttpError(410, GONE.closed, { state: 'closed' });
  if (row.status !== 'signed' && (row.status === 'expired' || new Date(row.token_expires_at) <= new Date())) {
    await expireOldLinks();
    throw new HttpError(410, GONE.expired, { state: 'expired' });
  }
  return row;
}

export async function openForClient(req, token) {
  const row = await contractByToken(token);
  if (row.status === 'sent') {
    const [first] = await query(
      `update arveno_contracts set status = 'viewed', first_viewed_at = coalesce(first_viewed_at, now()), updated_at = now()
       where id = $1 and status = 'sent' returning id`, [row.id]
    );
    if (first) await addEvent({ query }, row.id, 'viewed', 'client', { req });
  }
  const image = await getFile(row.snapshot_json.signer.signature_file_id);
  const agreement = agreementView(row.snapshot_json, row.signed_variant);
  const { signature_file_id: _file, ...signer } = agreement.signer;
  return {
    state: row.status === 'signed' ? 'signed' : 'open',
    agreement: { ...agreement, signer },
    agency_signature: image ? `data:image/png;base64,${Buffer.from(image.bytes).toString('base64')}` : null,
    today: easternDate(),
    expires_label: easternDateTime(row.token_expires_at),
    signed_label: row.signed_at ? easternDateTime(row.signed_at) : null
  };
}

export async function signByClient(req, token, input) {
  const row = await contractByToken(token);
  if (row.status === 'signed') throw new HttpError(409, 'This agreement has already been signed.', { state: 'signed' });
  const snapshot = row.snapshot_json;
  if (sha256(canonicalJson(snapshot)) !== row.snapshot_sha256) {
    console.error('[sign] snapshot hash mismatch for', row.reference);
    throw new HttpError(409, 'This agreement could not be verified. Please contact Arveno Growth.');
  }

  const name = String(input.typed_name ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const business = String(input.typed_business ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  const signature = readSignature(input.signature);
  if (name.length < 2) throw new HttpError(400, 'Type your full name.', { field: 'typed_name' });
  if (normalizeName(business) !== normalizeName(snapshot.client.business_name)) {
    throw new HttpError(400, `Type the business name exactly as it appears in the agreement: ${snapshot.client.business_name}`, { field: 'typed_business' });
  }
  if (input.consent !== true) throw new HttpError(400, 'Confirm that you agree to use electronic signatures.', { field: 'consent' });

  // The client must have been reading the version that applies at this moment.
  const variant = activeVariant(snapshot);
  if (input.variant !== variant) {
    throw new HttpError(409, 'The setup offer has ended, so the setup fee in this agreement has changed. Please review the updated agreement and sign again.', { state: 'reload' });
  }
  const { fees } = snapshot.variants[variant];

  await tx(async (t) => {
    const [signed] = await t.query(
      `update arveno_contracts set status = 'signed', signed_at = now(), signed_variant = $1, setup_fee_due = $2, setup_discount_percent = $3,
         signer_typed_name = $4, signer_typed_business = $5, signer_signature_png = $6, signer_ip = $7, signer_user_agent = $8, updated_at = now()
       where id = $9 and status in ('sent','viewed') and token_hash = $10 and token_expires_at > now() and link_revoked_at is null
       returning id, client_id`,
      [variant, dollars(fees.setup_due_cents), fees.discount_percent, name, business, signature, clientIp(req), userAgent(req), row.id, sha256(token)]
    );
    if (!signed) throw new HttpError(409, 'This agreement has already been signed or its link has changed. Refresh the page.', { state: 'reload' });
    if (snapshot.offer_deadline && variant === 'regular') {
      await addEvent(t, row.id, 'offer_expired', 'system', { meta: { deadline: snapshot.offer_deadline, setup_fee_due: dollars(fees.setup_due_cents) } });
    }
    await addEvent(t, row.id, 'signed', 'client', { req, meta: { name, business } });
    await t.query("update arveno_clients set status = 'active', updated_at = now() where id = $1", [signed.client_id]);
  });
  return row.id;
}

/* ---------- dashboard ---------- */

export async function dashboard() {
  await expireOldLinks();
  const [clients] = await query(`select count(*) filter (where status = 'active')::int as active,
    count(*) filter (where status = 'lead')::int as leads from arveno_clients`);
  const [counts] = await query(`select count(*) filter (where status in ('sent','viewed'))::int as awaiting,
    count(*) filter (where status = 'signed')::int as signed,
    count(*) filter (where status in ('expired','revoked'))::int as closed_links,
    count(*) filter (where status = 'signed' and date_trunc('month', signed_at at time zone 'America/Toronto')
      = date_trunc('month', now() at time zone 'America/Toronto'))::int as signed_this_month from arveno_contracts`);
  // USD and CAD are never added together.
  const totals = await query(`select k.currency, coalesce(sum(k.monthly_fee) filter (where c.status = 'active'), 0) as mrr,
    sum(k.setup_fee_due) as setup from arveno_contracts k join arveno_clients c on c.id = k.client_id
    where k.status = 'signed' group by k.currency order by k.currency desc`);
  const alerts = await query(`select k.id, k.reference, c.business_name, k.drive_status, k.email_status, k.pdf_sha256, k.token_expires_at,
      case when k.status = 'signed' then 'filing' else 'expiring' end as kind
    from arveno_contracts k join arveno_clients c on c.id = k.client_id
    where (k.status = 'signed' and (k.pdf_sha256 is null or k.drive_status is null or k.drive_status in ('failed','partial') or k.email_status = 'failed'))
       or (k.status in ('sent','viewed') and k.token_expires_at < now() + interval '48 hours')
    order by k.updated_at desc limit 50`);
  const activity = await query(`select e.type, e.actor, e.created_at, e.contract_id, k.reference, c.business_name
    from arveno_contract_events e join arveno_contracts k on k.id = e.contract_id left join arveno_clients c on c.id = k.client_id
    order by e.created_at desc limit 15`);
  return {
    counts: { ...clients, ...counts },
    totals: totals.map((t) => ({ currency: t.currency, mrr: Number(t.mrr), setup: Number(t.setup) })),
    alerts, activity
  };
}

