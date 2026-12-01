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

  events.on('meal:toggled', (e) => log('meal', `Member #${e.userId} turned ${e.isOn ? 'on' : 'off'} the meal for ${e.date}`));
  events.on('expense:added', (e) => log('expense', `Expense: ${e.item}, ৳${e.amount}`));
  events.on('notice:posted', (e) => log('notice', `Notice: ${e.title}`));
  events.on('payment:recorded', (e) => log('payment', `Member #${e.userId} paid ৳${e.amount} by ${e.method}`));
}

export function activityRouter(repo, auth) {
  const r = Router();
  r.get('/', auth, requireRole('manager'), async (req, res) => res.json(await repo.latest(50)));
  return r;
}
