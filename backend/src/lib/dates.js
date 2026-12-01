import { HttpError } from './http.js';

// All dates are local calendar dates (TZ=Asia/Dhaka in Docker) written as YYYY-MM-DD.

export const isDate = (value) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value ?? '');

const pad = (n) => String(n).padStart(2, '0');

export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return toISODate(new Date(y, m - 1, d + days));
}

// The kitchen needs the head count before the day starts, so purchases for a date close
// `cutoffHours` before its midnight (2 hours = 10 PM the night before).
export function cutoffFor(date, cutoffHours) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, -cutoffHours);
}

// Returns [first day of month, first day of next month] so queries can use date >= from AND date < to.
export function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? '')) throw new HttpError(400, 'Month must look like YYYY-MM');
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return [`${month}-01`, `${next}-01`];
}
