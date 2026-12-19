// Services, package shortcuts and the agreement wording. Server only: the admin page asks the API
// for the service list and previews, so this text stays out of the public browser bundle.
import { easternDate, isDate, longDate } from './dates.js';

export const AGENCY = {
  name: 'Arveno Growth',
  legalName: 'Ahmad Hamadi Consulting Inc.',
  email: 'info@arvenogrowth.com',
  phone: '(289) 489-1167'
};

export const SIGNERS = {
  salman: { name: 'Salman Musa', title: 'Founder, Arveno Growth' },
  ahmad: { name: 'Ahmad Hamadi', title: 'Founder, Arveno Growth' }
};

// Tick boxes on the form, in the order they appear in the agreement. `setup` and `monthly` are the
// Scope of Work text, taken from the delivery guides in fulfillment/. Change them there too.
export const SERVICES = {
  google_ads: {
    group: 'Google and search', label: 'Google Ads setup and management',
    setup: [
      'Keyword and competitor research for the Client\'s services and area',
      'Campaigns, ad groups and ads, kept paused until the Client approves them',
      'Negative keywords, location targeting and ad schedule',
      'Conversion tracking for forms and calls, tested before launch'
    ],
    monthly: [
      'Search-term reviews and new negative keywords',
      'Ad copy tests and adjustments toward the services that bring booked jobs',
      'Budget increases only with the Client\'s approval'
    ]
  },
  gbp: {
    group: 'Google and search', label: 'Google Business Profile optimization and management',
    setup: [
      'Review of categories, services, business details and photos against local competitors',
      'Corrections and improvements, made with the Client\'s approval'
    ],
    monthly: [
      'Profile updates, such as services, photos and posts',
      'Tracking of calls and direction requests from the profile'
    ]
  },
  local_seo: {
    group: 'Google and search', label: 'Local SEO optimization',
    setup: [
      'Baseline of current search queries, pages and local listings',
      'Check that the business name, address and phone number match across directories'
    ],
    monthly: [
      'Local listing and local link work',
      'Measurement of search clicks, impressions and positions for the target pages'
    ]
  },
  ai_search: {
    group: 'Google and search', label: 'AI search visibility (ChatGPT, Google AI, and other AI-powered search experiences)',
    setup: [
      'Baseline check of how AI tools answer questions about the Client\'s trade and area',
      'Clear business facts, structured data and question-and-answer content for the website'
    ],
    monthly: [
      'The same AI checks repeated each month',
      'Content improvements based on what the checks show'
    ]
  },
  website: {
    group: 'Website', label: 'SEO-friendly 5-page website',
    setup: [
      'Five pages, such as home, services, service area, about and contact',
      'Mobile layout, click-to-call and a short quote form',
      'Page titles, descriptions, sitemap and business structured data',
      'Testing on phone and desktop before launch'
    ],
    monthly: [
      'Keeping the website running and maintained'
    ]
  },
  landing_page: {
    group: 'Website', label: 'High-converting landing page',
    setup: [
      'One page focused on the main service being advertised',
      'Click-to-call, a short form and proof from the Client\'s own business',
      'Form testing on phone and desktop before launch'
    ],
    monthly: []
  },
  website_seo: {
    group: 'Website', label: 'Website SEO improvements',
    setup: [
      'Technical check of crawling, indexing and page speed',
      'Fixes to titles, descriptions, internal links and structured data'
    ],
    monthly: [
      'Page improvements and new content based on real customer questions and search data'
    ]
  },
  followup_basic: {
    group: 'Leads and follow-up', label: 'Basic AI lead follow-up',
    setup: [
      'Automatic first reply to new website enquiries',
      'Alert to the Client for each new enquiry'
    ],
    monthly: [
      'Keeping the follow-up running and maintained'
    ]
  },
  followup_advanced: {
    group: 'Leads and follow-up', label: 'Advanced conversational AI lead follow-up',
    setup: [
      'AI assistant set up with the Client\'s services, area and hours',
      'Handoff rules, so pricing and other non-booking questions go to a person',
      'Testing with sample enquiries before launch'
    ],
    monthly: [
      'Checks of replies, handoffs and opt-outs',
      'Updates when services, hours or service area change'
    ]
  },
  qualification: {
    group: 'Leads and follow-up', label: 'AI lead qualification and appointment booking',
    setup: [
      'Qualifying questions agreed with the Client',
      'Calendar and booking rules',
      'Appointment confirmations and reminders'
    ],
    monthly: [
      'Checks that bookings, reschedules and reminders are working'
    ]
  },
  booking: {
    group: 'Leads and follow-up', label: 'Appointment booking system',
    setup: [
      'Online booking calendar with the Client\'s hours and rules',
      'Appointment confirmations and reminders'
    ],
    monthly: [
      'Keeping the booking system running and maintained'
    ]
  },
  crm: {
    group: 'Leads and follow-up', label: 'CRM and lead tracking',
    setup: [
      'CRM account with a pipeline from first enquiry to won or lost',
      'Website forms and tracked calls connected, with the source of each lead',
      'Test leads before launch'
    ],
    monthly: [
      'Checks that new leads are recorded with the right source'
    ]
  },
  review_requests: {
    group: 'Reviews and reporting', label: 'Automated review management',
    setup: [
      'Review request message, approved by the Client, sent after completed jobs',
      'Direct link to the Client\'s Google review page'
    ],
    monthly: [
      'Keeping review requests running and maintained'
    ]
  },
  reputation: {
    group: 'Reviews and reporting', label: 'Review and online reputation optimization',
    setup: [
      'Review of current ratings and reviews',
      'Review request process for completed jobs'
    ],
    monthly: [
      'Review requests after completed jobs',
      'Monitoring of new reviews and ratings'
    ]
  },
  reporting: {
    group: 'Reviews and reporting', label: 'Complete lead tracking and reporting',
    setup: [
      'Lead sources connected, so each enquiry shows where it came from'
    ],
    monthly: [
      'Monthly report of enquiries, booked jobs and won jobs by source',
      'What was done, what was learned and the next priorities'
    ]
  }
};
const LEAD = ['google_ads', 'landing_page', 'followup_advanced', 'qualification', 'crm'];
const VISIBILITY = ['gbp', 'local_seo', 'ai_search', 'website_seo', 'reputation'];

