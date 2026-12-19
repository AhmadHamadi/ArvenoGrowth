import React, { useState } from 'react';
import { Link, Loaded, api, go, useData, usePortal } from './main.jsx';
import { Notice } from './shared.jsx';
import { ContractTable } from './Contracts.jsx';
import { CLIENT_STATUS, Tag, day } from './format.jsx';

function ClientForm({ client = {}, onSaved, onCancel }) {
  const [form, setForm] = useState({
    business_name: '', contact_name: '', contact_title: 'Owner', email: '', phone: '', client_address: '', status: 'lead', notes: '', ...client
  });
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (key, label, props = {}) => (
    <label className={`field ${props.full ? 'full' : ''}`}>{label}
      <input type={props.type || 'text'} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} aria-invalid={Boolean(problem?.body.errors?.[key])} />
    </label>
  );
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await onSaved(await api(client.id ? `clients/${client.id}` : 'clients', client.id ? 'PATCH' : 'POST', form));
    } catch (error) { setProblem(error); }
    setBusy(false);
  };
  return (
    <form className="panel" onSubmit={submit} noValidate>
      <h2>{client.id ? 'Edit client' : 'New client'}</h2>
      <div className="grid">
        {field('business_name', 'Business name')}{field('contact_name', 'Contact name')}
        {field('contact_title', 'Title')}{field('email', 'Email', { type: 'email' })}
        {field('phone', 'Phone', { type: 'tel' })}
        <label className="field">Status<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>{Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {field('client_address', 'Address (optional)', { full: true })}
        <label className="field full">Notes<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
      </div>
      {problem && <Notice tone="error" style={{ marginTop: 14 }}>{problem.message}</Notice>}
      <div className="actions" style={{ marginTop: 16 }}>
        <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Save client'}</button>
        <button type="button" className="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function Clients() {
  const source = useData('clients');
  const { config } = usePortal();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [adding, setAdding] = useState(false);
  const names = Object.fromEntries([...config.packages, { key: 'custom', name: 'Custom' }].map((p) => [p.key, p.name]));
  return (
    <>
      <div className="head"><h1>Clients</h1><button className="button primary" onClick={() => setAdding(true)}>New client</button></div>
      {adding && <ClientForm onSaved={(client) => go(`/admin/clients/${client.id}`)} onCancel={() => setAdding(false)} />}
      <div className="filters">
        <label className="field">Search<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <label className="field">Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <Loaded source={source}>{(clients) => {
        const shown = clients.filter((c) => (!status || c.status === status)
          && [c.business_name, c.contact_name, c.email, c.phone].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
        return (
          <div className="table"><table>
            <thead><tr><th>Business</th><th>Contact</th><th>Email</th><th>Phone</th><th>Status</th><th>Packages</th><th>Contracts</th><th>Last activity</th></tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id}>
                  <td data-label="Business"><Link to={`/admin/clients/${c.id}`}><strong>{c.business_name}</strong></Link></td>
                  <td data-label="Contact">{c.contact_name}</td>
                  <td data-label="Email">{c.email && <a href={`mailto:${c.email}`}>{c.email}</a>}</td>
                  <td data-label="Phone">{c.phone}</td>
                  <td data-label="Status"><Tag value={c.status} labels={CLIENT_STATUS} /></td>
                  <td data-label="Packages">{c.packages.map((key) => names[key]).filter(Boolean).join(', ')}</td>
                  <td data-label="Contracts" className="num">{c.contract_count}</td>
                  <td data-label="Last activity" className="num">{day(c.last_activity)}</td>
                </tr>
              ))}
              {!shown.length && <tr><td className="empty" colSpan="8">{clients.length ? 'No clients match that search.' : 'No clients yet. Add one, or create a contract and the client is added for you.'}</td></tr>}
            </tbody>
          </table></div>
        );
      }}</Loaded>
    </>
  );
}

export function ClientPage({ id }) {
  const source = useData(`clients/${id}`);
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState('');
  const setStatus = async (event) => {
    setProblem('');
    try { await api(`clients/${id}`, 'PATCH', { status: event.target.value }); } catch (error) { setProblem(error.message); }
    source.reload();
  };
  return (
    <Loaded source={source}>{({ client, contracts }) => (
      <>
        <p><Link to="/admin/clients">All clients</Link></p>
        <div className="head">
          <h1>{client.business_name}</h1>
          <div className="actions">
            <button className="button" onClick={() => setEditing(true)}>Edit details</button>
            <Link className="button primary" to={`/admin/new?client=${id}`}>New contract</Link>
          </div>
        </div>
        {problem && <Notice tone="error">{problem}</Notice>}
        {editing ? <ClientForm client={client} onSaved={async () => { await source.reload(); setEditing(false); }} onCancel={() => setEditing(false)} /> : (
          <section className="panel two">
            <dl className="details">
              <dt>Contact</dt><dd>{[client.contact_name, client.contact_title].filter(Boolean).join(', ')}</dd>
              <dt>Email</dt><dd>{client.email ? <a href={`mailto:${client.email}`}>{client.email}</a> : 'Not added'}</dd>
              <dt>Phone</dt><dd>{client.phone ? <a href={`tel:${client.phone}`}>{client.phone}</a> : 'Not added'}</dd>
              <dt>Address</dt><dd>{client.client_address || 'Not added'}</dd>
              <dt>Notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{client.notes || 'None'}</dd>
              {client.drive_folder_id && <><dt>Drive</dt><dd><a href={`https://drive.google.com/drive/folders/${client.drive_folder_id}`} target="_blank" rel="noreferrer">Open client folder</a></dd></>}
            </dl>
            <label className="field">Status<select value={client.status} onChange={setStatus}>{Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          </section>
        )}
        <h2 style={{ margin: '26px 0 12px' }}>Contracts</h2>
        <ContractTable contracts={contracts} reload={source.reload} showClient={false} />
      </>
    )}</Loaded>
  );
}
