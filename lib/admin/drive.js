// Files a signed agreement in Google Drive:  Contracts/<Client>/<PDF + Google Doc copy>
import crypto from 'node:crypto';
import { GoogleAuth, OAuth2Client } from 'google-auth-library';
import { easternDate, longDate } from './dates.js';
import { auditRows } from './pdf.js';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const GOOGLE_DOC = 'application/vnd.google-apps.document';
const UNFILED = '_Unfiled (upload errors)';

export const rootFolderId = () => process.env.GOOGLE_DRIVE_CONTRACTS_FOLDER_ID || '';

/** OAuth wins when both are set: it is the fallback for service accounts that hit the storage-quota error. */
export function driveMode(env = process.env) {
  if (!env.GOOGLE_DRIVE_CONTRACTS_FOLDER_ID) return null;
  if (env.GOOGLE_OAUTH_CLIENT_ID && env.GOOGLE_OAUTH_CLIENT_SECRET && env.GOOGLE_OAUTH_REFRESH_TOKEN) return 'oauth';
  return env.GOOGLE_SERVICE_ACCOUNT_JSON ? 'service_account' : null;
}

async function accessToken() {
  if (driveMode() === 'oauth') {
    const client = new OAuth2Client(process.env.GOOGLE_OAUTH_CLIENT_ID, process.env.GOOGLE_OAUTH_CLIENT_SECRET);
    client.setCredentials({ refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN });
    return (await client.getAccessToken()).token;
  }
  let raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON.trim();
  if (!raw.startsWith('{')) raw = Buffer.from(raw, 'base64').toString('utf8');
  let credentials;
  try { credentials = JSON.parse(raw); } catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON or base64.'); }
  const auth = new GoogleAuth({ credentials, scopes: ['https://www.googleapis.com/auth/drive'] });
  return auth.getAccessToken();
}

