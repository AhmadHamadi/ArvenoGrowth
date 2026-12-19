import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import brand from '../brand-config.json';
import { Agreement, Brand, Notice, SignaturePad, request } from '../admin/shared.jsx';
import '../admin/portal.css';

const token = window.location.pathname.split('/')[2] || '';
const api = `/api/sign/${encodeURIComponent(token)}`;
const longDate = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });

function Message({ title, children }) {
  return (
    <main className="message">
      <h1>{title}</h1>
      <p>{children}</p>
      <p className="muted">Questions? <a href={`mailto:${brand.contactEmail}`}>{brand.contactEmail}</a> or <a href="tel:+12894891167">(289) 489-1167</a></p>
    </main>
  );
}

function AgencySignature({ data }) {
  const { signer } = data.agreement;
  return (
    <div className="signed-by">
      {data.agency_signature
        ? <img src={data.agency_signature} alt={`Signature of ${signer.name}`} />
        : <span className="script">{signer.name}</span>}
      <p><strong>{signer.name}</strong><br />{signer.title}<br />{new Date(signer.signed_at).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'America/Toronto' })}</p>
    </div>
  );
}

function SignForm({ data, onSigned, onStale }) {
  const { client, signer, variant } = data.agreement;
  const [form, setForm] = useState({ typed_name: '', typed_business: '', consent: false });
  const [signature, setSignature] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => {
    setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value });
    if (error?.field === key) setError(null);
  };
  const drawn = (image) => {
    setSignature(image);
    if (image) setError((shown) => (shown?.field === 'signature' ? null : shown));
  };
  const invalid = (field) => error?.field === field;

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!signature) return setError({ field: 'signature', message: 'Draw your signature before signing.' });
    setBusy(true);
    setError(null);
    try {
      onSigned(await request(api, { method: 'POST', body: { ...form, signature, variant } }));
    } catch (problem) {
      if (['reload', 'signed', 'expired', 'closed'].includes(problem.body.state)) onStale(problem);
      else setError({ field: problem.body.field, message: problem.message });
      setBusy(false);
    }
  };

  return (
    <form className="sign-form" onSubmit={submit} noValidate>
      <h2>Sign the agreement</h2>
      <p>{signer.name} has already signed for {brand.name}. Add your signature below.</p>
      <AgencySignature data={data} />
      <span className="label">Your signature</span>
      <SignaturePad onChange={drawn} label="Signature area. Draw with a mouse or your finger." invalid={invalid('signature')} />
      <label className="field">Your full name
        <input value={form.typed_name} onChange={set('typed_name')} autoComplete="name" aria-invalid={invalid('typed_name')} />
      </label>
      <label className="field">Business name
        <input value={form.typed_business} onChange={set('typed_business')} autoComplete="organization" aria-invalid={invalid('typed_business')} aria-describedby="business-hint" />
        <small id="business-hint">Type it as it appears in the agreement: {client.business_name}</small>
      </label>
      <label className="field">Date
        <input value={longDate(data.today)} readOnly />
      </label>
      <label className="check">
        <input type="checkbox" checked={form.consent} onChange={set('consent')} aria-invalid={invalid('consent')} />
        <span>I have read this agreement, I am authorized to sign for {client.business_name}, and I agree to use electronic signatures.</span>
      </label>
      {error && <Notice tone="error">{error.message}</Notice>}
      <button className="button primary wide" disabled={busy}>{busy ? 'Signing…' : 'Sign agreement'}</button>
      <p className="muted">This link works until {data.expires_label}.</p>
    </form>
  );
}

function Signed({ data, fresh }) {
  const top = useRef(null);
  useEffect(() => { if (fresh) { window.scrollTo(0, 0); top.current?.focus(); } }, [fresh]);
  return (
    <section className="signed-panel" ref={top} tabIndex="-1">
      <h1>{fresh ? 'Signed. Thank you.' : `This agreement was signed on ${data.signed_label}`}</h1>
      <p>{fresh ? `Signed on ${data.signed_label}. ` : ''}Download a copy for your records. It includes both signatures and the audit certificate.</p>
      <a className="button primary" href={`${api}/pdf`} download>Download signed PDF</a>
    </section>
  );
}

function SignPage() {
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState(null);
  const [fresh, setFresh] = useState(false);
  const [changed, setChanged] = useState('');

  const load = () => request(api).then(setData, setProblem);
  useEffect(() => { load(); }, []);

  const stale = async (error) => {
    setChanged(error.message);
    await load();
    window.scrollTo(0, 0);
  };

  let content;
  if (problem) {
    const titles = { 404: 'Agreement not found', 410: problem.body.state === 'expired' ? 'This link has expired' : 'This link is closed' };
    content = <Message title={titles[problem.status] || 'We could not open this agreement'}>{problem.message}</Message>;
  } else if (!data) {
    content = <main className="message" aria-busy="true"><p>Opening your agreement…</p></main>;
  } else {
    content = (
      <main className="sign-page">
        {changed && data.state === 'open' && <Notice tone="warn">{changed}</Notice>}
        {data.state === 'signed' && <Signed data={data} fresh={fresh} />}
        <Agreement agreement={data.agreement} />
        {data.state === 'open' && (
          <SignForm key={data.agreement.variant} data={data} onSigned={(next) => { setFresh(true); setData(next); }} onStale={stale} />
        )}
      </main>
    );
  }
  return (
    <>
      <header className="sign-top"><Brand note="Agreement" /></header>
      {content}
    </>
  );
}

createRoot(document.getElementById('root')).render(<SignPage />);
