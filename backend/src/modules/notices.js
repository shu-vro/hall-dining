import { Router } from 'express';
import { desc } from 'drizzle-orm';
import { notices } from '../db/schema.js';
import { HttpError, requireRole } from '../lib/http.js';

export function createNoticeRepo(db) {
  return {
    create: async (notice) => (await db.insert(notices).values(notice).returning())[0],
    latest: (limit) => db.select().from(notices).orderBy(desc(notices.createdAt)).limit(limit),
  };
}

export function createNoticeService({ repo, events }) {
  return {
    async post(managerId, { title, body }) {
      title = String(title ?? '').trim();
      body = String(body ?? '').trim();
      if (!title || !body) throw new HttpError(400, 'A notice needs a title and a body');
      const notice = await repo.create({ title, body, postedBy: managerId });
      events?.emit('notice:posted', notice);
      return notice;
    },

    latest: () => repo.latest(20),
  };
}

export function noticesRouter(service, auth) {
  const r = Router();
  r.use(auth);
  r.get('/', async (req, res) => res.json(await service.latest()));
  r.post('/', requireRole('manager'), async (req, res) => res.status(201).json(await service.post(req.user.id, req.body ?? {})));
  return r;
}
