// Pieces used by both the admin portal and the client signing page.
import React, { useEffect, useRef, useState } from 'react';
import brand from '../brand-config.json';

export class ApiError extends Error {
  constructor(status, body) {
    super(body.error || 'Something went wrong. Please try again.');
    this.status = status;
    this.body = body;
  }
}

export async function request(url, { method = 'GET', body, headers = {} } = {}) {
  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new ApiError(0, { error: 'Could not reach the server. Check your connection and try again.' });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export const Brand = ({ note }) => (
  <span className="brand">
    <img src={brand.mark} alt="" width="32" height="32" />
    <span>{brand.name}{note && <small>{note}</small>}</span>
  </span>
);

export function Notice({ tone = 'info', children, ...rest }) {
  return <div className={`notice ${tone}`} role={tone === 'error' ? 'alert' : 'status'} {...rest}>{children}</div>;
}

const Rich = ({ text }) => text.split(/(\*\*.+?\*\*)/g).filter(Boolean)
  .map((part, i) => (part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part));

/** Consecutive list items become one list, so screen readers announce it properly. */
function group(blocks) {
  const out = [];
  for (const block of blocks) {
    const last = out.at(-1);
    if (block.t === 'price') out.push(block);
    else if (last && last.t === block.t && (block.t === 'li' || block.t === 'n')) last.items.push(block.text);
    else out.push({ t: block.t, text: block.text, items: [block.text] });
  }
  return out;
}

const PriceTable = ({ block }) => (
  <div className="prices">
    {block.rows.map((row, i) => (
      <div className="price-row" key={i}><strong>{row.name}</strong><span>{row.price}</span>
        {row.items.length > 0 && <ul>{row.items.map((item) => <li key={item}>{item}</li>)}</ul>}</div>
    ))}
    {block.totals.map((row, i) => <div className={`price-total ${i === block.totals.length - 1 ? 'last' : ''}`} key={row.label}><span>{row.label}</span><span>{row.price}</span></div>)}
  </div>
);

export function Agreement({ agreement }) {
  return (
    <article className="agreement">
      <header>
        <Brand />
        <span className="ref">{agreement.reference}</span>
      </header>
      <h1>{agreement.title}</h1>
      <dl className="summary">
        {agreement.summary.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
      </dl>
      {agreement.clauses.map((clause) => (
        <section key={clause.n}>
          <h2>{clause.n}. {clause.title}</h2>
          {group(clause.blocks).map((block, i) => {
            if (block.t === 'h') return <h3 key={i}>{block.text}</h3>;
            if (block.t === 'price') return <PriceTable key={i} block={block} />;
            if (block.t === 'p') return <p key={i}><Rich text={block.text} /></p>;
            const List = block.t === 'n' ? 'ol' : 'ul';
            return <List key={i}>{block.items.map((text, j) => <li key={j}><Rich text={text} /></li>)}</List>;
          })}
        </section>
      ))}
    </article>
  );
}

/** Draw with a mouse, pen or finger. Calls onChange with a trimmed PNG data URL, or null when empty. */
export function SignaturePad({ onChange, label, invalid }) {
  const canvas = useRef(null);
  const ink = useRef({ drawing: false, length: 0, last: null, box: null });
  const [empty, setEmpty] = useState(true);

  const reset = () => {
    const el = canvas.current;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    el.width = Math.round(el.clientWidth * ratio);
    el.height = Math.round(el.clientHeight * ratio);
    const ctx = el.getContext('2d');
    ctx.scale(ratio, ratio);
    Object.assign(ctx, { lineWidth: 2.4, lineCap: 'round', lineJoin: 'round', strokeStyle: '#091D59' });
    ink.current = { drawing: false, length: 0, last: null, box: null };
    setEmpty(true);
    onChange(null);
  };

  useEffect(() => {
    reset();
    // Phones fire resize when the address bar hides, so only a real width change clears the pad.
    let width = canvas.current.clientWidth;
    const onResize = () => {
      if (!canvas.current || canvas.current.clientWidth === width) return;
      width = canvas.current.clientWidth;
      reset();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const point = (event) => {
    const box = canvas.current.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const start = (event) => {
    event.preventDefault();
    canvas.current.setPointerCapture(event.pointerId);
    Object.assign(ink.current, { drawing: true, last: point(event) });
  };
  const move = (event) => {
    const state = ink.current;
    if (!state.drawing) return;
    const next = point(event);
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(state.last.x, state.last.y);
    ctx.lineTo(next.x, next.y);
    ctx.stroke();
    state.length += Math.hypot(next.x - state.last.x, next.y - state.last.y);
    for (const p of [state.last, next]) {
      const b = state.box || { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
      state.box = { x0: Math.min(b.x0, p.x), y0: Math.min(b.y0, p.y), x1: Math.max(b.x1, p.x), y1: Math.max(b.y1, p.y) };
    }
    state.last = next;
  };
  const stop = () => {
    const state = ink.current;
    if (!state.drawing) return;
    state.drawing = false;
    if (state.length < 30) return; // a tap or a dot is not a signature
    const el = canvas.current;
    const ratio = el.width / el.clientWidth;
    const pad = 6;
    const x = Math.max(0, state.box.x0 - pad);
    const y = Math.max(0, state.box.y0 - pad);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round((Math.min(el.clientWidth, state.box.x1 + pad) - x) * ratio));
    out.height = Math.max(1, Math.round((Math.min(el.clientHeight, state.box.y1 + pad) - y) * ratio));
    out.getContext('2d').drawImage(el, -x * ratio, -y * ratio);
    setEmpty(false);
    onChange(out.toDataURL('image/png'));
  };

  return (
    <div className={`pad${invalid ? ' invalid' : ''}`}>
      <canvas ref={canvas} role="img" aria-label={label} onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />
      {empty && <span className="pad-hint" aria-hidden="true">Draw your signature here</span>}
      <button type="button" className="link" onClick={reset}>Clear</button>
    </div>
  );
}
