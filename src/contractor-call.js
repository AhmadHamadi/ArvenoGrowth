/* /contractor-call: VSL page with a one-question-at-a-time qualifier.
 *
 * Steps: trade → monthly revenue → timeline → contact. Tapping an option (or
 * pressing its number key) moves on. Location comes from ad geo-targeting, so
 * there is no state question. If trade/revenue already rule someone out, they go to /free-resources
 * without being asked for contact details (no Meta event, no API call).
 * Otherwise contact details post to /api/qualify, which re-checks on the server,
 * writes to GHL and sends QualifiedLead to Meta. Then the Calendly calendar
 * opens in place. This file never fires a Meta pixel event.
 */

const QUALIFYING_REVENUE = ['10-25k', '25-50k', '50-100k', '100k+'];
const QUALIFYING_STATES = ['TX', 'FL', 'NC', 'GA', 'SC', 'TN', 'AL'];
const DISQUALIFYING_TRADES = ['commercial-only'];

const HEADLINES = {
  c1: 'Spend your days on jobs worth the drive.',
  c2: 'Booked estimates with homeowners ready to hire.',
  c3: 'See which ads bring in jobs, then get more of them.'
};

const params = new URLSearchParams(window.location.search);
const variant = (params.get('v') || '').toLowerCase();
const headline = document.querySelector('#headline');
if (headline && HEADLINES[variant]) headline.textContent = HEADLINES[variant];

// Ad click data, kept for the session. Meta: fbclid. Google: gclid/gbraid/wbraid.
const TRACK_KEYS = ['fbclid', 'gclid', 'gbraid', 'wbraid', 'ad_id', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'v'];
const tracking = (() => {
  let saved = {};
  try { saved = JSON.parse(sessionStorage.getItem('ag_tracking') || '{}'); } catch { /* ignore */ }
  for (const k of TRACK_KEYS) if (params.get(k)) saved[k] = params.get(k).slice(0, 500);
  try { sessionStorage.setItem('ag_tracking', JSON.stringify(saved)); } catch { /* ignore */ }
  return saved;
})();

// Offer deadline: month-end, Eastern. Hidden after Jan 31, 2027.
(function offerDeadline() {
  const now = Date.now();
  const decEnd = Date.UTC(2027, 0, 1, 4, 59, 59);
  const janEnd = Date.UTC(2027, 1, 1, 4, 59, 59);
  if (now <= decEnd) return;
  if (now <= janEnd) {
    document.querySelector('#offer-date').textContent = 'Jan 31';
    document.querySelector('#offer-date-full').textContent = 'January 31, 2027';
    return;
  }
  document.querySelector('#offer')?.remove();
})();

const yr = document.querySelector('#yr');
if (yr) yr.textContent = String(new Date().getFullYear());

// Optional VSL video (https only).
(function mountVsl() {
  const raw = import.meta.env.VITE_VSL_URL?.trim();
  if (!raw) return;
  let url;
  try { url = new URL(raw); } catch { return; }
  if (url.protocol !== 'https:') return;
  // Always running: autoplays muted on a loop (browsers only allow muted autoplay). Tap to hear it.
  const video = Object.assign(document.createElement('video'), { src: url.href, autoplay: true, muted: true, loop: true, playsInline: true, preload: 'auto' });
  video.setAttribute('muted', '');
  const unmute = Object.assign(document.createElement('button'), { type: 'button', className: 'unmute', textContent: 'Tap for sound' });
  unmute.addEventListener('click', () => { video.muted = false; video.currentTime = 0; video.play(); unmute.remove(); });
  document.querySelector('#vsl-empty')?.remove();
  document.querySelector('#vsl')?.append(video, unmute);
  video.play().catch(() => {});
})();

/* ---------- stepper ---------- */
const form = document.querySelector('#quiz');
const steps = [...form.querySelectorAll('.step')];
const meter = document.querySelector('#meter');
const countEl = document.querySelector('#count');
const backBtn = document.querySelector('#back');
const errorEl = document.querySelector('#quiz-error');
const answers = {};
let current = 0;

function show(i) {
  current = i;
  steps.forEach((s, n) => s.classList.toggle('on', n === i));
  if (meter) meter.style.width = `${((i + 1) / steps.length) * 100}%`;
  countEl.textContent = `Step ${i + 1} of ${steps.length}`;
  backBtn.hidden = i === 0;
  if (i === steps.length - 1) setTimeout(() => form.querySelector('input[name=name]')?.focus({ preventScroll: true }), 320);
}

function ruledOut() {
  if (answers.trade && DISQUALIFYING_TRADES.includes(answers.trade)) return true;
  if (answers.state && !QUALIFYING_STATES.includes(answers.state)) return true;
  if (answers.revenue && !QUALIFYING_REVENUE.includes(answers.revenue)) return true;
  return false;
}

form.addEventListener('click', (e) => {
  const btn = e.target.closest('.opt');
  if (!btn) return;
  const step = btn.closest('.step');
  step.querySelectorAll('.opt').forEach((c) => c.classList.toggle('sel', c === btn));
  answers[step.dataset.key] = btn.dataset.v;
  if (ruledOut()) { setTimeout(() => window.location.assign('/free-resources'), 180); return; }
  setTimeout(() => show(Math.min(current + 1, steps.length - 1)), 180);
});

