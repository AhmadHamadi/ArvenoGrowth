import React, { useEffect, useRef, useState } from 'react';
import { Link, api, go, usePortal } from './main.jsx';
import { Agreement, Notice } from './shared.jsx';
import { LinkBox } from './Contracts.jsx';
import { setLines, setPrice, setTotal } from './pricing.js';

function starting(config) {
  return {
    client_id: null, business_name: '', contact_name: '', contact_title: 'Owner', email: '', phone: '', client_address: '',
    lines: [], min_ad_budget: '',
    currency: 'USD', monthly_fee: '', regular_setup_fee: '', payment_schedule: 'full',
    discount_on: config.offer_default_on, discount_percent: String(config.settings.offer.percent), custom_setup_fee: '', discount_deadline: config.settings.offer.deadline,
    term: 'month_to_month', agreement_date: config.today, setup_start_date: '', early_termination: 'none', early_termination_amount: '',
    roi_guarantee: false, include_setup_promise: false, signer_key: config.settings.default_signer, internal_notes: ''
  };
}

/** Saved drafts hold typed values; the form works with text. */
const fromDraft = (saved) => Object.fromEntries(Object.entries(saved).map(([key, value]) => {
  if (key === 'lines') return [key, value.map((line) => ({ ...line, setup: String(line.setup ?? ''), monthly: String(line.monthly ?? '') }))];
  if (typeof value === 'number') return [key, String(value)];
  return [key, value ?? (key === 'client_id' ? null : '')];
}));

