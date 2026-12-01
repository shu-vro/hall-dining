const pad = (n) => String(n).padStart(2, '0');

export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const currentMonth = (d = new Date()) => toISODate(d).slice(0, 7);

// The next `count` days, starting tomorrow, as YYYY-MM-DD in local time.
export const upcomingDays = (count, from = new Date()) =>
  Array.from({ length: count }, (_, i) => toISODate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + i + 1)));

export const formatTaka = (n) => `৳${Number(n ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
// Anything typed by a user goes through this before it is put into innerHTML.
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => entities[c]);
