// Everything that happens after a signature is saved. Nothing here may undo or block signing:
// each step records its own failure, and the admin page can retry.
import brand from '../../src/brand-config.json' with { type: 'json' };
import { one, query, tx } from './db.js';
import { HttpError, sha256 } from './http.js';
import { addEvent, agreementView, contractRow } from './contracts.js';
import { getFile } from './settings.js';
import { buildPdf } from './pdf.js';
import { agreementName, buildDocHtml, connectDrive, driveMode, fileAgreement } from './drive.js';
import { sendTransactionalEmail } from '../transactional-email.js';
import { easternDateTime } from './dates.js';

const db = { query };
const DRIVE_BUDGET_MS = 14_000;
const LEASE_WAIT_MS = 8_000;

/** Drive cannot search and create atomically, so filings take turns across all server instances. */
async function withDriveLease(work, waitMs) {
  const holder = crypto.randomUUID();
  const giveUp = Date.now() + waitMs;
  const take = () => one(`insert into arveno_leases (name, holder, expires_at) values ('drive', $1, now() + interval '60 seconds')
    on conflict (name) do update set holder = excluded.holder, expires_at = excluded.expires_at
    where arveno_leases.expires_at < now() returning holder`, [holder]);
  while (!await take()) {
    if (Date.now() >= giveUp) throw new HttpError(409, 'Another agreement is being filed in Drive. Try again in a minute.');
    await new Promise((done) => setTimeout(done, 250));
  }
  try {
    return await work();
  } finally {
    await query("delete from arveno_leases where name = 'drive' and holder = $1", [holder])
      .catch((error) => console.error('[drive] lease release failed:', error.message));
  }
}

async function material(id) {
  const contract = await contractRow(id);
  if (contract.status !== 'signed') throw new HttpError(409, 'This agreement has not been signed yet.');
  const agreement = agreementView(contract.snapshot_json, contract.signed_variant);
  const image = await getFile(agreement.signer.signature_file_id);
  const events = await query('select type, created_at from arveno_contract_events where contract_id = $1 order by created_at', [id]);
  return { contract, agreement, agencySignature: image ? Buffer.from(image.bytes) : null, events };
}

/** The stored PDF, built once. A failed first build is repaired by the next download. */
export async function signedPdf(id) {
  const find = () => one("select bytes, sha256, created_at from arveno_files where contract_id = $1 and kind = 'signed_pdf'", [id]);
  const parts = await material(id);
  let file = await find();
  if (!file) {
    const bytes = await buildPdf(parts);
    const hash = sha256(bytes);
    await tx(async (t) => {
      const [saved] = await t.query(
        `insert into arveno_files (contract_id, kind, mime, bytes, sha256) values ($1, 'signed_pdf', 'application/pdf', $2, $3)
         on conflict (contract_id) where kind = 'signed_pdf' do nothing returning id`, [id, bytes, hash]
      );
      if (!saved) return; // another request stored it first
      await t.query('update arveno_contracts set pdf_sha256 = $1 where id = $2', [hash, id]);
      await addEvent(t, id, 'pdf_generated', 'system', { meta: { sha256: hash } });
    });
    file = await find();
  }
  const { contract, agreement } = parts;
  const name = agreementName({ signedAt: contract.signed_at, business: agreement.client.business_name, packageName: agreement.package.name });
  return { bytes: Buffer.from(file.bytes), sha256: file.sha256, createdAt: file.created_at, filename: `${name}.pdf` };
}

export async function fileInDrive(id, connect = connectDrive, waitMs = LEASE_WAIT_MS) {
  if (!driveMode()) {
    await material(id); // only signed agreements
    await query("update arveno_contracts set drive_status = 'not_configured', updated_at = now() where id = $1", [id]);
    return { status: 'not_configured', errors: [] };
  }
  return withDriveLease(() => fileNow(id, connect), waitMs);
}

async function fileNow(id, connect) {
  const parts = await material(id);
  const { contract } = parts;
  let result;
  try {
    const pdf = await signedPdf(id);
    const client = await one('select id, drive_folder_id from arveno_clients where id = $1', [contract.client_id]);
    const docHtml = buildDocHtml({ ...parts, generatedAt: pdf.createdAt, pdfSha256: pdf.sha256 });
    const drive = await connect(AbortSignal.timeout(DRIVE_BUDGET_MS));
    result = await fileAgreement(drive, { ...parts, client, pdfBytes: pdf.bytes, docHtml });
  } catch (error) {
    result = { errors: [error.message] };
  }
  const pdfId = result.pdf?.id || contract.drive_file_id;
  const docId = result.doc?.id || contract.drive_doc_id;
  const complete = result.pdf && result.doc && result.clientFolderId && !result.errors.length;
  const status = complete ? 'uploaded' : pdfId ? 'partial' : 'failed';
  await tx(async (t) => {
    await t.query(`update arveno_contracts set drive_status = $1, drive_folder_id = coalesce($2, drive_folder_id), drive_file_id = $3,
      drive_link = coalesce($4, drive_link), drive_doc_id = $5, drive_doc_link = coalesce($6, drive_doc_link), updated_at = now() where id = $7`,
    [status, result.folderId || null, pdfId || null, result.pdf?.webViewLink || null, docId || null, result.doc?.webViewLink || null, id]);
    if (result.clientFolderId) await t.query('update arveno_clients set drive_folder_id = $1 where id = $2', [result.clientFolderId, contract.client_id]);
    if (result.pdf && result.pdf.id !== contract.drive_file_id) await addEvent(t, id, 'drive_uploaded', 'system');
    if (result.doc && result.doc.id !== contract.drive_doc_id) await addEvent(t, id, 'drive_doc_created', 'system');
    if (result.errors.length) await addEvent(t, id, 'drive_failed', 'system', { meta: { errors: result.errors } });
  });
  return { status, errors: result.errors };
}

async function notify(id) {
  const { contract, agreement } = await material(id);
  const links = [
    ['Open the admin portal', `${brand.siteOrigin}/admin`],
    ['Signed PDF in Drive', contract.drive_link],
    ['Google Doc copy', contract.drive_doc_link]
  ].filter(([, url]) => url);
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const line = `${agreement.client.business_name} signed the ${agreement.package.name} agreement (${contract.reference}) on ${easternDateTime(contract.signed_at)}.`;
  const result = await sendTransactionalEmail({
    to: process.env.MAIL_TO || brand.contactEmail,
    subject: `Signed: ${agreement.client.business_name} - ${agreement.package.name}`,
    text: [line, ...links.map(([label, url]) => `${label}: ${url}`)].join('\n\n'),
    html: `<p>${esc(line)}</p>${links.map(([label, url]) => `<p><a href="${esc(url)}">${esc(label)}</a></p>`).join('')}`
  });
  await query('update arveno_contracts set email_status = $1 where id = $2', [result.sent ? 'sent' : 'not_configured', id]);
  if (result.sent) await addEvent(db, id, 'email_sent', 'system');
}

export async function afterSigning(id) {
  const step = async (name, work, onError) => {
    try { await work(); } catch (error) {
      console.error(`[after-signing] ${name} failed:`, error.message);
      await onError?.(error).catch(() => {});
    }
  };
  await step('pdf', () => signedPdf(id));
  await step('drive', () => fileInDrive(id));
  await step('email', () => notify(id), async (error) => {
    await query("update arveno_contracts set email_status = 'failed' where id = $1", [id]);
    await addEvent(db, id, 'email_failed', 'system', { meta: { error: error.message.slice(0, 200) } });
  });
}
