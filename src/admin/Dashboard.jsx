import React, { useState } from 'react';
import { Link, Loaded, api, useData, usePortal } from './main.jsx';
import { EVENTS, dateTime, money } from './format.jsx';

const DATABASES = { postgres: 'Postgres, connected', pglite: 'Embedded Postgres on this computer' };
const DRIVES = { oauth: 'Connected with Google sign-in', service_account: 'Connected with a service account' };

function FilingAlert({ alert, onDone }) {
  const { config } = usePortal();
  const [state, setState] = useState({ busy: false, message: '' });
  const retry = async () => {
    setState({ busy: true, message: '' });
    try {
      const result = await api(`contracts/${alert.id}/drive`, 'POST');
      setState({ busy: false, message: result.errors[0] || '' });
      onDone();
    } catch (error) {
      setState({ busy: false, message: error.message });
    }
  };
  const problem = alert.email_status === 'failed' && ['uploaded', 'not_configured'].includes(alert.drive_status)
    ? 'the notification email failed' : 'Google Drive filing is not finished';
  return (
    <li>
      <span><Link to={`/admin/contracts/${alert.id}`}>{alert.business_name}</Link>: {problem}{state.message && <small><br />{state.message}</small>}</span>
      {config.system.drive && alert.drive_status !== 'uploaded' && <button className="button small" onClick={retry} disabled={state.busy}>{state.busy ? 'Retrying…' : 'Retry Drive filing'}</button>}
    </li>
  );
}

export function Dashboard() {
  const source = useData('dashboard');
  const { config: { system } } = usePortal();
  return (
    <>
      <div className="head"><h1>Dashboard</h1><Link className="button primary" to="/admin/new">New contract</Link></div>
      <Loaded source={source}>{({ counts, totals, alerts, activity }) => {
        const sums = (key) => (totals.length ? totals.map((t) => <span key={t.currency}>{money(t[key], t.currency)}</span>) : '$0');
        const stats = [
          ['Active clients', counts.active], ['Leads', counts.leads], ['Awaiting signature', counts.awaiting], ['Signed this month', counts.signed_this_month],
          ['Monthly recurring revenue', sums('mrr')], ['Setup fees contracted', sums('setup')], ['Signed contracts', counts.signed], ['Expired or revoked links', counts.closed_links]
        ];
        return (
          <>
            <dl className="stats">{stats.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            {alerts.length > 0 && (
              <section className="panel">
                <h2>Needs attention</h2>
                <ul className="rows">{alerts.map((alert) => (alert.kind === 'filing'
                  ? <FilingAlert key={alert.id} alert={alert} onDone={source.reload} />
                  : <li key={alert.id}><span><Link to={`/admin/contracts/${alert.id}`}>{alert.business_name}</Link>: signing link expires {dateTime(alert.token_expires_at)}</span></li>))}
                </ul>
              </section>
            )}
            <div className="two">
              <section className="panel">
                <h2>Recent activity</h2>
                {activity.length ? (
                  <ul className="rows">{activity.map((event, i) => (
                    <li key={i}><span><Link to={`/admin/contracts/${event.contract_id}`}>{event.business_name || event.reference}</Link><br />{EVENTS[event.type] || event.type}</span><small>{dateTime(event.created_at)}</small></li>
                  ))}</ul>
                ) : <p className="muted">Nothing yet. Activity appears here once you create a contract.</p>}
              </section>
              <section className="panel">
                <h2>Setup status</h2>
                <dl className="details">
                  <dt>Database</dt><dd>{DATABASES[system.database]}</dd>
                  <dt>Google Drive</dt><dd>{DRIVES[system.drive] || 'Not set up. Signed PDFs are still saved here.'}</dd>
                  <dt>Email</dt><dd>{system.email_problem || 'Connected'}</dd>
                </dl>
                {system.drive && <p style={{ marginTop: 14 }}><a href={system.drive_folder} target="_blank" rel="noreferrer">Open the Contracts folder</a></p>}
              </section>
            </div>
          </>
        );
      }}</Loaded>
    </>
  );
}
