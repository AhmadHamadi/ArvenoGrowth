// All /api/admin/* routes. vercel.json rewrites /api/admin/<path> here as ?path=<path>,
// because Vercel only supports multi-segment catch-all files in Next.js projects.
import { driverName, getDb } from '../lib/admin/db.js';
import { HttpError, assertSameOrigin, handleErrors, readJson, sendFile, sendJson, subPath } from '../lib/admin/http.js';
import { clearSession, hasSession, login, loginConfigured } from '../lib/admin/auth.js';
import { PACKAGES, SERVICES, SIGNERS, TERMS, offerOpen } from '../lib/admin/contract-model.js';
import * as contracts from '../lib/admin/contracts.js';
import * as clients from '../lib/admin/clients.js';
import * as settings from '../lib/admin/settings.js';
import { fileInDrive, signedPdf } from '../lib/admin/filing.js';
import { driveMode, rootFolderId } from '../lib/admin/drive.js';
import { easternDate } from '../lib/admin/dates.js';

async function config() {
  const current = await settings.getSettings();
  return {
    packages: Object.entries(PACKAGES).map(([key, value]) => ({ key, ...value })),
    services: Object.entries(SERVICES).map(([key, value]) => ({ key, ...value })),
    terms: ['month_to_month', '3', '6', '12', 'tbd'].map((key) => ({ key, label: TERMS[key] })),
    signers: Object.entries(SIGNERS).map(([key, value]) => ({ key, ...value, has_signature: Boolean(current.signatures[key]) })),
    settings: { default_signer: current.default_signer, offer: current.offer },
    offer_default_on: current.offer.enabled && offerOpen(current.offer),
    today: easternDate(),
    system: {
      database: driverName(),
      drive: driveMode(),
      drive_folder: rootFolderId() && `https://drive.google.com/drive/folders/${rootFolderId()}`,
      email_problem: contracts.emailProblem()
    }
  };
}

const ok = async (work) => { await work; return { ok: true }; };

/** "METHOD shape" -> handler. ":id" matches one path segment. */
const routes = {
  'GET config': () => config(),
  'GET dashboard': () => contracts.dashboard(),
  'GET clients': () => clients.listClients(),
  'POST clients': ({ body }) => clients.createClient(body),
  'GET clients/:id': ({ id }) => clients.getClient(id),
  'PATCH clients/:id': ({ id, body }) => clients.updateClient(id, body),
  'GET contracts': () => contracts.listContracts(),
  'POST contracts': ({ req, body }) => contracts.createAgreement(req, body.fields || {}, body.draft_id || null, body.email === true),
  'POST contracts/preview': ({ body }) => contracts.preview(body),
  'POST contracts/drafts': ({ body }) => contracts.saveDraft(body),
  'PUT contracts/drafts/:id': ({ id, body }) => contracts.saveDraft(body, id),
  'GET contracts/:id': ({ id }) => contracts.getContract(id),
  'POST contracts/:id/renew': ({ req, id, body }) => contracts.renewLink(req, id, body.email === true),
  'POST contracts/:id/revoke': ({ req, id }) => ok(contracts.revokeLink(req, id)),
  'POST contracts/:id/void': ({ req, id }) => ok(contracts.voidContract(req, id)),
  'POST contracts/:id/duplicate': ({ id }) => contracts.duplicate(id),
  'POST contracts/:id/drive': ({ id }) => fileInDrive(id),
  'GET contracts/:id/pdf': async ({ id, res }) => {
    sendFile(res, { ...await signedPdf(id), mime: 'application/pdf' });
  },
  'PUT settings': ({ body }) => settings.updateSettings(body),
  'GET signatures/:id': async ({ id, res }) => {
    const file = await settings.signatureFor(id);
    if (!file) throw new HttpError(404, 'No signature is saved.');
    sendFile(res, { bytes: file.bytes, mime: 'image/png', filename: 'signature.png', inline: true });
  },
  'PUT signatures/:id': ({ id, body }) => ok(settings.saveSignature(id, body.image)),
  'DELETE signatures/:id': ({ id }) => ok(settings.removeSignature(id))
};
const table = Object.entries(routes).map(([key, run]) => {
  const [method, shape] = key.split(' ');
  return { method, parts: shape.split('/'), run };
});

function match(method, path) {
  for (const { method: verb, parts, run } of table) {
    if (verb !== method || parts.length !== path.length) continue;
    if (parts.every((part, i) => part === ':id' || part === path[i])) return { run, id: path[parts.indexOf(':id')] };
  }
  return null;
}

export default handleErrors('admin', async (req, res) => {
  const path = subPath(req, '/api/admin');
  const endpoint = `${req.method} ${path.join('/')}`;
  if (!['GET', 'HEAD'].includes(req.method)) {
    assertSameOrigin(req);
    if (req.headers['x-requested-with'] !== 'arveno-admin') throw new HttpError(403, 'This request was blocked.');
  }

  if (endpoint === 'GET session') {
    return sendJson(res, 200, { signed_in: hasSession(req), login_configured: loginConfigured(), database: driverName() });
  }
  if (endpoint === 'POST login') {
    await login(req, res, await readJson(req));
    return sendJson(res, 200, { ok: true });
  }
  if (endpoint === 'POST logout') {
    clearSession(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (!hasSession(req)) throw new HttpError(401, 'Please sign in.');
  const route = match(req.method, path);
  if (!route) throw new HttpError(404, 'Not found.');
  await getDb(); // a missing database answers 503 before any route runs
  const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readJson(req) : {};
  const result = await route.run({ req, res, id: route.id, body });
  if (!res.writableEnded) sendJson(res, 200, result);
});