// Shortcuts that tick a set of services. An agreement only carries a package name when its services match.
// This repository is public: never put prices here. They are typed on each contract.
export const PACKAGES = {
  foundation: { name: 'Foundation Engine', services: ['website', 'followup_basic', 'review_requests', 'booking'] },
  ai_visibility: { name: 'AI Visibility', services: VISIBILITY },
  lead_engine: { name: 'Lead Engine', services: LEAD },
  growth_engine: { name: 'Growth Engine', services: [...LEAD, ...VISIBILITY, 'reporting'] }
};
const CUSTOM_NAME = 'Marketing Services';
const packageFor = (services) => Object.keys(PACKAGES).find((key) => PACKAGES[key].services.length === services.length
  && PACKAGES[key].services.every((s) => services.includes(s))) || 'custom';

export const TERMS = {
  month_to_month: 'Month-to-month',
  3: '3 months',
  6: '6 months',
  12: '12 months',
  tbd: 'To be agreed in writing'
};
const isFixedTerm = (term) => ['3', '6', '12'].includes(term);

export const DEFAULT_OFFER = { enabled: false, percent: 40, deadline: '2026-12-31' };
export const offerOpen = (offer, now = new Date()) => easternDate(now) <= offer.deadline;

const AD_BUDGET_TBD = 'to be inserted after research, by written addendum before ads launch';
const BANNED = /money[\s-]?back|risk[\s-]?free|pays? for itself|guaranteed (leads?|rankings?|ai citations?)|top of google|gross profit|\btlm\b/i;

/* ---------- money (cents) ---------- */

export const toCents = (value) => Math.round(Number(value) * 100);
export const discountedCents = (regular, percent) => Math.round((regular * (10000 - Math.round(percent * 100))) / 10000);

