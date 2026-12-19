import React, { useEffect, useRef, useState } from 'react';
import { Link, Loaded, api, go, useData, usePortal } from './main.jsx';
import { Agreement, Notice } from './shared.jsx';
import { CONTRACT_STATUS, DRIVE_STATUS, EVENTS, Tag, dateTime, day, money } from './format.jsx';

export function LinkBox({ link }) {
  const [copied, setCopied] = useState(false);
  const input = useRef(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); } catch { input.current.select(); document.execCommand('copy'); }
    setCopied(true);
  };
  return (
    <>
      {link.email && (link.email.sent ? <Notice tone="good">Emailed to {link.email.to}.</Notice>
        : <Notice tone="error">The email to {link.email.to} was not sent: {link.email.error} Copy the link and send it yourself.</Notice>)}
      {link.warning && <Notice tone="warn">{link.warning}</Notice>}
      <div className="linkbox">
        <input ref={input} readOnly value={link.url} aria-label="Signing link" onFocus={(e) => e.target.select()} />
        <button type="button" className="button primary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <p className="muted">Expires {link.expires_label}. Copy it now: the link is shown only until you reload or sign out.</p>
    </>
  );
}

const CONFIRM = {
  email: ['Email the client a signing link?', 'The link lasts 7 days. Any link you already sent stops working.', 'Send email'],
  renew: ['Create a new signing link?', 'The new link lasts 7 days. Any link you already sent stops working.', 'Create new link'],
  revoke: ['Revoke this link?', 'The client can no longer open it.', 'Revoke link'],
  void: ['Void this agreement?', 'It can no longer be signed. This cannot be undone.', 'Void agreement']
};

function ActionsDialog({ contract, reload, onClose }) {
  const { config, links, saveLink } = usePortal();
  const dialog = useRef(null);
  const [step, setStep] = useState('');
  const [state, setState] = useState({ busy: false, error: '', done: '' });
  const { id, status } = contract;
  useEffect(() => { dialog.current.showModal(); }, []);

  const run = async (action, after, body) => {
    setState({ busy: true, error: '', done: '' });
    try {
      const result = await api(`contracts/${id}/${action}`, 'POST', body);
      setState({ busy: false, error: '', done: '' });
      after(result);
    } catch (error) {
      setState({ busy: false, error: error.message, done: '' });
    }
  };
  const linking = ['renew', 'email'].includes(step);
  const confirmed = () => run(linking ? 'renew' : step, (result) => {
    if (linking) { saveLink(result); setStep('link'); } else onClose();
    reload();
  }, step === 'email' ? { email: true } : undefined);
  const unsigned = ['sent', 'viewed', 'expired', 'revoked'].includes(status);
  const open = ['sent', 'viewed'].includes(status);

  let content;
  if (step === 'link') {
    content = <>
      <h2>Signing link</h2>
      {links[id] ? <LinkBox link={links[id]} /> : <p>For security, only a fingerprint of the link is stored, so it cannot be shown again. Create a new link to get one you can copy.</p>}
      <div className="stack">
        {!links[id] && <button className="button primary" onClick={() => setStep('renew')}>Create new link</button>}
        <button className="button" onClick={onClose}>Done</button>
      </div>
    </>;
  } else if (step) {
    const [title, text, label] = CONFIRM[step];
    content = <>
      <h2>{title}</h2>
      <p>{step === 'revoke' && status === 'signed' ? 'The client can no longer download their signed copy from it. The agreement stays signed.' : text}</p>
      {step === 'email' && <p><strong>To:</strong> {contract.client_email}</p>}
      <div className="stack">
        <button className={`button ${linking ? 'primary' : 'danger'}`} onClick={confirmed} disabled={state.busy}>{state.busy ? 'Working…' : label}</button>
        <button className="button" onClick={() => setStep('')}>Back</button>
      </div>
    </>;
  } else {
    content = <>
      <h2>{contract.business_name}</h2>
      <p className="muted">{contract.reference}, {contract.package_name || 'Custom'}</p>
      <div className="stack">
        {status === 'draft' && <button className="button primary" onClick={() => go(`/admin/new?draft=${id}`)}>Continue draft</button>}
        {open && <button className="button primary" onClick={() => setStep('link')}>Copy sign link</button>}
        {unsigned && !config.system.email_problem && <button className="button" onClick={() => setStep('email')}>Email signing link</button>}
        {unsigned && <button className="button" onClick={() => setStep('renew')}>Renew link</button>}
        {status === 'signed' && <a className="button primary" href={`/api/admin/contracts/${id}/pdf`} download>Download signed PDF</a>}
        {contract.drive_link && <a className="button" href={contract.drive_link} target="_blank" rel="noreferrer">Open PDF in Drive</a>}
        {contract.drive_doc_link && <a className="button" href={contract.drive_doc_link} target="_blank" rel="noreferrer">Open Google Doc</a>}
        {status === 'signed' && config.system.drive && contract.drive_status !== 'uploaded'
          && <button className="button" disabled={state.busy} onClick={() => run('drive', (r) => { setState({ busy: false, error: r.errors[0] || '', done: r.errors[0] ? '' : 'Filed in Google Drive.' }); reload(); })}>{state.busy ? 'Retrying…' : 'Retry Drive filing'}</button>}
        <button className="button" disabled={state.busy} onClick={() => run('duplicate', (draft) => go(`/admin/new?draft=${draft.id}`))}>Duplicate as a new draft</button>
        {['sent', 'viewed', 'expired', 'signed'].includes(status) && !contract.link_revoked_at && <button className="button danger" onClick={() => setStep('revoke')}>Revoke link</button>}
        {(status === 'draft' || open) && <button className="button danger" onClick={() => setStep('void')}>Void</button>}
        <button className="button" onClick={onClose}>Close</button>
      </div>
    </>;
  }
  return (
    <dialog ref={dialog} onClose={onClose}>
      {content}
      {state.error && <Notice tone="error" style={{ margin: '14px 0 0' }}>{state.error}</Notice>}
      {state.done && <Notice tone="good" style={{ margin: '14px 0 0' }}>{state.done}</Notice>}
    </dialog>
  );
}

