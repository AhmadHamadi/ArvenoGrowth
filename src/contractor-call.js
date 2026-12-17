/* /contractor-call: VSL landing page with a four-question gate.
 *
 * Answers post to /api/qualify, which decides qualification on the server.
 * Qualified → inline Calendly unlocks in place (prefilled, with ad tracking).
 * Unqualified → /free-resources. This file never fires a Meta event; the
 * server sends QualifiedLead and the booking webhook sends Schedule.
 */

const HEADLINES = {
  c1: 'Stop Driving Two Hours for Homeowners Who Just Want a Ballpark.',
  c2: 'How 2+ Crew Residential Contractors Filter Out Tire-Kickers Before They Hit the Calendar.',
  c3: 'The 4-Step Lead Filter Built for Established US Residential Contractors.'
};

const params = new URLSearchParams(window.location.search);
const variant = (params.get('v') || '').toLowerCase();

// Keep ad tracking for the session so it survives a reload.
const TRACK_KEYS = ['fbclid', 'ad_id', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'v'];
const tracking = (() => {
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem('ag_tracking') || '{}'); } catch { /* ignore */ }
  for (const k of TRACK_KEYS) if (params.get(k)) saved[k] = params.get(k).slice(0, 500);
  try { sessionStorage.setItem('ag_tracking', JSON.stringify(saved)); } catch { /* ignore */ }
  return saved;
})();
const headline = document.querySelector('#headline');
if (headline && HEADLINES[variant]) headline.textContent = HEADLINES[variant];

// Setup offer deadline: month-end in Eastern time. December 2026 → Dec 31,
// January 2027 → Jan 31. After that the offer card hides itself.
(function offerDeadline() {
  const now = new Date();
  const decEnd = Date.UTC(2027, 0, 1, 4, 59, 59); // Dec 31 2026 11:59:59 p.m. EST
  const janEnd = Date.UTC(2027, 1, 1, 4, 59, 59); // Jan 31 2027 11:59:59 p.m. EST
  const date = document.querySelector('#offer-date');
  if (now.getTime() <= decEnd) return;
  if (now.getTime() <= janEnd) { if (date) date.textContent = 'January 31, 2027'; return; }
  document.querySelector('.offer-col')?.setAttribute('hidden', '');
})();

const yr = document.querySelector('#yr');
if (yr) yr.textContent = String(new Date().getFullYear());

// Optional VSL source. Only an https MP4/WebM URL is accepted.
(function mountVsl() {
  const raw = import.meta.env.VITE_VSL_URL?.trim();
  if (!raw) return;
  let url;
  try { url = new URL(raw); } catch { return; }
  if (url.protocol !== 'https:') return;
  const video = document.createElement('video');
  video.src = url.href;
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  document.querySelector('#vsl-empty')?.remove();
  document.querySelector('#vsl')?.append(video);
})();

function calendlyUrl() {
  const raw = import.meta.env.VITE_CALENDLY_URL?.trim();
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  const ok = url.protocol === 'https:' && (url.hostname === 'calendly.com' || url.hostname.endsWith('.calendly.com'));
  return ok ? url : null;
}

function showBooking(prefill, leadId) {
  document.querySelector('#quiz-step').hidden = true;
  const step = document.querySelector('#booking-step');
  step.hidden = false;
  step.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const slot = document.querySelector('#calendly-slot');
  const fallback = slot.querySelector('.booking-fallback');
  const url = calendlyUrl();
  if (!url) {
    fallback.textContent = 'Thanks, we have your answers. The scheduler is not available right now, so we will reach out within one business day to set a time.';
    return;
  }
  url.searchParams.set('hide_gdpr_banner', '1');
  url.searchParams.set('name', prefill.name);
  url.searchParams.set('email', prefill.email);
  if (prefill.phone) url.searchParams.set('a1', `+${prefill.phone}`);
  url.searchParams.set('utm_source', 'meta');
  url.searchParams.set('utm_campaign', (tracking.utm_campaign || tracking.v || variant || 'default').slice(0, 100));
  const adId = tracking.ad_id || tracking.utm_content;
  if (adId) url.searchParams.set('utm_content', adId.slice(0, 100));
  if (tracking.fbclid) url.searchParams.set('utm_term', tracking.fbclid.slice(0, 255));
  if (leadId) url.searchParams.set('salesforce_uuid', leadId);

  fallback.replaceChildren(document.createTextNode('The scheduler is loading. If it does not appear, '));
  const link = Object.assign(document.createElement('a'), { href: url.href, textContent: 'open the booking page', target: '_blank', rel: 'noopener noreferrer' });
  fallback.append(link, document.createTextNode('.'));

  const script = document.createElement('script');
  script.src = 'https://assets.calendly.com/assets/external/widget.js';
  script.async = true;
  script.onload = () => {
    if (!window.Calendly?.initInlineWidget) return;
    fallback.hidden = true;
    window.Calendly.initInlineWidget({ url: url.href, parentElement: slot, resize: true });
  };
  document.head.append(script);

  // Calendly posts a message when the invitee books; send them to /confirmed.
  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://calendly.com') return;
    if (event.data?.event === 'calendly.event_scheduled') {
      const first = prefill.name.split(/\s+/)[0] || '';
      window.location.assign(`/confirmed?name=${encodeURIComponent(first)}`);
    }
  });
}

const form = document.querySelector('#quiz');
const errorEl = document.querySelector('#quiz-error');

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorEl.textContent = '';
  const data = Object.fromEntries(new FormData(form));

  const missing = ['trade', 'state', 'crews', 'timeline', 'name', 'business', 'email', 'phone', 'zip'].find((k) => !String(data[k] || '').trim());
  if (missing) { errorEl.textContent = 'Please answer every question and fill in your contact details.'; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { errorEl.textContent = 'Please enter a valid email address.'; return; }
  const digits = String(data.phone).replace(/\D/g, '');
  if (!(digits.length === 10 || (digits.length === 11 && digits[0] === '1'))) { errorEl.textContent = 'Please enter a valid US mobile number.'; return; }
  if (!/^\d{5}(-\d{4})?$/.test(String(data.zip).trim())) { errorEl.textContent = 'Please enter a 5-digit ZIP code.'; return; }

  const button = form.querySelector('button.go');
  button.disabled = true;
  let result;
  try {
    const res = await fetch('/api/qualify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, smsConsent: data.smsConsent === 'yes', tracking, pageUrl: window.location.href.split('#')[0] })
    });
    result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
  } catch (err) {
    button.disabled = false;
    errorEl.textContent = err.message || 'Something went wrong. Please try again.';
    return;
  }

  if (!result.qualified) { window.location.assign(result.redirect || '/free-resources'); return; }
  showBooking(result.prefill, result.leadId);
});
