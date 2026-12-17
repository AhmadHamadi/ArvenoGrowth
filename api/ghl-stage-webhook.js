/* POST /api/ghl-stage-webhook: a GHL workflow posts here when an opportunity
 * moves stage. Header X-Webhook-Secret must equal WEBHOOK_SECRET.
 * Body: { stage: "showed" | "won", opportunityId, contactId, email, phone, name, value }
 *   showed → Meta CAPI ShowedCall (800 CAD)
 *   won    → Meta CAPI Purchase (value = the real contract value)
 */
import { secretMatches, sendMetaEvent, buildUserData, splitName } from '../lib/funnel.js';

export async function handleStage({ headers, body }, deps = {}) {
  const send = deps.sendMetaEvent || sendMetaEvent;
  if (!secretMatches(headers['x-webhook-secret'], process.env.WEBHOOK_SECRET)) return { status: 401, json: { error: 'Unauthorized' } };
  const stage = String(body.stage || '').toLowerCase();
  const oppId = String(body.opportunityId || body.opportunity_id || '');
  if (!oppId) return { status: 400, json: { error: 'Missing opportunityId' } };

  let eventName, eventId, value;
  if (stage === 'showed') { eventName = 'ShowedCall'; eventId = `show_${oppId}`; value = 800; }
  else if (stage === 'won') {
    value = Number(body.value ?? body.monetaryValue);
    if (!Number.isFinite(value) || value <= 0) return { status: 400, json: { error: 'Won needs a positive value' } };
    eventName = 'Purchase'; eventId = `purch_${oppId}`;
  } else return { status: 200, json: { ignored: stage } };

  const { firstName, lastName } = splitName(body.name || body.full_name);
  await send({
    eventName, eventId, value, actionSource: 'system_generated',
    userData: buildUserData({ email: body.email, phone: body.phone, firstName, lastName, externalId: body.contactId || body.contact_id })
  });
  return { status: 200, json: { ok: true, eventName } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'Bad JSON' }); }
  try {
    const out = await handleStage({ headers: req.headers, body });
    return res.status(out.status).json(out.json);
  } catch (err) {
    console.error('stage webhook failed', err.message);
    return res.status(502).json({ error: 'Upstream failed' });
  }
}
