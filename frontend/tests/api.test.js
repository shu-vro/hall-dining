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
    await api.myTokens();
    expect(fetchFn).toHaveBeenCalledWith('/api/tokens', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer abc' }),
    }));
  });

  it('throws the server error message', async () => {
    fetchFn.mockResolvedValue(reply(409, { error: 'Not enough balance: ৳40 available' }));
    await expect(api.buyMeal('both')).rejects.toThrow('Not enough balance: ৳40 available');
    expect(fetchFn).toHaveBeenCalledWith('/api/tokens/meal', expect.objectContaining({ body: JSON.stringify({ meal: 'both' }) }));
  });

  it('falls back to the status code when the body is not JSON', async () => {
    fetchFn.mockResolvedValue({ ok: false, status: 502, json: async () => { throw new SyntaxError(); } });
    await expect(api.notices()).rejects.toThrow('Request failed (502)');
  });

  it('builds the history query from the filters', async () => {
    fetchFn.mockResolvedValue(reply(200, { items: [], page: 1, pages: 1 }));
    await api.history({ type: 'meal', page: 2 });
    expect(fetchFn).toHaveBeenCalledWith('/api/wallet/history?type=meal&page=2', expect.any(Object));
  });

  it("asks for a day's sold tokens", async () => {
    fetchFn.mockResolvedValue(reply(200, { items: [] }));
    await api.soldTokens('2026-12-02');
    expect(fetchFn).toHaveBeenCalledWith('/api/tokens/sold?date=2026-12-02', expect.any(Object));
  });

  it('logs out when the token has expired', async () => {
    storage.setItem('token', 'old');
    storage.setItem('user', '{"id":1}');
    fetchFn.mockResolvedValue(reply(401, { error: 'Please log in' }));
    await expect(api.balance()).rejects.toThrow('Please log in');
    expect(api.currentUser()).toBeNull();
  });
});