export function money(cents, currency) {
  const digits = cents % 100 ? 2 : 0;
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: 2 })} ${currency}`;
}

/** Three installments; remainder cents go on the first. */
export function installments(cents) {
  const each = Math.floor(cents / 3);
  return [cents - each * 2, each, each];
}

/* ---------- form input ---------- */

// Asterisk pairs are our bold marker, so they cannot come from typed values.
const clean = (value, max = 200) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ')
  .replace(/\*{2,}/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const textLines = (value) => String(value ?? '').split('\n').map((line) => clean(line, 300)).filter(Boolean).slice(0, 20);
const amount = (value) => {
  const text = String(value ?? '').replace(/[$,\s]/g, '');
  return /^\d{1,7}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
};

/** Turns raw form input into typed fields plus a { field: message } map of problems. */
export function readFields(input, offer, now = new Date()) {
  const errors = {};
  const given = Array.isArray(input.lines) ? input.lines.filter((line) => line && typeof line === 'object').slice(0, 40) : [];
  const prices = (line) => ({ setup: amount(line.setup), monthly: amount(line.monthly) });
  const lines = [
    ...Object.keys(SERVICES).flatMap((key) => given.filter((line) => line.key === key).slice(0, 1).map((line) => ({ key, ...prices(line) }))),
    ...given.filter((line) => !line.key).map((line) => ({ key: '', name: clean(line.name), detail: textLines(line.detail).join('\n'), ...prices(line) }))
      .filter((line) => line.name || line.detail || line.setup || line.monthly)
  ];
  const services = lines.map((line) => line.key).filter(Boolean);

  const f = {
    client_id: /^[0-9a-f-]{36}$/i.test(input.client_id || '') ? input.client_id : null,
    business_name: clean(input.business_name),
    contact_name: clean(input.contact_name),
    contact_title: clean(input.contact_title) || 'Owner',
    email: clean(input.email),
    phone: clean(input.phone, 40),
    client_address: clean(input.client_address, 300),
    package_key: services.length ? packageFor(services) : 'custom',
    agreement_date: clean(input.agreement_date) || easternDate(now),
    setup_start_date: clean(input.setup_start_date),
    term: TERMS[input.term] ? String(input.term) : '',
    currency: input.currency === 'CAD' ? 'CAD' : 'USD',
    monthly_fee: amount(input.monthly_fee),
    regular_setup_fee: String(input.regular_setup_fee ?? '').trim() === '' ? 0 : amount(input.regular_setup_fee),
    discount_on: input.discount_on === true,
    discount_percent: amount(input.discount_percent),
    discount_deadline: clean(input.discount_deadline) || offer.deadline,
    custom_setup_fee: String(input.custom_setup_fee ?? '').trim() === '' ? null : amount(input.custom_setup_fee),
    payment_schedule: input.payment_schedule === 'installments' ? 'installments' : 'full',
    min_ad_budget: clean(input.min_ad_budget, 120),
    ad_budget_tbd: !clean(input.min_ad_budget, 120),
    services,
    lines,
    early_termination: ['one_month', 'custom'].includes(input.early_termination) ? input.early_termination : 'none',
    early_termination_amount: amount(input.early_termination_amount),
    include_setup_promise: input.include_setup_promise === true,
    roi_guarantee: input.roi_guarantee === true,
    signer_key: Object.hasOwn(SIGNERS, input.signer_key) ? input.signer_key : 'salman',
    internal_notes: String(input.internal_notes ?? '').slice(0, 4000)
  };

  if (!f.business_name) errors.business_name = 'Enter the business name.';
  if (!f.contact_name) errors.contact_name = 'Enter the contact name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) errors.email = 'Enter a valid email address.';
  if (!isDate(f.agreement_date)) errors.agreement_date = 'Enter a valid agreement date.';
  if (f.setup_start_date && !isDate(f.setup_start_date)) errors.setup_start_date = 'Enter a valid setup start date.';
  else if (f.setup_start_date && f.setup_start_date < f.agreement_date) errors.setup_start_date = 'Setup cannot start before the agreement date.';
  if (!f.term) errors.term = 'Choose a term before creating the agreement.';
  if (!f.monthly_fee) errors.monthly_fee = 'Enter the monthly fee.';
  if (f.regular_setup_fee === null) errors.regular_setup_fee = 'Enter the setup fee as a number, or leave it blank for none.';
  if (!f.lines.length) errors.services = 'Choose at least one service.';
  else if (f.lines.some((line) => !line.key && !line.name)) errors.services = 'Give each added service a name.';
  else if (f.lines.some((line) => !line.key && !line.detail)) errors.services = 'Describe what each added service includes, so the client can see what they are paying for.';
  if (!errors.services) {
    for (const [column, field, word] of [['setup', 'regular_setup_fee', 'setup'], ['monthly', 'monthly_fee', 'monthly']]) {
      const total = lineTotal(f, column);
      if (f[field] === null || errors[field] || total === toCents(f[field])) continue;
      errors[field] = f.lines.some((line) => scopeOf(line, column))
        ? `The ${word} prices of the services add up to ${money(total, f.currency)}, not ${money(toCents(f[field]), f.currency)}.`
        : `None of the chosen services has ${word} work to charge for.`;
    }
  }

  if (f.discount_on && f.regular_setup_fee > 0) {
    if (!isDate(f.discount_deadline)) errors.discount_deadline = 'Enter the date the client must sign by.';
    else if (!offerOpen({ deadline: f.discount_deadline }, now)) errors.discount_deadline = 'This date has passed. Choose a later one or turn the discount off.';
    if (String(input.custom_setup_fee ?? '').trim() !== '') {
      if (f.custom_setup_fee === null || f.custom_setup_fee >= f.regular_setup_fee) errors.custom_setup_fee = 'The custom setup fee must be an amount below the setup fee.';
    } else if (!f.discount_percent || f.discount_percent > 100) {
      errors.discount_percent = 'Enter a discount between 1 and 100 percent.';
    }
  }
  if (f.include_setup_promise && f.regular_setup_fee === 0) errors.include_setup_promise = 'There is no setup fee to waive. Enter one or turn the promise off.';
  if (f.roi_guarantee && !f.services.includes('crm')) errors.roi_guarantee = 'The ROI Guarantee is measured from CRM records, so it needs "CRM and lead tracking".';
  if (f.early_termination !== 'none' && !isFixedTerm(f.term)) errors.early_termination = 'An early-termination charge only applies to a 3, 6 or 12 month term.';
  if (f.early_termination === 'custom' && !f.early_termination_amount) errors.early_termination_amount = 'Enter the early-termination amount.';
  const typed = [...f.lines.flatMap((line) => [line.name || '', ...(line.detail || '').split('\n')]), f.min_ad_budget].find((text) => BANNED.test(text));
  if (typed) errors.services = `This wording is not allowed in an agreement: "${typed}".`;
  return { fields: f, errors };
}

/** What a line includes for 'setup' or 'monthly', or null when it has no such work. */
function scopeOf(line, column) {
  if (line.key) return SERVICES[line.key][column].length ? SERVICES[line.key][column] : null;
  // An added service shows its details once: with its setup price, or with its monthly price when that is all it has.
  const detail = (line.detail || '').split('\n').filter(Boolean);
  if (column === 'setup') return line.setup || !line.monthly ? detail : null;
  if (!line.monthly) return null;
  return line.setup ? ['Ongoing monthly work for this service'] : detail;
}
const lineTotal = (f, column) => f.lines.reduce((n, line) => n + (scopeOf(line, column) ? toCents(line[column] || 0) : 0), 0);

/* ---------- agreement ---------- */

const p = (text) => ({ t: 'p', text });
const li = (text) => ({ t: 'li', text });
const h = (text) => ({ t: 'h', text });
const num = (n, text) => ({ t: 'n', n, text });

function fees(f, discounted) {
  const monthly = toCents(f.monthly_fee || 0);
  const regular = toCents(f.regular_setup_fee || 0);
  const applies = discounted && f.discount_on && regular > 0;
  const custom = f.custom_setup_fee !== null;
  const due = !applies ? regular : custom ? toCents(f.custom_setup_fee) : discountedCents(regular, f.discount_percent || 0);
  return {
    monthly_cents: monthly,
    regular_setup_cents: regular,
    setup_due_cents: due,
    discount_applied: applies,
    discount_percent: applies && !custom ? f.discount_percent : 0,
    offer_deadline: applies ? f.discount_deadline : null
  };
}

function schedule(f, fee) {
  const m = (cents) => money(cents, f.currency);
  if (!fee.setup_due_cents) return 'no setup payment is due';
  if (f.payment_schedule === 'full') return `${m(fee.setup_due_cents)}, paid in full before work begins`;
  const [first, second, third] = installments(fee.setup_due_cents);
  return `three monthly installments of ${m(first)}, ${m(second)} and ${m(third)}, with the first due before work begins`;
}

const hasAds = (f) => f.services.includes('google_ads');

function partiesClause(f, pkg) {
  const or = (value, label) => value || `[${label}]`;
  const address = f.client_address ? `, of ${f.client_address}` : '';
  return {
    title: 'Parties and Services',
    blocks: [
      p(`This Marketing Services Agreement is made on ${isDate(f.agreement_date) ? longDate(f.agreement_date) : '[agreement date]'} between **${AGENCY.legalName}**, operating as **${AGENCY.name}** ("Arveno"), of ${AGENCY.email}, ${AGENCY.phone}, and **${or(f.business_name, 'client business')}** ("the Client")${address}, represented by ${or(f.contact_name, 'client contact')}, ${f.contact_title}.`),
      p(`${pkg ? `The selected package is **${pkg.name}**. ` : ''}Arveno will provide the services described and priced in the Scope of Work and Price Breakdown clause ("the Services").`)
    ]
  };
}

/** Every setup step and monthly service with its own price. The rows always add up to the fees. */
function scopeClause(f, fee) {
  const m = (cents) => money(cents, f.currency);
  const rows = (column) => f.lines.filter((line) => scopeOf(line, column)).map((line) => ({
    name: line.key ? SERVICES[line.key].label : line.name,
    items: scopeOf(line, column),
    price: line[column] ? m(toCents(line[column])) : 'Included'
  }));
  const setup = rows('setup');
  const monthly = rows('monthly');
  const saved = fee.regular_setup_cents - fee.setup_due_cents;
  const due = fee.setup_due_cents;
  const steps = f.payment_schedule === 'installments' && due ? installments(due) : [due];
  const pay = [
    ...(due ? [{ name: steps.length > 1 ? 'Before work begins (setup installment 1 of 3)' : 'Before work begins (setup fee)', items: [], price: m(steps[0]) }] : []),
    ...steps.slice(1).map((cents, i) => ({ name: `Setup installment ${i + 2} of 3, ${i ? 'two months' : 'one month'} after the first`, items: [], price: m(cents) })),
    { name: 'Every month, once setup is complete', items: [], price: m(fee.monthly_cents) }
  ];
  return {
    title: 'Scope of Work and Price Breakdown',
    blocks: [
      p('This is everything the Client is paying for and what each part costs.'),
      ...(setup.length ? [h('One-time setup'), { t: 'price', rows: setup, totals: [
        ...(saved ? [{ label: 'Regular setup fee', price: m(fee.regular_setup_cents) },
          { label: `Discount${fee.discount_percent ? ` (${Number(fee.discount_percent)}% off)` : ''}`, price: `-${m(saved)}` }] : []),
        { label: 'Setup fee', price: due ? m(due) : 'No charge' }
      ] }] : []),
      ...(monthly.length ? [h('Every month'), { t: 'price', rows: monthly, totals: [{ label: 'Monthly fee', price: m(fee.monthly_cents) }] }] : []),
      h('What the Client pays Arveno, and when'),
      { t: 'price', rows: pay, totals: [] },
      h('Not included in these prices'),
      ...(hasAds(f) ? [li('Google advertising spend. The Client pays Google directly.')] : []),
      li('Applicable taxes.'),
      li("Software, phone, texting and other third-party costs. Arveno will tell the Client the cost and get the Client's written approval before adding one."),
      li('Any service not listed above. It needs a separate written quote.')
    ]
  };
}

function feesClause(f, pkg, fee) {
  const m = (cents) => money(cents, f.currency);
  const percent = `${Number(fee.discount_percent)}%`;
  let setup = !fee.regular_setup_cents ? '**Setup fee.** There is no setup fee.'
    : `**Setup fee.** The ${fee.discount_applied ? 'regular ' : ''}setup fee${pkg ? ` for ${pkg.name}` : ''} is ${m(fee.regular_setup_cents)}.`;
  if (fee.discount_applied) {
    const deadline = `${longDate(fee.offer_deadline)}, 11:59 p.m. Eastern Time`;
    setup += fee.discount_percent
      ? ` The Client pays **${percent} off the regular setup fee** because this Agreement is signed on or before ${deadline}. The discounted setup fee is **${m(fee.setup_due_cents)}**.`
      : ` The Client pays a reduced setup fee of **${m(fee.setup_due_cents)}** because this Agreement is signed on or before ${deadline}.`;
  }
  if (fee.regular_setup_cents) setup += ` Setup payment schedule: ${schedule(f, fee)}.`;
  // The start date cannot run ahead of the signature or the first payment, or the 7-day promise could expire unsigned.
  const ready = fee.setup_due_cents ? 'the Client has signed and made the setup payment due before work begins' : 'the Client has signed';
  setup += isDate(f.setup_start_date)
    ? ` Setup starts on ${longDate(f.setup_start_date)}, or on the day ${ready}, whichever is later (the "Setup Start Date").`
    : ` Setup starts on the day ${ready} (the "Setup Start Date").`;

  let term = `**Term: ${TERMS[f.term] || '[term]'},** beginning on the setup completion date.`;
  if (f.term === 'month_to_month') {
    term += ` Either party may end this Agreement on **30 days' written notice**, and the final month is payable in full.`;
  } else if (isFixedTerm(f.term)) {
    term += ' Monthly billing stops after the final monthly payment in this committed term; renewal requires a new written agreement.';
    if (f.early_termination === 'none') {
      term += ' The Client may end early by written notice without an early-termination charge; accrued fees and unpaid setup installments remain due.';
    } else {
      const charge = f.early_termination === 'one_month'
        ? `one month's fee (${m(fee.monthly_cents)})` : m(toCents(f.early_termination_amount || 0));
      term += ` The Client may end a fixed term early by paying ${charge} as a liquidated onboarding cost; this does not apply if the Client ends under a guarantee remedy or because Arveno materially breaches and fails to cure after written notice.`;
    }
  } else if (f.term === 'tbd') {
    term += " Until the parties agree a term in writing, either party may end this Agreement on **30 days' written notice**, and the final month is payable in full.";
  }

  const blocks = [
    li(setup),
    li(`**Monthly fee: ${m(fee.monthly_cents)} per month.** Recurring billing begins when setup is complete and Arveno confirms this in writing, then renews monthly. Setup is complete when the agreed initial tasks are finished and Arveno confirms this in writing.`),
    li(term)
  ];
  if (hasAds(f)) {
    const written = f.ad_budget_tbd ? ', and will be inserted by that addendum' : ', and is written into this Agreement';
    blocks.push(li(`The agreed minimum monthly Google advertising budget is **${adBudget(f)}**. The Client pays this amount directly to Google; it is not included in the service fees and does not count toward the ROI Guarantee target. The minimum budget is set for this Client based on market research after the first call${written}.`));
  }
  blocks.push(li(`Fees are in ${f.currency}. Advertising spend is paid directly to the platform.`));
  if (f.include_setup_promise) {
    blocks.push(li('**7-day setup promise:** Setup will be completed within **7 calendar days** after the Setup Start Date. If it is late, the setup fee the Client paid (including a discounted fee) is waived or refunded and unpaid setup installments are cancelled.'));
  }
  if (fee.regular_setup_cents) blocks.push(li('Setup fees are not otherwise refundable, except where a clause below expressly says otherwise.'));
  return { title: 'Fees, Setup, and Term', blocks };
}