export function NewContract() {
  const { config } = usePortal();
  const params = new URLSearchParams(window.location.search);
  const [draftId, setDraftId] = useState(params.get('draft'));
  const [form, setForm] = useState(() => starting(config));
  const [ready, setReady] = useState(!params.get('draft') && !params.get('client'));
  const [preview, setPreview] = useState(null);
  const [problem, setProblem] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState('');
  const [link, setLink] = useState(null);
  const { saveLink } = usePortal();
  const top = useRef(null);

  useEffect(() => {
    const draft = params.get('draft');
    const client = params.get('client');
    const load = async () => {
      if (draft) {
        const { contract } = await api(`contracts/${draft}`);
        if (contract.status !== 'draft') return go(`/admin/contracts/${draft}`);
        setForm((f) => ({ ...f, ...fromDraft(contract.fields_json) }));
      } else if (client) {
        const { client: c } = await api(`clients/${client}`);
        setForm((f) => ({ ...f, client_id: c.id, business_name: c.business_name, contact_name: c.contact_name, contact_title: c.contact_title, email: c.email, phone: c.phone, client_address: c.client_address }));
      }
      setReady(true);
    };
    if (draft || client) load().catch(setProblem);
  }, []);

  // Typing the name of an existing client fills in the rest.
  const [clients, setClients] = useState([]);
  useEffect(() => { api('clients').then(setClients, () => {}); }, []);
  const nameClient = (name) => {
    const known = clients.find((c) => c.business_name.toLowerCase() === name.trim().toLowerCase());
    update(known ? { client_id: known.id, business_name: known.business_name, contact_name: known.contact_name, contact_title: known.contact_title || 'Owner', email: known.email, phone: known.phone, client_address: known.client_address }
      : { client_id: null, business_name: name });
  };

  // The server builds the preview with the same code that freezes the agreement.
  const latest = useRef(0);
  useEffect(() => {
    if (!ready || link) return undefined;
    const ticket = ++latest.current;
    const timer = setTimeout(() => {
      api('contracts/preview', 'POST', form).then((result) => {
        if (ticket !== latest.current) return;
        setPreview(result.agreement);
        setErrors((shown) => Object.fromEntries(Object.keys(shown).filter((k) => result.errors[k]).map((k) => [k, result.errors[k]])));
      }, (error) => { if (ticket === latest.current) setProblem(error); });
    }, 250);
    return () => clearTimeout(timer);
  }, [form, ready, link]);

  const has = (service) => form.lines.some((line) => line.key === service);
  // Added services can have either kind of price; listed ones only where they have that work.
  const offers = (line, column) => !line.key || config.services.find((s) => s.key === line.key)[column].length > 0;
  const hasSetup = Number(form.regular_setup_fee.replace(/[$,\s]/g, '')) > 0;
  const fixed = ['3', '6', '12'].includes(form.term);
  const update = (patch) => { setSaved(''); setForm((f) => ({ ...f, ...patch })); };
  const newLine = (key = '') => ({ key, setup: '', monthly: '', ...(key ? {} : { name: '', detail: '' }) });
  const inOrder = (keys) => config.services.filter((s) => keys.includes(s.key)).map((s) => form.lines.find((line) => line.key === s.key) || newLine(s.key));
  const own = form.lines.filter((line) => !line.key);
  const toggleService = (key, on, extra = {}) => update({
    ...setLines(form, [...inOrder(config.services.map((s) => s.key).filter((k) => (k === key ? on : has(k)))), ...own], offers), ...extra
  });
  const editLine = (index, patch) => update({ lines: form.lines.map((line, i) => (i === index ? { ...line, ...patch } : line)) });
  const linePrices = (index) => (
    <div className="line-prices">{[['setup', 'Setup price'], ['monthly', 'Monthly price']].filter(([column]) => offers(form.lines[index], column)).map(([column, label]) => (
      <label className="field" key={column}>{label}<input inputMode="decimal" placeholder="Included" value={form.lines[index][column]} onChange={(e) => update(setPrice(form, index, column, e.target.value))} /></label>
    ))}</div>
  );
  const bind = (key) => ({
    value: form[key], 'aria-invalid': Boolean(errors[key]),
    onChange: (e) => update({ [key]: e.target.value })
  });
  const tick = (key) => ({ type: 'checkbox', checked: Boolean(form[key]), onChange: (e) => update({ [key]: e.target.checked }) });
  const hint = (key, text) => (errors[key] ? <small className="bad">{errors[key]}</small> : text ? <small>{text}</small> : null);
  const input = (key, label, { note, full, ...props } = {}) => (
    <label className={`field ${full ? 'full' : ''}`}>{label}<input {...props} {...bind(key)} />{hint(key, note)}</label>
  );

  const saveDraft = async () => {
    setBusy('draft');
    setProblem(null);
    try {
      const draft = await api(draftId ? `contracts/drafts/${draftId}` : 'contracts/drafts', draftId ? 'PUT' : 'POST', form);
      setDraftId(draft.id);
      setSaved(`Draft ${draft.reference} saved.`);
    } catch (error) { setProblem(error); }
    setBusy('');
  };
  const create = async (email) => {
    setBusy(email ? 'email' : 'create');
    setProblem(null);
    setErrors({});
    try {
      const result = await api('contracts', 'POST', { fields: form, draft_id: draftId, email });
      saveLink(result);
      setLink(result);
      window.scrollTo(0, 0);
    } catch (error) {
      setErrors(error.body?.errors || {});
      setProblem(error);
      requestAnimationFrame(() => (document.querySelector('.builder [aria-invalid=true]') || top.current)?.focus());
    }
    setBusy('');
  };

  if (link) {
    return (
      <>
        <div className="head"><h1>Agreement {link.reference} is ready</h1></div>
        <section className="panel">
          <h2>{link.email?.sent ? 'Waiting for the client to sign' : `Send this link to ${form.contact_name}`}</h2>
          <LinkBox link={link} />
          <div className="actions"><Link className="button" to={`/admin/contracts/${link.id}`}>Open agreement</Link><Link className="button" to="/admin/contracts">All contracts</Link></div>
        </section>
        {preview && <Agreement agreement={{ ...preview, reference: link.reference }} />}
      </>
    );
  }
  if (!ready) return problem ? <Notice tone="error">{problem.message}</Notice> : <p className="muted" aria-busy="true">Loading…</p>;

  const missing = Object.values(errors);
  const canEmail = !config.system.email_problem;
  return (
    <>
      <div className="head"><h1>New contract</h1></div>
      <div className="builder">
        <form onSubmit={(e) => { e.preventDefault(); create(canEmail); }} noValidate>
          <fieldset><legend>1. Client</legend><div className="grid">
            <label className="field">Business name<input {...bind('business_name')} list="known-clients" autoFocus onChange={(e) => nameClient(e.target.value)} />{hint('business_name')}</label>
            <datalist id="known-clients">{clients.map((c) => <option key={c.id} value={c.business_name} />)}</datalist>
            {input('contact_name', 'Contact name')}
            {input('email', 'Email', { type: 'email', note: 'The signing link goes here.' })}{input('phone', 'Phone (optional)', { type: 'tel' })}
          </div></fieldset>

          <fieldset><legend>2. Services</legend>
            <p className="quick"><span className="muted">Tick what they are getting, or start from a package:</span>{config.packages.map((p) => (
              <button type="button" key={p.key} className="button small" aria-pressed={preview?.package.key === p.key} onClick={() => update(setLines(form, [...inOrder(p.services), ...own], offers))}>{p.name}</button>
            ))}</p>
            <div className="services" role="group" aria-label="Services" tabIndex="-1" aria-invalid={Boolean(errors.services)}>
              {[...new Set(config.services.map((s) => s.group))].map((group) => <div key={group}><h3>{group}</h3>
                {config.services.filter((s) => s.group === group).map((s) => (
                  <label className="check" key={s.key}><input type="checkbox" checked={has(s.key)} onChange={(e) => toggleService(s.key, e.target.checked)} /><span>{s.label.replace(/ \(.*\)$/, '')}</span></label>
                ))}</div>)}
            </div>
            {form.lines.map((line, i) => !line.key && (
              <div className="own" key={i}>
                <label className="field">Service name<input value={line.name} onChange={(e) => editLine(i, { name: e.target.value })} /></label>
                <label className="field">What it includes<textarea rows="2" value={line.detail} onChange={(e) => editLine(i, { detail: e.target.value })} /><small>One item per line.</small></label>
                <button type="button" className="link" onClick={() => update(setLines(form, form.lines.filter((_, j) => j !== i), offers))}>Remove this service</button>
              </div>
            ))}
            <p style={{ margin: '14px 0 0' }}><button type="button" className="button small" onClick={() => update(setLines(form, [...form.lines, newLine()], offers))}>Add your own service</button></p>
            {hint('services')}
          </fieldset>

          <fieldset><legend>3. Price</legend><div className="grid">
            <label className="field">Monthly fee<input inputMode="decimal" {...bind('monthly_fee')} onChange={(e) => update(setTotal(form, 'monthly', e.target.value, offers))} />{hint('monthly_fee')}</label>
            <label className="field">Setup fee<input inputMode="decimal" {...bind('regular_setup_fee')} onChange={(e) => update(setTotal(form, 'setup', e.target.value, offers))} />{hint('regular_setup_fee', 'Leave blank for none.')}</label>
            <label className="field">Currency<select {...bind('currency')}><option>USD</option><option>CAD</option></select></label>
            <label className="field">Length<select {...bind('term')} onChange={(e) => update({ term: e.target.value, ...(['3', '6', '12'].includes(e.target.value) ? {} : { early_termination: 'none' }) })}>
              {config.terms.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>{hint('term')}</label>
            {has('google_ads') && input('min_ad_budget', 'Monthly Google ad budget (optional)', { full: true, note: 'Paid by the client to Google. Leave blank to set it later in writing.' })}
            {form.lines.length > 0 && <details className="split full"><summary>Change the price of each service</summary>
              <p className="muted">Prices start as an even split. Change any of them and the total updates.</p>
              {form.lines.map((line, i) => (
                <div key={line.key || `own-${i}`}><strong>{line.key ? config.services.find((s) => s.key === line.key).label : line.name || 'Your own service'}</strong>{linePrices(i)}</div>
              ))}
            </details>}
          </div></fieldset>

          <fieldset><legend>4. Offers (optional)</legend><div className="grid">
            <label className="check full"><input {...tick('include_setup_promise')} aria-invalid={Boolean(errors.include_setup_promise)} /><span>Setup in 7 days, or setup is free{hint('include_setup_promise', 'If setup is late, the setup fee is waived or refunded.')}</span></label>
            <label className="check full"><input {...tick('roi_guarantee')} aria-invalid={Boolean(errors.roi_guarantee)} onChange={(e) => (e.target.checked && !has('crm') ? toggleService('crm', true, { roi_guarantee: true }) : update({ roi_guarantee: e.target.checked }))} />
              <span>ROI Guarantee{hint('roi_guarantee', 'If tracked revenue has not covered the monthly fees after month 3, billing pauses until it does. Not a refund. Adds CRM and lead tracking.')}</span></label>
            {hasSetup && <>
              <label className="check full"><input {...tick('discount_on')} /><span>Setup discount for signing by a date<small>After that date the full setup fee applies.</small></span></label>
              {form.discount_on && <>{input('discount_percent', 'Percent off', { inputMode: 'decimal' })}{input('discount_deadline', 'Must sign by', { type: 'date', note: '11:59 p.m. Eastern.' })}</>}
            </>}
          </div></fieldset>

          <details className="more" open={['agreement_date', 'setup_start_date', 'early_termination_amount', 'custom_setup_fee'].some((key) => errors[key]) || undefined}><summary>More options</summary><div className="grid">
            {input('setup_start_date', 'Setup start date', { type: 'date', note: 'Blank means once they sign and pay.' })}{input('agreement_date', 'Agreement date', { type: 'date' })}
            {hasSetup && <label className="field">Setup payment<select {...bind('payment_schedule')}><option value="full">In full up front</option><option value="installments">Three monthly installments</option></select></label>}
            {hasSetup && form.discount_on && input('custom_setup_fee', 'Discounted setup fee', { inputMode: 'decimal', note: 'Replaces the percent.' })}
            {fixed && <label className="field">Early-termination charge<select {...bind('early_termination')}><option value="none">None</option><option value="one_month">One month's fee</option><option value="custom">Custom amount</option></select></label>}
            {fixed && form.early_termination === 'custom' && input('early_termination_amount', 'Charge amount', { inputMode: 'decimal' })}
            {input('contact_title', 'Contact title')}{input('client_address', 'Client address')}
            <label className="field full">Signs for Arveno<select {...bind('signer_key')}>{config.signers.map((s) => <option key={s.key} value={s.key}>{s.name}, {s.title}</option>)}</select></label>
            <label className="field full">Internal notes<textarea rows="2" {...bind('internal_notes')} /><small>Never shown to the client.</small></label>
          </div></details>
          <div ref={top} tabIndex="-1">
            {problem && (!problem.body?.errors || missing.length > 0) && <Notice tone="error">{problem.message}{missing.length > 0 && <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{missing.map((m) => <li key={m}>{m}</li>)}</ul>}</Notice>}
            {saved && <Notice tone="good">{saved}</Notice>}
          </div>
          <div className="actions">
            {canEmail && <button className="button primary" disabled={Boolean(busy)}>{busy === 'email' ? 'Sending…' : 'Create and email to client'}</button>}
            <button type="button" className={`button ${canEmail ? '' : 'primary'}`} onClick={() => create(false)} disabled={Boolean(busy)}>{busy === 'create' ? 'Creating…' : 'Create link only'}</button>
            <button type="button" className="button" onClick={saveDraft} disabled={Boolean(busy)}>{busy === 'draft' ? 'Saving…' : 'Save draft'}</button>
          </div>
          {!canEmail && <p className="muted" style={{ marginTop: 10 }}>{config.system.email_problem} You can copy the link and send it yourself.</p>}
        </form>
        <div className="preview" role="region" aria-label="Agreement preview" tabIndex="0">{preview ? <Agreement agreement={preview} /> : <p className="muted">Building the preview…</p>}</div>
      </div>
    </>
  );
}
