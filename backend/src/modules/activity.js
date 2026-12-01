import { Router } from 'express';
import { desc } from 'drizzle-orm';
import { activity } from '../db/schema.js';
import { requireRole } from '../lib/http.js';

export function createActivityRepo(db) {
  return {
    add: (entry) => db.insert(activity).values(entry),
    latest: (limit) => db.select().from(activity).orderBy(desc(activity.createdAt)).limit(limit),
  };
}

// Observer subscriber: listens to what other modules announce and keeps a log for the manager.
export function subscribeActivity(events, repo) {
  const log = (type, message) =>
    repo.add({ type, message }).catch((err) => console.error('Could not save activity', err));

  const meals = (t) => [t.lunch && 'lunch', t.dinner && 'dinner'].filter(Boolean).join(' + ');
  events.on('token:purchased', (t) => log('token', `Member #${t.userId} bought a ${t.kind} token for ${t.date} (${meals(t)}), ৳${t.amount}`));
  events.on('recharge:requested', (r) => log('recharge', `Member #${r.userId} asked for an offline recharge of ৳${r.amount}`));
  events.on('recharge:reviewed', (r) => log('recharge', `Recharge #${r.id} ${r.status === 'completed' ? 'approved' : 'rejected'}`));
  events.on('wallet:recharged', (e) => log('recharge', `Member #${e.userId} recharged ৳${e.amount} by ${e.method}`));
  events.on('wallet:transferred', (e) => log('transfer', `${e.from.name} sent ৳${e.amount} to ${e.to.name}`));
  events.on('fest:created', (f) => log('fest', `Fest scheduled: ${f.name} on ${f.date}, ৳${f.price}`));
  events.on('settings:changed', (s) => log('settings', `Rates set: meal ৳${s.mealRate}, guest ৳${s.guestRate}`));
  events.on('expense:added', (e) => log('expense', `Expense: ${e.item}, ৳${e.amount}`));
  events.on('notice:posted', (e) => log('notice', `Notice: ${e.title}`));
}

export function activityRouter(repo, auth) {
  const r = Router();
  r.get('/', auth, requireRole('manager'), async (req, res) => res.json(await repo.latest(50)));
  return r;
}
