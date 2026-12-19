// Client signing API: GET/POST /api/sign/<token> and GET /api/sign/<token>/pdf.
// The token is the only credential. It is never logged and only its hash is stored.
import { HttpError, assertSameOrigin, handleErrors, readJson, sendFile, sendJson, subPath } from '../lib/admin/http.js';
import { rateLimit } from '../lib/admin/auth.js';
import { getDb } from '../lib/admin/db.js';
import { contractByToken, openForClient, signByClient } from '../lib/admin/contracts.js';
import { afterSigning, signedPdf } from '../lib/admin/filing.js';

export default handleErrors('sign', async (req, res) => {
  const [token, action, extra] = subPath(req, '/api/sign');
  const signing = req.method === 'POST' && !action;
  const reading = req.method === 'GET' && (!action || action === 'pdf');
  if (!token || extra || !(signing || reading)) throw new HttpError(404, 'We could not find this agreement. Check the link or contact Arveno Growth.');
  if (signing) assertSameOrigin(req);

  await getDb();
  await rateLimit(req, {
    kind: signing ? 'sign_post' : 'sign_get', max: signing ? 20 : 120, minutes: 15,
    message: 'Too many requests. Wait a few minutes and try again.'
  });

  if (signing) {
    const id = await signByClient(req, token, await readJson(req));
    await afterSigning(id);
  }
  if (action === 'pdf') {
    const row = await contractByToken(token);
    if (row.status !== 'signed') throw new HttpError(409, 'This agreement has not been signed yet.');
    return sendFile(res, { ...await signedPdf(row.id), mime: 'application/pdf' });
  }
  return sendJson(res, 200, await openForClient(req, token));
});
