// Keeps each service's price and the contract totals in step, so the itemized prices always add up.
const cents = (value) => Math.round(Number(String(value ?? '').replace(/[$,\s]/g, '')) * 100) || 0;
const text = (value) => (value % 100 ? (value / 100).toFixed(2) : String(value / 100));

/** Even shares that add up exactly: whole dollars when the total is whole dollars. */
export function split(total, count) {
  if (!count) return [];
  const unit = cents(total) % 100 ? 1 : 100;
  const units = cents(total) / unit;
  return Array.from({ length: count }, (_, i) => text((Math.floor(units / count) + (i < units % count ? 1 : 0)) * unit));
}

const TOTAL = { setup: 'regular_setup_fee', monthly: 'monthly_fee' };
/** `offers(line, column)` says whether a line has that kind of work. */
const priced = (lines, column, offers) => lines.filter((line) => offers(line, column));
const sum = (lines, column) => lines.reduce((n, line) => n + cents(line[column]), 0);

/** A new total is shared evenly across the services it pays for. */
export function setTotal(form, column, value, offers) {
  const shares = /\d/.test(value) ? split(value, priced(form.lines, column, offers).length) : [];
  return {
    [TOTAL[column]]: value,
    lines: form.lines.map((line) => (offers(line, column) ? { ...line, [column]: shares.shift() ?? '' } : line))
  };
}

/** A new price on one line changes the total. */
export function setPrice(form, index, column, value) {
  const lines = form.lines.map((line, i) => (i === index ? { ...line, [column]: value } : line));
  return { lines, [TOTAL[column]]: text(sum(lines, column)) };
}

/** Adding or removing services re-shares an evenly split total. Prices set by hand are kept. */
export function setLines(form, lines, offers) {
  let next = { ...form, lines };
  for (const column of ['setup', 'monthly']) {
    const total = form[TOTAL[column]];
    const before = priced(form.lines, column, offers);
    const even = split(total, before.length);
    if (before.every((line, i) => cents(line[column]) === cents(even[i]))) next = { ...next, ...setTotal(next, column, total, offers) };
    else next = { ...next, [TOTAL[column]]: text(sum(lines, column)) };
  }
  return next;
}
