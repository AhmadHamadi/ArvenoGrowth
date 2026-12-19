import React, { useState } from 'react';
import { api, usePortal } from './main.jsx';
import { Notice, SignaturePad } from './shared.jsx';

/** Any picture becomes a PNG small enough to store and embed. */
async function toPng(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 900 / image.width, 400 / image.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

function SignatureCard({ signer }) {
  const { loadConfig } = usePortal();
  const [drawing, setDrawing] = useState(false);
  const [image, setImage] = useState(null);
  const [stamp, setStamp] = useState(Date.now());
  const [error, setError] = useState('');
  const run = async (work) => {
    setError('');
    try {
      await work();
      await loadConfig();
      setStamp(Date.now());
      setDrawing(false);
      setImage(null);
    } catch (problem) { setError(problem.message || 'That image could not be read.'); }
  };
  const save = (data) => api(`signatures/${signer.key}`, 'PUT', { image: data });
  return (
    <section className="panel">
      <h2>{signer.name}</h2>
      {drawing ? <SignaturePad onChange={setImage} label={`Draw the signature of ${signer.name}`} /> : (
        <div className="sig-preview">{signer.has_signature ? <img src={`/api/admin/signatures/${signer.key}?v=${stamp}`} alt={`Saved signature of ${signer.name}`} /> : <span className="script">{signer.name}</span>}</div>
      )}
      {!drawing && !signer.has_signature && <p className="muted">No signature saved. Agreements use this script-style name.</p>}
      {error && <Notice tone="error">{error}</Notice>}
      <div className="actions">
        {drawing ? <>
          <button className="button primary small" disabled={!image} onClick={() => run(() => save(image))}>Save signature</button>
          <button className="button small" onClick={() => setDrawing(false)}>Cancel</button>
        </> : <>
          <button className="button small" onClick={() => setDrawing(true)}>Draw</button>
          <label className="button small">Upload<input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (file) run(async () => save(await toPng(file))); }} /></label>
          {signer.has_signature && <button className="button small danger" onClick={() => run(() => api(`signatures/${signer.key}`, 'DELETE'))}>Remove</button>}
        </>}
      </div>
    </section>
  );
}

export function Settings() {
  const { config, loadConfig } = usePortal();
  const [form, setForm] = useState(config.settings);
  const [message, setMessage] = useState(null);
  const offer = (patch) => setForm({ ...form, offer: { ...form.offer, ...patch } });
  const submit = async (event) => {
    event.preventDefault();
    try {
      await api('settings', 'PUT', form);
      await loadConfig();
      setMessage({ tone: 'good', text: 'Settings saved. They apply to new contracts only.' });
    } catch (error) { setMessage({ tone: 'error', text: error.message }); }
  };
  return (
    <>
      <div className="head"><h1>Settings</h1></div>
      <form className="panel" onSubmit={submit}>
        <h2>Contract defaults</h2>
        <div className="grid">
          <label className="field">Default Arveno signer<select value={form.default_signer} onChange={(e) => setForm({ ...form, default_signer: e.target.value })}>{config.signers.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></label>
          <label className="field">Setup-offer percent<input inputMode="decimal" value={form.offer.percent} onChange={(e) => offer({ percent: e.target.value })} /></label>
          <label className="field">Offer deadline<input type="date" value={form.offer.deadline} onChange={(e) => offer({ deadline: e.target.value })} /><small>The starting date for new contracts. You can change it on each one.</small></label>
          <label className="check"><input type="checkbox" checked={form.offer.enabled} onChange={(e) => offer({ enabled: e.target.checked })} /><span>Offer enabled<small>New contracts start with the discount on until the deadline.</small></span></label>
        </div>
        {message && <Notice tone={message.tone} style={{ marginTop: 14 }}>{message.text}</Notice>}
        <button className="button primary" style={{ marginTop: 16 }}>Save settings</button>
      </form>
      <h2 style={{ margin: '26px 0 12px' }}>Arveno signatures</h2>
      <div className="two" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(320px,100%),1fr))' }}>{config.signers.map((s) => <SignatureCard key={s.key} signer={s} />)}</div>
    </>
  );
}
