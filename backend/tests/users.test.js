import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createUserService } from '../src/modules/users.js';
import { hashPassword } from '../src/lib/auth.js';

// The repository is mocked, so these tests never touch Postgres.
function mockRepo() {
  return {
    findByEmail: vi.fn().mockResolvedValue(undefined),
    count: vi.fn().mockResolvedValue(0),
    create: vi.fn(async (u) => ({ id: 1, ...u })),
    list: vi.fn(),
  };
}

describe('user service', () => {
  let repo, service;
  beforeEach(() => {
    repo = mockRepo();
    service = createUserService({ repo, tokenSecret: 's', tokenTtlHours: 1 });
  });

  it('makes the first registered user the manager', async () => {
    const user = await service.register({ name: 'Rafi', email: 'rafi@ruet.ac.bd', password: 'secret1' });
    expect(user.role).toBe('manager');
  });

  it('makes later users students', async () => {
    repo.count.mockResolvedValue(3);
    const user = await service.register({ name: 'Nila', email: 'nila@ruet.ac.bd', password: 'secret1' });
    expect(user.role).toBe('student');
  });

  it('normalizes email and never returns the password hash', async () => {
    const user = await service.register({ name: ' Rafi ', email: ' Rafi@RUET.ac.bd ', password: 'secret1' });
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Rafi', email: 'rafi@ruet.ac.bd' }));
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('rejects a duplicate email with 409', async () => {
    repo.findByEmail.mockResolvedValue({ id: 2 });
    await expect(service.register({ name: 'A', email: 'a@b.c', password: 'secret1' })).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    [{ name: '', email: 'a@b.c', password: 'secret1' }],
    [{ name: 'A', email: 'not-an-email', password: 'secret1' }],
    [{ name: 'A', email: 'a@b.c', password: '123' }],
  ])('rejects invalid input %j with 400', async (input) => {
    await expect(service.register(input)).rejects.toMatchObject({ status: 400 });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('logs in with the right password and returns a token', async () => {
    repo.findByEmail.mockResolvedValue({ id: 5, name: 'Nila', email: 'nila@ruet.ac.bd', role: 'student', passwordHash: hashPassword('secret1') });
    const result = await service.login({ email: 'NILA@ruet.ac.bd', password: 'secret1' });
    expect(result.token).toEqual(expect.any(String));
    expect(result.user).toEqual({ id: 5, name: 'Nila', email: 'nila@ruet.ac.bd', role: 'student' });
  });

  it('rejects a wrong password with 401', async () => {
    repo.findByEmail.mockResolvedValue({ id: 5, passwordHash: hashPassword('secret1') });
    await expect(service.login({ email: 'nila@ruet.ac.bd', password: 'nope' })).rejects.toMatchObject({ status: 401 });
  });

  it('rejects an unknown email with the same 401', async () => {
    await expect(service.login({ email: 'ghost@ruet.ac.bd', password: 'x' })).rejects.toMatchObject({ status: 401 });
  });
});