export function Actions({ contract, reload }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="button small" onClick={() => setOpen(true)} aria-label={`Actions for ${contract.reference}`}>Actions</button>
    {open && <ActionsDialog contract={contract} reload={reload} onClose={() => setOpen(false)} />}
  </>;
}

export function ContractTable({ contracts, reload, showClient = true }) {
  return (
    <div className="table"><table>
      <thead><tr><th>Reference</th>{showClient && <th>Client</th>}<th>Plan</th><th>Monthly</th><th>Setup due</th><th>Status</th><th>Created</th><th>Link expires</th><th>Signed</th><th>Drive</th><th><span className="muted">Actions</span></th></tr></thead>
      <tbody>
        {contracts.map((k) => (
          <tr key={k.id}>
            <td data-label="Reference" className="num"><Link to={`/admin/contracts/${k.id}`}><strong>{k.reference}</strong></Link></td>
            {showClient && <td data-label="Client">{k.client_id ? <Link to={`/admin/clients/${k.client_id}`}>{k.business_name}</Link> : k.business_name}</td>}
            <td data-label="Plan">{k.package_name}</td>
            <td data-label="Monthly" className="num">{money(k.monthly_fee, k.currency)}</td>
            <td data-label="Setup due" className="num">{money(k.setup_fee_due, k.currency)}</td>
            <td data-label="Status"><Tag value={k.status} labels={CONTRACT_STATUS} /></td>
            <td data-label="Created" className="num">{day(k.created_at)}</td>
            <td data-label="Link expires" className="num">{['sent', 'viewed', 'expired'].includes(k.status) ? day(k.token_expires_at) : ''}</td>
            <td data-label="Signed" className="num">{day(k.signed_at)}</td>
            <td data-label="Drive">{k.status === 'signed' && (k.drive_link
              ? <a href={k.drive_link} target="_blank" rel="noreferrer">{DRIVE_STATUS[k.drive_status]}</a> : <Tag value={k.drive_status || 'failed'} labels={DRIVE_STATUS} />)}</td>
            <td data-label="Actions"><span className="actions">
              {k.status === 'signed' && <a className="button small" href={`/api/admin/contracts/${k.id}/pdf`} download>PDF</a>}
              <Actions contract={k} reload={reload} />
            </span></td>
          </tr>
        ))}
        {!contracts.length && <tr><td className="empty" colSpan="11">No contracts yet.</td></tr>}
      </tbody>
    </table></div>
  );
}

