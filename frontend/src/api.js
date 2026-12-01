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
    meals: (month) => request(`/meals?month=${month}`),
    toggleMeal: (date, isOn) => request(`/meals/${date}`, { method: 'PUT', body: { isOn } }),
    myBill: (month) => request(`/billing/${month}/me`),
    allBills: (month) => request(`/billing/${month}`),
    expenses: (month) => request(`/expenses?month=${month}`),
    addExpense: (expense) => request('/expenses', { method: 'POST', body: expense }),
    payments: () => request('/payments'),
    pay: (payment) => request('/payments', { method: 'POST', body: payment }),
    notices: () => request('/notices'),
    postNotice: (notice) => request('/notices', { method: 'POST', body: notice }),
    activity: () => request('/activity'),
  };
}
