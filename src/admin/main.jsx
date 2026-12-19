import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Brand, Notice, request } from './shared.jsx';
import { Dashboard } from './Dashboard.jsx';
import { ClientPage, Clients } from './Clients.jsx';
import { ContractPage, Contracts } from './Contracts.jsx';
import { NewContract } from './NewContract.jsx';
import { Settings } from './Settings.jsx';
import './portal.css';

const Portal = createContext(null);
export const usePortal = () => useContext(Portal);

export const api = (path, method = 'GET', body) => request(`/api/admin/${path}`, {
  method, body: body || (['GET', 'DELETE'].includes(method) ? undefined : {}), headers: { 'X-Requested-With': 'arveno-admin' }
});

/** Loads an API path; `reload` fetches it again without clearing what is on screen. */
export function useData(path) {
  const { onError } = usePortal();
  const [state, setState] = useState({ data: null, error: null });
  const reload = useCallback(async () => {
    try { setState({ data: await api(path), error: null }); }
    catch (error) { if (!onError(error)) setState((s) => ({ ...s, error })); }
  }, [path]);
  useEffect(() => { setState({ data: null, error: null }); reload(); }, [reload]);
  return { ...state, reload };
}

export function Loaded({ source, children }) {
  if (source.error) return <Notice tone="error">{source.error.message} <button className="link" onClick={source.reload}>Try again</button></Notice>;
  return source.data ? children(source.data) : <p className="muted" aria-busy="true">Loading…</p>;
}

export function go(path) {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function Link({ to, children, ...rest }) {
  const click = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    go(to);
  };
  return <a href={to} onClick={click} {...rest}>{children}</a>;
}

const NAV = [['/admin', 'Dashboard'], ['/admin/clients', 'Clients'], ['/admin/contracts', 'Contracts'], ['/admin/new', 'New contract'], ['/admin/settings', 'Settings']];

function Login({ configured, onDone }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      await api('login', 'POST', { username: form.get('username'), password: form.get('password') });
      onDone();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };
  return (
    <main className="login">
      <form onSubmit={submit}>
        <Brand note="Admin" />
        <h1>Sign in</h1>
        {!configured && <Notice tone="warn">Admin login is not configured. Add the admin username, password and session secret in Vercel, then redeploy.</Notice>}
        <label className="field">Username<input name="username" autoComplete="username" autoCapitalize="none" required disabled={!configured} /></label>
        <label className="field">Password<input name="password" type="password" autoComplete="current-password" required disabled={!configured} /></label>
        {error && <Notice tone="error">{error}</Notice>}
        <button className="button primary wide" disabled={busy || !configured}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </main>
  );
}

const DatabaseSetup = () => (
  <section className="panel">
    <h1>Database not connected yet</h1>
    <p>Nothing can be saved until a Postgres database is connected. This is a one-time step, using the existing Vercel account:</p>
    <pre>{`vercel link
vercel integration add neon --name arveno-contracts-db --plan free -e production -e preview`}</pre>
    <p>Or in the Vercel dashboard: open the project, then Storage, choose Neon, pick the Free plan and connect it to Production and Preview.</p>
    <p>Redeploy afterwards. The tables are created automatically on the first visit.</p>
  </section>
);

function App() {
  const [path, setPath] = useState(window.location.pathname + window.location.search);
  const [session, setSession] = useState(null);
  const [config, setConfig] = useState(null);
  const [problem, setProblem] = useState(null);
  // Signing links are only known when they are created, so they live in memory, never in storage.
  const [links, setLinks] = useState({});

  const onError = useCallback((error) => {
    if (error.status === 401) { setSession((s) => ({ ...s, signed_in: false })); return true; }
    if (error.body?.code === 'DB_NOT_CONFIGURED') { setSession((s) => ({ ...s, database: 'none' })); return true; }
    return false;
  }, []);
  const loadSession = () => api('session').then(setSession, setProblem);
  const loadConfig = useCallback(() => api('config').then(setConfig, (error) => { if (!onError(error)) setProblem(error); }), [onError]);

  useEffect(() => {
    loadSession();
    const changed = () => setPath(window.location.pathname + window.location.search);
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);
  const ready = session?.signed_in && session.database !== 'none';
  useEffect(() => { if (ready) loadConfig(); }, [ready, loadConfig]);

  if (problem) return <main className="message"><Notice tone="error">{problem.message}</Notice><button className="button" onClick={() => window.location.reload()}>Try again</button></main>;
  if (!session) return <main className="message" aria-busy="true"><p className="muted">Loading…</p></main>;
  if (!session.signed_in) return <Login configured={session.login_configured} onDone={loadSession} />;

  const [pathname] = path.split('?');
  const [, , section = '', id] = pathname.split('/');
  const pages = {
    '': () => <Dashboard />,
    clients: () => (id ? <ClientPage key={id} id={id} /> : <Clients />),
    contracts: () => (id ? <ContractPage key={id} id={id} /> : <Contracts />),
    new: () => <NewContract key={path} />,
    settings: () => <Settings />
  };
  const page = pages[section] || (() => <Notice tone="warn">That page does not exist. <Link to="/admin">Go to the dashboard</Link></Notice>);
  const signOut = async () => {
    await api('logout', 'POST').catch(() => {});
    setLinks({});
    setConfig(null);
    loadSession();
  };
  const current = (to) => (to === '/admin' ? section === '' : pathname.startsWith(to));

  return (
    <Portal.Provider value={{ config, loadConfig, onError, links, saveLink: (link) => setLinks((all) => ({ ...all, [link.id]: link })) }}>
      <div className="shell">
        <div className="side">
          <Brand note="Admin" />
          <nav aria-label="Admin">{NAV.map(([to, label]) => <Link key={to} to={to} aria-current={current(to) ? 'page' : undefined}>{label}</Link>)}</nav>
          <button className="link" onClick={signOut}>Sign out</button>
        </div>
        <main className="main">
          {session.database === 'none' ? <DatabaseSetup /> : config ? page() : <p className="muted" aria-busy="true">Loading…</p>}
        </main>
      </div>
    </Portal.Provider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
