// fetch and storage are passed in so tests can replace them with mocks.
export function createApi({ fetchFn = (...args) => fetch(...args), storage = localStorage } = {}) {
  const clearSession = () => {
    storage.removeItem('token');
    storage.removeItem('user');
  };

  async function request(path, { method = 'GET', body } = {}) {
    const token = storage.getItem('token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetchFn(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (res.status === 401 && token) clearSession(); // expired token: back to the login screen
    if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
    return data;
  }

  return {
    currentUser: () => JSON.parse(storage.getItem('user') ?? 'null'),
    async login(email, password) {
      const { token, user } = await request('/users/login', { method: 'POST', body: { email, password } });
      storage.setItem('token', token);
      storage.setItem('user', JSON.stringify(user));
      return user;
    },
    logout: clearSession,
    register: (name, email, password) => request('/users/register', { method: 'POST', body: { name, email, password } }),
    members: () => request('/users'),

    settings: () => request('/settings'),
    updateSettings: (values) => request('/settings', { method: 'PUT', body: values }),

    balance: () => request('/wallet'),
    history: (filters = {}) => request(`/wallet/history?${new URLSearchParams(filters)}`),
    recharge: (recharge) => request('/wallet/recharge', { method: 'POST', body: recharge }),
    transfer: (transfer) => request('/wallet/transfer', { method: 'POST', body: transfer }),
    pendingRecharges: () => request('/wallet/pending'),
    reviewRecharge: (id, decision) => request(`/wallet/recharges/${id}/${decision}`, { method: 'POST' }),

    tokenStatus: () => request('/tokens/status'),
    myTokens: () => request('/tokens'),
    buyMeal: (meal) => request('/tokens/meal', { method: 'POST', body: { meal } }),
    buyGuest: (meal) => request('/tokens/guest', { method: 'POST', body: { meal } }),
    buyFest: (id) => request(`/tokens/fests/${id}`, { method: 'POST' }),
    fests: () => request('/tokens/fests'),
    createFest: (fest) => request('/tokens/fests', { method: 'POST', body: fest }),
    kitchen: (date) => request(`/tokens/kitchen?date=${date}`),
    soldTokens: (date) => request(`/tokens/sold?date=${date}`),

    report: (month) => request(`/reports/${month}`),
    expenses: (month) => request(`/expenses?month=${month}`),
    addExpense: (expense) => request('/expenses', { method: 'POST', body: expense }),
    notices: () => request('/notices'),
    postNotice: (notice) => request('/notices', { method: 'POST', body: notice }),
    activity: () => request('/activity'),
  };
}
