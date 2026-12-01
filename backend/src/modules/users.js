import { Router } from 'express';
import { eq, count } from 'drizzle-orm';
import { users } from '../db/schema.js';
import { hashPassword, verifyPassword, createToken } from '../lib/auth.js';
import { HttpError, requireRole } from '../lib/http.js';

export function createUserRepo(db) {
  return {
    findByEmail: async (email) => (await db.select().from(users).where(eq(users.email, email)))[0],
    findById: async (id) => (await db.select().from(users).where(eq(users.id, id)))[0],
    count: async () => (await db.select({ n: count() }).from(users))[0].n,
    create: async (user) => (await db.insert(users).values(user).returning())[0],
    list: () =>
      db
        .select({ id: users.id, name: users.name, email: users.email, role: users.role, balance: users.balance })
        .from(users)
        .orderBy(users.name),
  };
}

const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });

export function createUserService({ repo, tokenSecret, tokenTtlHours }) {
  return {
    async register({ name, email, password }) {
      name = String(name ?? '').trim();
      email = String(email ?? '').trim().toLowerCase();
      if (!name || !email.includes('@') || String(password ?? '').length < 6) {
        throw new HttpError(400, 'Name, a valid email and a password of at least 6 characters are required');
      }
      if (await repo.findByEmail(email)) throw new HttpError(409, 'Email already registered');
      // The first account becomes the dining manager; everyone after that is a student.
      const role = (await repo.count()) === 0 ? 'manager' : 'student';
      return publicUser(await repo.create({ name, email, passwordHash: hashPassword(password), role }));
    },

    async login({ email, password }) {
      const user = await repo.findByEmail(String(email ?? '').trim().toLowerCase());
      if (!user || !verifyPassword(String(password ?? ''), user.passwordHash)) {
        throw new HttpError(401, 'Wrong email or password');
      }
      const token = createToken({ id: user.id, role: user.role, name: user.name }, tokenSecret, tokenTtlHours);
      return { token, user: publicUser(user) };
    },

    list: () => repo.list(),
  };
}

export function usersRouter(service, auth) {
  const r = Router();
  r.post('/register', async (req, res) => res.status(201).json(await service.register(req.body ?? {})));
  r.post('/login', async (req, res) => res.json(await service.login(req.body ?? {})));
  r.get('/', auth, requireRole('manager'), async (req, res) => res.json(await service.list()));
  return r;
}