function adBudget(f) {
  if (f.ad_budget_tbd) return AD_BUDGET_TBD;
  const value = amount(f.min_ad_budget);
  return value ? `${money(toCents(value), f.currency)} per month` : f.min_ad_budget || '[minimum ad budget]';
}

const ROI_CLAUSE = {
  title: 'ROI Guarantee',
  blocks: [
    h('Defined terms'),
    li('**Service Fees:** the monthly service (management) fees the Client pays Arveno under this Agreement. Setup fees, advertising spend, taxes, software, phone and texting fees, and other third-party costs are **not** Service Fees.'),
    li("**Eligible Job:** a job that meets all of these: (1) the customer's first enquiry came through a campaign, form, landing page, call tracking, or follow-up system that Arveno set up or manages for the Client, as shown by the source recorded in the agreed CRM; (2) the Client and the customer signed a contract (or the customer signed an accepted quote) for the job; and (3) the Client logged the job value in the CRM and attached the signed contract **within 7 days of signing**."),
    li("**Closed Revenue:** the total signed contract value of the Client's Eligible Jobs, minus any job (or part of a job) later cancelled, refunded, or written off. Closed Revenue is the job value the Client logs in the CRM, backed by that signed customer contract."),
    h('How it is measured'),
    p("Arveno will review the Client's ROI at the end of every month: total jobs, Closed Revenue compared with Service Fees paid, and the agreed ad budget where ads are included. The ROI Guarantee itself is assessed **at the end of the third month** of paid service after setup is complete. On that date Arveno compares total Closed Revenue with total Service Fees the Client has paid since service began, using the CRM records. **ROI-positive** means total Closed Revenue is equal to or greater than total Service Fees paid."),
    h('If the Client is not ROI-positive yet'),
    p("The Client's monthly Service Fee billing **pauses from the next billing date**. Arveno **keeps delivering the services included in the plan**, with no monthly Service Fee, until total Closed Revenue has covered the Service Fees the Client has paid. Arveno re-checks every month. Regular monthly billing resumes on the next billing date after the Client is ROI-positive. **There is no time limit** on this pause, provided the conditions below keep being met. Ad spend, software, and third-party costs keep being paid by the Client during the pause. Fees already paid are not refunded."),
    h('Conditions (the guarantee applies while all of these are met)'),
    num(1, 'The Client logs every closed job as required in the Revenue Logging and Verification clause. Jobs that are not logged that way do not count as Closed Revenue.'),
    num(2, 'Where Google Ads are included, the Client keeps the minimum ad budget written in this Agreement active, with no pause of more than 7 days in a row unless Arveno agrees in writing, and keeps CRM tracking switched on.'),
    num(3, 'The Client keeps the automated follow-up and booking active, or responds to new enquiries within one business day.'),
    num(4, 'The Client provides the account access, information, and approvals Arveno reasonably asks for, and tells Arveno before making big changes to services, pricing, or service area.'),
    num(5, 'The Client keeps Arveno invoices paid on time. The guarantee is suspended while an invoice is more than 14 days overdue.'),
    h('What the guarantee does not promise'),
    p("The ROI Guarantee is about Arveno's monthly Service Fee. It is **not** a promise of any number of leads, calls, jobs, rankings, or amount of revenue, and it is **not** a refund of fees already paid. Results depend on the Client's market, prices, capacity, sales process, and other things outside Arveno's control."),
    p('Support continues no matter what, including during any fee pause and whether or not the guarantee applies.')
  ]
};

