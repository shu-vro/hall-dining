import { describe, it, expect, vi } from 'vitest';
import { authenticate, requireRole, errorHandler, HttpError } from '../src/lib/http.js';
import { createToken } from '../src/lib/auth.js';

const reqWith = (authorization) => ({ headers: authorization ? { authorization } : {} });

describe('authenticate middleware', () => {
  const auth = authenticate('s');

  it('puts the token payload on req.user', () => {
    const req = reqWith(`Bearer ${createToken({ id: 3, role: 'student' }, 's', 1)}`);
    const next = vi.fn();
    auth(req, {}, next);
    expect(req.user).toMatchObject({ id: 3, role: 'student' });
    expect(next).toHaveBeenCalled();
  });

  it('throws 401 without a valid token', () => {
    expect(() => auth(reqWith(), {}, vi.fn())).toThrow(expect.objectContaining({ status: 401 }));
    expect(() => auth(reqWith('Bearer junk'), {}, vi.fn())).toThrow(expect.objectContaining({ status: 401 }));
  });
});

describe('requireRole', () => {
  it('lets the right role through and blocks others with 403', () => {
    const next = vi.fn();
    requireRole('manager')({ user: { role: 'manager' } }, {}, next);
    expect(next).toHaveBeenCalled();
    expect(() => requireRole('manager')({ user: { role: 'student' } }, {}, vi.fn())).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });
});

describe('errorHandler', () => {
  const res = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() });

  it('sends client errors as they are', () => {
    const r = res();
    errorHandler(new HttpError(409, 'Taken'), {}, r);
    expect(r.status).toHaveBeenCalledWith(409);
    expect(r.json).toHaveBeenCalledWith({ error: 'Taken' });
  });

  it('hides details of unexpected errors', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = res();
    errorHandler(new Error('db password is hunter2'), {}, r);
    expect(r.status).toHaveBeenCalledWith(500);
    expect(r.json).toHaveBeenCalledWith({ error: 'Something went wrong' });
  });
});
