/* POST /api/qualify: the server-side gate for /contractor-call.
 *
 * Qualified   → GHL upsert (tag qualified-lead) → Meta CAPI standard Lead (100 CAD, qualified only;
 *               Ahmad 2026-12-17: standard event optimizes better than a custom one)
 *               → { qualified: true, leadId, prefill }
 * Unqualified → GHL upsert (tag unqualified-dec-jan) → { qualified: false, redirect }
 *               No Meta event of any kind is sent for an unqualified lead.
 * A notification email goes out for both when RESEND_API_KEY, RESEND_FROM and MAIL_TO are set.
 */
import crypto from 'node:crypto';
import {
  isQualified, buildUserData, buildFbc, sendMetaEvent, ghlUpsert, clientIp, readCookie,
  usPhoneDigits, splitName, today, CONSENT_VERSION
} from '../lib/funnel.js';
import { buildAuditEmail, sendViaResend } from './lead.js';

const clean = (v, max = 200) => String(v ?? '').replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, max);
const allowedOrigin = () => process.env.ALLOWED_ORIGIN || 'https://www.arvenogrowth.com';

export async function handleQualify(body, req, deps = {}) {
  const send = deps.sendMetaEvent || sendMetaEvent;
  const upsert = deps.ghlUpsert || ghlUpsert;

  if (clean(body.website)) return { status: 200, json: { qualified: false, redirect: '/free-resources' } }; // honeypot
  const f = {
    trade: clean(body.trade, 40), state: clean(body.state, 10).toUpperCase(), revenue: clean(body.revenue, 12),
    timeline: clean(body.timeline, 40), name: clean(body.name, 120), business: clean(body.business, 160),
    email: clean(body.email, 200).toLowerCase(), phone: clean(body.phone, 40), zip: clean(body.zip, 10)
  };
  if (!f.trade || !f.revenue || !f.name) return { status: 400, json: { error: 'Please answer every question and fill in your details.' } };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return { status: 400, json: { error: 'Please enter a valid email address.' } };
  if (!usPhoneDigits(f.phone)) return { status: 400, json: { error: 'Please enter a valid US mobile number.' } };

  const consent = body.smsConsent === true || body.smsConsent === 'yes';
  const ip = clientIp(req);
  const ua = clean(req.headers?.['user-agent'], 400);
  const t = body.tracking || {};
  const fbclid = clean(t.fbclid, 500);
  const fbc = buildFbc(readCookie(req, '_fbc') || clean(t.fbc, 500), fbclid);
  const fbp = readCookie(req, '_fbp') || clean(t.fbp, 200);
  const adId = clean(t.ad_id || t.utm_content, 100);
  const { firstName, lastName } = splitName(f.name);
  const qualified = isQualified(f);
  // Visitor's region from Vercel's IP lookup: informational only (GHL + Meta match key), never a gate.
  const geoState = f.state || (String(req.headers?.['x-vercel-ip-country'] || '').toUpperCase() === 'US'
    ? clean(req.headers?.['x-vercel-ip-country-region'], 4).toUpperCase() : '');
  const leadId = crypto.randomUUID();
  const now = new Date().toISOString();

  let contactId = '';
  try {
    const r = await upsert({
      firstName, lastName, email: f.email, phone: f.phone, companyName: f.business || undefined, state: geoState || undefined, postalCode: f.zip || undefined,
      tags: [qualified ? 'qualified-lead' : 'unqualified-dec-jan', 'meta-vsl-funnel', ...(consent ? ['sms-consent'] : [])],
      fields: {
        meta_ad_id: adId, meta_campaign_id: clean(t.utm_campaign, 100), meta_fbc: fbc, meta_fbp: fbp,
        google_gclid: clean(t.gclid, 200), google_gbraid: clean(t.gbraid, 200), google_wbraid: clean(t.wbraid, 200),
        lead_source: t.gclid || t.gbraid || t.wbraid ? 'google' : (fbclid ? 'meta' : clean(t.utm_source, 40) || 'direct'), funnel_timeline: f.timeline,
        lead_created_date: today(), monthly_revenue: f.revenue, trade_type: f.trade, funnel_lead_id: leadId,
        tcpa_consent_timestamp: consent ? now : '', tcpa_consent_ip: consent ? ip : '',
        tcpa_consent_version: consent ? CONSENT_VERSION : '', tcpa_consent_url: consent ? clean(body.pageUrl, 300) : ''
      }
    });
    contactId = r.id || '';
  } catch (err) {
    console.error('qualify: GHL upsert failed', err.message);
  }

  try {
    const { RESEND_API_KEY, RESEND_FROM, MAIL_TO } = process.env;
    if (RESEND_API_KEY && RESEND_FROM && MAIL_TO) {
      const msg = buildAuditEmail({
        name: f.name, business: f.business, email: f.email, phone: f.phone, city: [geoState, f.zip].filter(Boolean).join(' '),
        trade: f.trade, service: f.timeline, source: 'contractor-call',
        message: [`Qualified: ${qualified ? 'YES' : 'no'}`, `Monthly revenue: ${f.revenue}`, `Ad: ${adId || '-'} · variant ${clean(t.v, 10) || 'default'}`,
          `SMS consent: ${consent ? `yes, ${now}, ${CONSENT_VERSION}` : 'no'}`].join('\n')
      });
      await sendViaResend({ apiKey: RESEND_API_KEY, from: RESEND_FROM, to: MAIL_TO, replyTo: f.email,
        subject: `${qualified ? 'Qualified' : 'Unqualified'} VSL lead - ${f.name}`, html: msg.html, text: msg.text });
    }
  } catch (err) {
    console.error('qualify: email failed', err.message);
  }

  if (!qualified) return { status: 200, json: { qualified: false, redirect: '/free-resources' } };

  const externalId = contactId || leadId;
  try {
    await send({
      eventName: 'Lead', eventId: `ql_${externalId}_${today().replace(/-/g, '')}`, value: 100,
      userData: buildUserData({ email: f.email, phone: f.phone, firstName, lastName, state: geoState, externalId, fbc, fbp, ip, ua }),
      sourceUrl: clean(body.pageUrl, 300) || `${allowedOrigin()}/contractor-call`
    });
  } catch (err) {
    console.error('qualify: CAPI failed', err.message);
  }

  return { status: 200, json: { qualified: true, leadId: externalId, prefill: { name: f.name, email: f.email, phone: usPhoneDigits(f.phone) } } };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin());
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ error: 'Bad request' }); }
  const out = await handleQualify(body, req);
  return res.status(out.status).json(out.json);
}