const LOGGING_CLAUSE = {
  title: 'Revenue Logging and Verification',
  blocks: [
    p("The Client will, for the Client's own benefit and so that advertising and follow-up can be improved, log every closed job in the agreed CRM accurately and on time. For every job closed from an Arveno-sourced lead, the Client will enter the job value in the CRM and attach the signed customer contract (or other signed accepted quote) **within 7 days of signing**. Logging closed outcomes lets Arveno (and, where connected, the Client's Google Ads or Meta account) learn which enquiries became paying jobs, so future leads can be better targeted."),
    p('Only Eligible Jobs that have been logged with a job value, and for which the signed contract is attached (or provided when reasonably requested), count as Closed Revenue toward the ROI Guarantee. A job that is not logged, or is logged without a value or without the signed contract, does not count.'),
    p("The Client agrees that Arveno's team may contact customers or leads recorded in the CRM, reasonably and professionally, to confirm whether a job was booked or closed and its approximate value. Arveno may do this on the Client's behalf only for verification, in line with applicable privacy laws, and never to market to the Client's customers."),
    p("If a job's value is under-reported, left out, or falsified, or a closed job is not logged, the ROI Guarantee (if included) ends for the account, and Arveno may terminate the Services and this Agreement, including the systems Arveno set up for the Client, by written notice. Accrued fees remain payable."),
    p('For other missed logging or records obligations, or other missed guarantee conditions, Arveno will give written notice and the Client will have **10 business days** to correct the issue before that miss is treated as a condition failure (and, if the ROI Guarantee is included, before the guarantee ends).')
  ]
};

