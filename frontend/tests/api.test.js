import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApi } from '../src/api.js';

// In-memory replacement for localStorage.
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  };
}

const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });

describe('api client', () => {
  let fetchFn, storage, api;
  beforeEach(() => {
    fetchFn = vi.fn(); // the network is mocked; no server is needed
    storage = memoryStorage();
    api = createApi({ fetchFn, storage });
  });

  it('stores the token and user after login', async () => {
    fetchFn.mockResolvedValue(reply(200, { token: 'abc', user: { id: 1, name: 'Nila', role: 'student' } }));
    const user = await api.login('nila@ruet.ac.bd', 'secret1');

    expect(fetchFn).toHaveBeenCalledWith('/api/users/login', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ email: 'nila@ruet.ac.bd', password: 'secret1' }),
    }));
    expect(user.name).toBe('Nila');
    expect(api.currentUser()).toEqual(user);
  });

  it('sends the bearer token on later requests', async () => {
    storage.setItem('token', 'abc');
    fetchFn.mockResolvedValue(reply(200, []));
    await api.meals('2026-12');
    expect(fetchFn).toHaveBeenCalledWith('/api/meals?month=2026-12', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer abc' }),
    }));
  });

  it('throws the server error message', async () => {
    fetchFn.mockResolvedValue(reply(409, { error: 'The cutoff for this day has passed' }));
    await expect(api.toggleMeal('2026-12-05', true)).rejects.toThrow('The cutoff for this day has passed');
  });

  it('falls back to the status code when the body is not JSON', async () => {
    fetchFn.mockResolvedValue({ ok: false, status: 502, json: async () => { throw new SyntaxError(); } });
    await expect(api.notices()).rejects.toThrow('Request failed (502)');
  });

  it('logs out when the token has expired', async () => {
    storage.setItem('token', 'old');
    storage.setItem('user', '{"id":1}');
    fetchFn.mockResolvedValue(reply(401, { error: 'Please log in' }));
    await expect(api.payments()).rejects.toThrow('Please log in');
    expect(api.currentUser()).toBeNull();
  });
});
