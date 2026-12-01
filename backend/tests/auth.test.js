import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, createToken, readToken } from '../src/lib/auth.js';

describe('password hashing', () => {
  it('verifies the original password', () => {
    const stored = hashPassword('secret123');
    expect(verifyPassword('secret123', stored)).toBe(true);
  });

  it('rejects a wrong password', () => {
    expect(verifyPassword('wrong', hashPassword('secret123'))).toBe(false);
  });

  it('never stores the plain password and salts every hash', () => {
    const a = hashPassword('secret123');
    const b = hashPassword('secret123');
    expect(a).not.toContain('secret123');
    expect(a).not.toBe(b);
  });

  it('rejects a malformed stored hash', () => {
    expect(verifyPassword('secret123', 'garbage')).toBe(false);
  });
});

describe('tokens', () => {
  const secret = 'test-secret';
  const now = Date.UTC(2026, 0, 1);

  it('round-trips the payload', () => {
    const token = createToken({ id: 7, role: 'student' }, secret, 1, now);
    expect(readToken(token, secret, now)).toMatchObject({ id: 7, role: 'student' });
  });

  it('rejects an expired token', () => {
    const token = createToken({ id: 7 }, secret, 1, now);
    expect(readToken(token, secret, now + 2 * 3600_000)).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const token = createToken({ id: 7 }, 'other', 1, now);
    expect(readToken(token, secret, now)).toBeNull();
  });

  it('rejects a token whose payload was edited', () => {
    const token = createToken({ id: 7, role: 'student' }, secret, 1, now);
    const [, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ id: 7, role: 'manager', exp: now + 3600_000 })).toString('base64url');
    expect(readToken(`${forged}.${sig}`, secret, now)).toBeNull();
  });

  it('rejects junk', () => {
    expect(readToken('not-a-token', secret, now)).toBeNull();
    expect(readToken(undefined, secret, now)).toBeNull();
  });
});