const closingClauses = (roi) => [
  { title: 'Client Responsibilities', blocks: [p('The Client will provide timely account access, accurate business details and licensed materials; review work promptly; respond to leads within one business day; log outcomes as required in this Agreement; and pay advertising platforms directly. Client-caused delays extend delivery dates and guarantee periods. The Client is responsible for supplied materials and will cover Arveno for third-party claims arising from them.')] },
  { title: 'Ownership and Confidentiality', blocks: [p("The Client owns its accounts, domain, lead data, and custom work paid in full. Arveno retains its existing tools, templates, and processes. Each party will protect the other's non-public business information. Arveno may identify the Client and report results as a case study unless the Client opts out in writing.")] },
  { title: 'Results and Liability', blocks: [p(`${roi ? 'Except for an express guarantee in this Agreement, ' : ''}Arveno does not promise specific lead volume, rankings, cost per lead, or revenue. Platforms control their policies, algorithms, and prices. Neither party is liable for indirect or consequential loss. **Arveno's total liability is limited to the fees paid in the three months before the claim.**`)] },
  { title: 'General', blocks: [p('Ontario and applicable federal Canadian law govern. This Agreement replaces prior discussions about these Services. Changes must be written and signed by both parties. If one term is unenforceable, the rest remains in effect. Electronic signatures are binding.')] }
];

