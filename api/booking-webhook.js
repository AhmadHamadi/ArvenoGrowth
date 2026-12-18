/* POST /api/booking-webhook: a call was booked.
 *
 * Calendly invitee.created (signed with CALENDLY_WEBHOOK_SIGNING_KEY), or a GHL
 * booking webhook (X-Webhook-Secret = WEBHOOK_SECRET).
 * Only ONE provider is accepted (BOOKING_PROVIDER, default "calendly"), so the
 * same booking can never reach Meta twice under two different event ids.
 * → GHL tag booked-call (the GHL workflow moves the stage and sends reminders)
 * → Meta CAPI Schedule (300 CAD), server only, event_id sched_<invitee uuid>.
 *
 * The funnel passes the lead id to Calendly as salesforce_uuid and fbclid as
 * utm_term, so Calendly returns both in payload.tracking.
 */
import {
  verifyCalendlySignature, secretMatches, readRawBody, sendMetaEvent, buildUserData, buildFbc,
  ghlUpsert, splitName
} from '../lib/funnel.js';

export async function handleBooking({ headers, raw }, deps = {}) {
  const send = deps.sendMetaEvent || sendMetaEvent;
  const upsert = deps.ghlUpsert || ghlUpsert;
  const calSig = headers['calendly-webhook-signature'];
  let body;
  try { body = JSON.parse(raw || '{}'); } catch { return { status: 400, json: { error: 'Bad JSON' } }; }

  const provider = (process.env.BOOKING_PROVIDER || 'calendly').toLowerCase();
  let booking;
  if (calSig) {
    if (provider !== 'calendly') return { status: 200, json: { ignored: 'calendly disabled' } };
    if (!verifyCalendlySignature(calSig, raw, process.env.CALENDLY_WEBHOOK_SIGNING_KEY)) return { status: 401, json: { error: 'Bad signature' } };
    if (body.event !== 'invitee.created') return { status: 200, json: { ignored: body.event } };
    const p = body.payload || {};
    const tr = p.tracking || {};
    booking = {
      id: String(p.uri || '').split('/').pop(), name: p.name, email: p.email, phone: p.text_reminder_number || '',
      leadId: tr.salesforce_uuid || '', fbclid: tr.utm_term || '', adId: tr.utm_content || ''
    };
  } else if (secretMatches(headers['x-webhook-secret'], process.env.WEBHOOK_SECRET)) {
    if (provider !== 'ghl') return { status: 200, json: { ignored: 'ghl booking disabled' } };
    booking = {
      id: String(body.appointmentId || body.calendar?.appointmentId || body.id || ''), name: body.full_name || body.name,
      email: body.email, phone: body.phone, leadId: body.contact_id || body.contactId || '', fbclid: '', adId: ''
    };
  } else {
    return { status: 401, json: { error: 'Unauthorized' } };
  }
  if (!booking.id || !booking.email) return { status: 400, json: { error: 'Missing booking id or email' } };

  const { firstName, lastName } = splitName(booking.name);
  try {
    await upsert({ firstName, lastName, email: booking.email, phone: booking.phone || undefined, tags: ['booked-call'] });
  } catch (err) {
    console.error('booking: GHL failed', err.message);
  }
  try {
    await send({
      eventName: 'Schedule', eventId: `sched_${booking.id}`, value: 300,
      userData: buildUserData({ email: booking.email, phone: booking.phone, firstName, lastName, externalId: booking.leadId || undefined, fbc: buildFbc('', booking.fbclid) }),
      sourceUrl: 'https://www.arvenogrowth.com/contractor-call'
    });
  } catch (err) {
    console.error('booking: CAPI failed', err.message);
  }
  return { status: 200, json: { ok: true } };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const raw = await readRawBody(req);
  const out = await handleBooking({ headers: req.headers, raw });
  return res.status(out.status).json(out.json);
}