backBtn.addEventListener('click', () => show(Math.max(current - 1, 0)));

// Desktop: number keys pick an option on the current question.
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
  if (document.querySelector('#quiz-card')?.hidden) return;
  const opt = [...steps[current].querySelectorAll('.opt')].find((o) => o.querySelector('.k')?.textContent === e.key);
  if (opt) { e.preventDefault(); opt.click(); }
});

// Format US phone numbers as they're typed: (512) 555-0134.
const phoneInput = form.querySelector('input[name=phone]');
phoneInput?.addEventListener('input', () => {
  let d = phoneInput.value.replace(/\D/g, '');
  if (d.length === 11 && d[0] === '1') d = d.slice(1);
  d = d.slice(0, 10);
  phoneInput.value = d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d;
});

// Errors sit under the field they belong to and clear as soon as it's fixed.
function fieldError(name, message) {
  const input = form.querySelector(`input[name=${name}]`);
  const msg = document.querySelector(`#m-${name}`);
  if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  if (msg) msg.textContent = message || '';
}
['name', 'phone', 'email'].forEach((n) => form.querySelector(`input[name=${n}]`)?.addEventListener('input', () => fieldError(n, '')));

// Mobile sticky button: hide while the form or booking card is on screen.
const sticky = document.querySelector('#sticky');
if (sticky && 'IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => sticky.classList.toggle('hide', e.isIntersecting), { threshold: 0, rootMargin: '0px 0px -25% 0px' })
    .observe(document.querySelector('#start'));
}

/* ---------- booking ---------- */
function calendlyUrl() {
  const raw = import.meta.env.VITE_CALENDLY_URL?.trim();
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  const ok = url.protocol === 'https:' && (url.hostname === 'calendly.com' || url.hostname.endsWith('.calendly.com'));
  return ok ? url : null;
}

function showBooking(prefill, leadId) {
  document.querySelector('#quiz-card').hidden = true;
  const box = document.querySelector('#booking');
  box.hidden = false;
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const slot = document.querySelector('#calendly-slot');
  const fallback = slot.querySelector('.booking-fallback');
  const url = calendlyUrl();
  if (!url) {
    fallback.textContent = "Thanks, you're in. The calendar isn't loading right now, so we'll reach out within one business day to set a time.";
    return;
  }
  url.searchParams.set('hide_gdpr_banner', '1');
  url.searchParams.set('name', prefill.name);
  url.searchParams.set('email', prefill.email);
  if (prefill.phone) url.searchParams.set('a1', `+${prefill.phone}`);
  const source = tracking.gclid || tracking.gbraid || tracking.wbraid ? 'google' : (tracking.utm_source || 'meta');
  url.searchParams.set('utm_source', source.slice(0, 50));
  url.searchParams.set('utm_campaign', (tracking.utm_campaign || variant || 'default').slice(0, 100));
  const adId = tracking.ad_id || tracking.utm_content;
  if (adId) url.searchParams.set('utm_content', adId.slice(0, 100));
  if (tracking.fbclid) url.searchParams.set('utm_term', tracking.fbclid.slice(0, 255));
  if (leadId) url.searchParams.set('salesforce_uuid', leadId);

  fallback.replaceChildren(document.createTextNode('The calendar is loading. If it does not appear, '));
  const link = Object.assign(document.createElement('a'), { href: url.href, textContent: 'open it here', target: '_blank', rel: 'noopener noreferrer' });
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

  window.addEventListener('message', (event) => {
    if (event.origin !== 'https://calendly.com') return;
    if (event.data?.event === 'calendly.event_scheduled') {
      const first = prefill.name.split(/\s+/)[0] || '';
      window.location.assign(`/confirmed?name=${encodeURIComponent(first)}`);
    }
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorEl.textContent = '';
  const data = Object.fromEntries(new FormData(form));
  const digits = String(data.phone || '').replace(/\D/g, '');
  const problems = {
    name: String(data.name || '').trim() ? '' : 'Add your name so Ahmad knows who he\'s talking to.',
    phone: digits.length === 10 || (digits.length === 11 && digits[0] === '1') ? '' : 'Enter a 10-digit US mobile number.',
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email || '')) ? '' : 'Enter an email like you@company.com.'
  };
  Object.entries(problems).forEach(([n, m]) => fieldError(n, m));
  const firstBad = Object.keys(problems).find((n) => problems[n]);
  if (firstBad) { form.querySelector(`input[name=${firstBad}]`)?.focus(); return; }

  const button = form.querySelector('.go');
  button.disabled = true;
  const label = button.innerHTML;
  button.textContent = 'Checking…';
  let result;
  try {
    const res = await fetch('/api/qualify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...answers, name: data.name, phone: data.phone, email: data.email, website: data.website,
        smsConsent: data.smsConsent === 'yes', tracking, pageUrl: window.location.href.split('#')[0] })
    });
    result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
  } catch (err) {
    button.disabled = false;
    button.innerHTML = label;
    errorEl.textContent = err.message || 'Something went wrong. Please try again.';
    return;
  }
  if (!result.qualified) { window.location.assign(result.redirect || '/free-resources'); return; }
  showBooking(result.prefill, result.leadId);
});