function buildVariant(f, discounted) {
  const pkg = PACKAGES[f.package_key];
  const fee = fees(f, discounted);
  const m = (cents) => money(cents, f.currency);
  const logging = f.services.some((key) => ['crm', 'reporting'].includes(key)) || f.roi_guarantee;
  const clauses = [
    partiesClause(f, pkg),
    scopeClause(f, fee),
    feesClause(f, pkg, fee),
    ...(f.roi_guarantee ? [ROI_CLAUSE] : []),
    ...(logging ? [LOGGING_CLAUSE] : []),
    ...closingClauses(f.roi_guarantee)
  ].map((clause, i) => ({ n: i + 1, ...clause }));
  const capital = (text) => text[0].toUpperCase() + text.slice(1);
  const summary = [
    ...(pkg ? [['Package', pkg.name]] : []),
    ['Monthly fee', m(fee.monthly_cents)],
    [fee.discount_applied ? 'Regular setup fee' : 'Setup fee', fee.regular_setup_cents ? m(fee.regular_setup_cents) : 'None'],
    ...(fee.discount_applied ? [['Discounted setup fee', m(fee.setup_due_cents)]] : []),
    ...(fee.regular_setup_cents ? [['Setup schedule', capital(schedule(f, fee))]] : []),
    ['Term', TERMS[f.term] || '[term]'],
    ...(hasAds(f) ? [['Minimum ad budget', capital(adBudget(f))]] : []),
    ...(f.include_setup_promise ? [['7-day setup promise', 'Included']] : []),
    ...(f.roi_guarantee ? [['ROI Guarantee', 'Included']] : []),
    ['Currency', f.currency]
  ].map(([label, value]) => ({ label, value }));
  return { fees: fee, summary, clauses };
}