export function Contracts() {
  const source = useData('contracts');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  return (
    <>
      <div className="head"><h1>Contracts</h1><Link className="button primary" to="/admin/new">New contract</Link></div>
      <div className="filters">
        <label className="field">Search<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <label className="field">Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{Object.entries(CONTRACT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      </div>
      <Loaded source={source}>{(all) => (
        <ContractTable reload={source.reload} contracts={all.filter((k) => (!status || k.status === status)
          && `${k.reference} ${k.business_name} ${k.package_name}`.toLowerCase().includes(search.trim().toLowerCase()))} />
      )}</Loaded>
    </>
  );
}

export function ContractPage({ id }) {
  const source = useData(`contracts/${id}`);
  const { links } = usePortal();
  return (
    <Loaded source={source}>{({ contract, agreement, events }) => (
      <>
        <p><Link to="/admin/contracts">All contracts</Link></p>
        <div className="head">
          <div><h1>{contract.business_name}</h1><p>{contract.reference} <Tag value={contract.status} labels={CONTRACT_STATUS} /></p></div>
          <Actions contract={contract} reload={source.reload} />
        </div>
        {links[id] && ['sent', 'viewed'].includes(contract.status) && <section className="panel"><h2>Signing link</h2><LinkBox link={links[id]} /></section>}
        <div className="two">
          {agreement ? <Agreement agreement={agreement} /> : <section className="panel"><p>This is a draft. Nothing has been sent.</p><Link className="button primary" to={`/admin/new?draft=${id}`}>Continue draft</Link></section>}
          <div>
            <section className="panel">
              <h2>Details</h2>
              <dl className="details">
                <dt>Client</dt><dd>{contract.client_id ? <Link to={`/admin/clients/${contract.client_id}`}>{contract.business_name}</Link> : contract.business_name}</dd>
                <dt>Monthly fee</dt><dd>{money(contract.monthly_fee, contract.currency)}</dd>
                <dt>Setup due</dt><dd>{money(contract.setup_fee_due, contract.currency)}</dd>
                {contract.token_expires_at && contract.status !== 'signed' && <><dt>Link expires</dt><dd>{dateTime(contract.token_expires_at)}</dd></>}
                {contract.signed_at && <><dt>Signed</dt><dd>{dateTime(contract.signed_at)} by {contract.signer_typed_name}</dd>
                  <dt>Drive</dt><dd><Tag value={contract.drive_status || 'failed'} labels={DRIVE_STATUS} /></dd></>}
                {contract.drive_folder_id && <><dt>Folder</dt><dd><a href={`https://drive.google.com/drive/folders/${contract.drive_folder_id}`} target="_blank" rel="noreferrer">Open in Drive</a></dd></>}
                {contract.fields_json.internal_notes && <><dt>Internal notes</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{contract.fields_json.internal_notes}</dd></>}
              </dl>
            </section>
            <section className="panel">
              <h2>History</h2>
              {events.length ? <ul className="rows">{events.map((event, i) => (
                <li key={i}><span>{EVENTS[event.type] || event.type}{event.meta_json.to && ` to ${event.meta_json.to}`}{event.meta_json.errors && <small><br />{event.meta_json.errors[0]}</small>}</span><small>{dateTime(event.created_at)}</small></li>
              ))}</ul> : <p className="muted">No history yet.</p>}
            </section>
          </div>
        </div>
      </>
    )}</Loaded>
  );
}
