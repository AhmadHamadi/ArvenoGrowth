// Contract dates are plain YYYY-MM-DD strings. "Today" always means Eastern Time.
export const ZONE = 'America/Toronto';

export const easternDate = (when = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(when));

export function isDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const longDate = (value) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'long' })
  .format(new Date(`${value}T12:00:00Z`));

export const easternDateTime = (when) => new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE, year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
}).format(new Date(when));