/**
 * The document frozen at Create. When a setup offer applies it also holds the regular-fee
 * version, so a client who signs after the deadline sees and signs the right terms.
 */
export function buildAgreement(f, { reference = 'Draft', signer } = {}) {
  const offerVariant = f.discount_on && f.regular_setup_fee > 0;
  return {
    version: 1,
    title: 'Marketing Services Agreement',
    reference,
    agency: AGENCY,
    client: {
      business_name: f.business_name, contact_name: f.contact_name, contact_title: f.contact_title,
      email: f.email, phone: f.phone, address: f.client_address
    },
    package: { key: f.package_key, name: PACKAGES[f.package_key]?.name || CUSTOM_NAME },
    currency: f.currency,
    signer: signer || { key: f.signer_key, ...SIGNERS[f.signer_key] },
    offer_deadline: offerVariant ? f.discount_deadline : null,
    variants: {
      ...(offerVariant ? { offer: buildVariant(f, true) } : {}),
      regular: buildVariant(f, false)
    }
  };
}

/** Which frozen version applies right now. */
export const activeVariant = (snapshot, now = new Date()) =>
  (snapshot.offer_deadline && easternDate(now) <= snapshot.offer_deadline ? 'offer' : 'regular');

/** Stable JSON (sorted keys): jsonb does not keep key order, and the hash must survive storage. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export const normalizeName = (value) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
