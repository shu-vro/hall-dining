import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  return timingSafeEqual(expected, scryptSync(password, salt, expected.length));
}

const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

// Token = base64url(JSON payload) + "." + HMAC signature. Stateless, so no session table is needed.
export function createToken(payload, secret, ttlHours, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: now + ttlHours * 3600_000 })).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function readToken(token, secret, now = Date.now()) {
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const expected = sign(body, secret);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  return payload.exp > now ? payload : null;
}