/** Thin Drive client. `signal` bounds the whole filing so it cannot hold up the signing response. */
export async function connectDrive(signal) {
  const token = await accessToken();
  const call = async (url, params, init = {}) => {
    const query = new URLSearchParams({ supportsAllDrives: 'true', ...params });
    const response = await fetch(`${url}?${query}`, {
      ...init, signal, headers: { Authorization: `Bearer ${token}`, ...init.headers }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(`Google Drive: ${body.error?.message || `HTTP ${response.status}`}`.slice(0, 300));
      error.status = response.status;
      throw error;
    }
    return body;
  };
  const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const fields = 'id,name,webViewLink,parents,trashed';
  return {
    get: (id) => call(`${API}/${encodeURIComponent(id)}`, { fields }),
    list: async (q) => (await call(API, {
      q: `${q} and trashed = false`, fields: `files(${fields})`, orderBy: 'createdTime', pageSize: '20', includeItemsFromAllDrives: 'true'
    })).files || [],
    createFolder: (name, parent) => call(API, { fields }, json('POST', { name, mimeType: FOLDER, parents: [parent] })),
    move: (id, from, to) => call(`${API}/${encodeURIComponent(id)}`, { fields, addParents: to, removeParents: from }, json('PATCH', {})),
    upload: (metadata, mime, bytes) => {
      const edge = `arveno-${crypto.randomUUID()}`;
      const body = Buffer.concat([
        Buffer.from(`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${edge}\r\nContent-Type: ${mime}\r\n\r\n`),
        Buffer.from(bytes),
        Buffer.from(`\r\n--${edge}--`)
      ]);
      return call(UPLOAD, { uploadType: 'multipart', fields }, {
        method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body
      });
    }
  };
}

/* ---------- names ---------- */

export const safeName = (value) => String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/[/\\:*?"<>|]/g, '-')
  .replace(/\s+/g, ' ').trim().slice(0, 120) || 'Client';

export function agreementName({ signedAt, business, packageName, reference = '' }) {
  return `${easternDate(signedAt)} - ${safeName(business)} - ${safeName(packageName)} - Signed Agreement${reference ? ` (${reference})` : ''}`;
}

const quote = (value) => `'${String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/* ---------- filing ---------- */

async function usableFolder(drive, id) {
  if (!id) return null;
  try {
    const folder = await drive.get(id);
    return folder.trashed ? null : folder;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function findOrCreateFolder(drive, name, root) {
  const [found] = await drive.list(`name = ${quote(name)} and mimeType = '${FOLDER}' and ${quote(root)} in parents`);
  return found || drive.createFolder(name, root);
}

/**
 * Safe to repeat: each file is tagged with the contract id, so a retry finds what already
 * exists and adds only what is missing. Returns whatever was achieved plus any errors.
 */
export async function fileAgreement(drive, { contract, agreement, client, pdfBytes, docHtml }) {
  const root = rootFolderId();
  const out = { clientFolderId: null, folderId: null, pdf: null, doc: null, errors: [] };
  const business = agreement.client.business_name;
  try {
    const saved = await usableFolder(drive, client.drive_folder_id);
    out.clientFolderId = (saved || await findOrCreateFolder(drive, safeName(business), root)).id;
    out.folderId = out.clientFolderId;
  } catch (error) {
    out.errors.push(error.message);
    try {
      out.folderId = (await findOrCreateFolder(drive, UNFILED, root)).id;
    } catch (second) {
      out.errors.push(second.message);
      return out;
    }
  }

  const naming = { signedAt: contract.signed_at, business, packageName: agreement.package.name };
  const place = async (kind, suffix, upload) => {
    const tagged = (key, value) => `appProperties has { key='${key}' and value=${quote(value)} }`;
    const [file] = await drive.list(`${tagged('arvenoContract', contract.id)} and ${tagged('arvenoKind', kind)}`);
    if (file) {
      const from = file.parents || [];
      const misplaced = out.clientFolderId && !from.includes(out.clientFolderId);
      return misplaced ? drive.move(file.id, from.join(','), out.clientFolderId) : file;
    }
    let name = `${agreementName(naming)}${suffix}`;
    const taken = await drive.list(`name = ${quote(name)} and ${quote(out.folderId)} in parents`);
    if (taken.length) name = `${agreementName({ ...naming, reference: contract.reference })}${suffix}`;
    return upload({ name, parents: [out.folderId], appProperties: { arvenoContract: contract.id, arvenoKind: kind } });
  };
  const attempt = async (key, work) => {
    try { out[key] = await work(); } catch (error) { out.errors.push(error.message); }
  };
  await attempt('pdf', () => place('pdf', '.pdf',
    (meta) => drive.upload({ ...meta, mimeType: 'application/pdf' }, 'application/pdf', pdfBytes)));
  await attempt('doc', () => place('doc', ' (Google Doc)',
    (meta) => drive.upload({ ...meta, mimeType: GOOGLE_DOC }, 'text/html; charset=UTF-8', Buffer.from(docHtml))));
  return out;
}

/* ---------- Google Doc copy ---------- */

const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rich = (text) => esc(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function blocksHtml(blocks) {
  let html = '';
  let open = '';
  const close = () => { if (open) html += `</${open}>`; open = ''; };
  for (const block of blocks) {
    if (block.t === 'price') {
      close();
      const row = (left, right, strong) => `<tr><td>${left}</td><td align="right">${strong ? `<b>${esc(right)}</b>` : esc(right)}</td></tr>`;
      html += `<table border="1" cellpadding="6" style="border-collapse:collapse;width:100%">${block.rows.map((r) => row(`<b>${esc(r.name)}</b>${r.items.map((item) => `<br>- ${esc(item)}`).join('')}`, r.price)).join('')}${block.totals.map((r) => row(`<b>${esc(r.label)}</b>`, r.price, true)).join('')}</table>`;
      continue;
    }
    const list = { li: 'ul', n: 'ol' }[block.t] || '';
    if (list !== open) { close(); if (list) html += `<${list}>`; open = list; }
    if (list) html += `<li>${rich(block.text)}</li>`;
    else html += block.t === 'h' ? `<h3>${rich(block.text)}</h3>` : `<p>${rich(block.text)}</p>`;
  }
  close();
  return html;
}

export function buildDocHtml({ contract, agreement, agencySignature, events, generatedAt, pdfSha256 }) {
  const rows = (list) => `<table border="1" cellpadding="6" style="border-collapse:collapse;width:100%">${list.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>`;
  const image = (bytes) => `<p><img src="data:image/png;base64,${Buffer.from(bytes).toString('base64')}" width="220"></p>`;
  const day = (when) => longDate(easternDate(when));
  const { agency, client, signer } = agreement;
  const contact = [client.contact_name, client.email, client.phone].filter(Boolean).join('   ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(contract.reference)}</title></head><body style="font-family:Inter,Arial,sans-serif;font-size:10.5pt">
<p><b>Copy for reference. The signed PDF is the official record.</b><br>PDF SHA-256: ${esc(pdfSha256)}</p>
<h1>${esc(agreement.title)}</h1>
<p>${esc(agency.name)}   ${esc(agency.email)}   ${esc(agency.phone)}<br>${esc(contract.reference)}</p>
<p>${esc(agency.legalName)}, operating as ${esc(agency.name)}, and ${esc(client.business_name)}<br>Client contact: ${esc(contact)}</p>
${rows(agreement.summary.map((r) => [r.label, r.value]))}
${agreement.clauses.map((c) => `<h2>${c.n}. ${esc(c.title)}</h2>${blocksHtml(c.blocks)}`).join('\n')}
<p>The parties agree to the terms above and have signed electronically.</p>
<p><b>${esc(agency.name)}</b></p>${agencySignature ? image(agencySignature) : `<p style="font-family:'Dancing Script',cursive;font-size:24pt">${esc(signer.name)}</p>`}
<p>${esc(signer.name)}<br>${esc(signer.title)}<br>${day(signer.signed_at)}</p>
<p><b>The Client: ${esc(client.business_name)}</b></p>${image(contract.signer_signature_png)}
<p>${esc(contract.signer_typed_name)}<br>${esc(contract.signer_typed_business)}<br>${day(contract.signed_at)}</p>
<h1>Audit certificate</h1>
<p>Recorded automatically by the Arveno Growth agreement portal when this agreement was created, opened and signed.</p>
${rows(auditRows({ contract, agreement, events, generatedAt }))}
</body></html>`;
}
