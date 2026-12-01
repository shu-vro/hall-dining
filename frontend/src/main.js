import './style.css';
import { createApi } from './api.js';
import { formatTaka, currentMonth, upcomingDays, escapeHtml as esc } from './format.js';

const api = createApi();
const app = document.querySelector('#app');
let tab = 'meals';
let month = currentMonth();

function flash(message, isError = false) {
  const el = document.querySelector('#flash');
  el.textContent = message;
  el.className = isError ? 'flash error' : 'flash';
}

// Runs an async action from a form or button and shows any error instead of failing silently.
const attempt = (fn) => async (event) => {
  event?.preventDefault?.();
  try {
    await fn(event);
  } catch (err) {
    flash(err.message, true);
    if (!api.currentUser()) render();
  }
};

const monthPicker = () => `<label>Month <input type="month" id="month" value="${month}"></label>`;

function onMonthChange(view, show) {
  view.querySelector('#month').onchange = attempt(async (e) => {
    month = e.target.value;
    await show();
  });
  return show();
}

const formData = (form) => Object.fromEntries(new FormData(form));

function renderAuth() {
  app.innerHTML = `
    <main class="auth">
      <h1>Hall Dining</h1>
      <p id="flash" class="flash" role="status"></p>
      <form id="login">
        <h2>Log in</h2>
        <input name="email" type="email" placeholder="Email" required autocomplete="username">
        <input name="password" type="password" placeholder="Password" required autocomplete="current-password">
        <button>Log in</button>
      </form>
      <form id="register">
        <h2>New member</h2>
        <input name="name" placeholder="Full name" required>
        <input name="email" type="email" placeholder="Email" required>
        <input name="password" type="password" placeholder="Password (6+ characters)" minlength="6" required>
        <button>Register</button>
      </form>
    </main>`;
  app.querySelector('#login').onsubmit = attempt(async (e) => {
    const { email, password } = formData(e.target);
    await api.login(email, password);
    render();
  });
  app.querySelector('#register').onsubmit = attempt(async (e) => {
    const { name, email, password } = formData(e.target);
    const user = await api.register(name, email, password);
    e.target.reset();
    flash(`Registered ${user.email} as ${user.role}. You can log in now.`);
  });
}

const views = {
  async meals(view) {
    const days = upcomingDays(7);
    const months = [...new Set(days.map((d) => d.slice(0, 7)))];
    const saved = (await Promise.all(months.map((m) => api.meals(m)))).flat();
    const isOn = new Map(saved.map((m) => [m.date, m.isOn]));
    view.innerHTML = `
      <h2>Upcoming meals</h2>
      <p class="hint">Changes for a day close at 10 PM the night before.</p>
      <ul class="meals">
        ${days
          .map(
            (d) => `<li><label><input type="checkbox" data-date="${d}" ${isOn.get(d) ? 'checked' : ''}>
              ${new Date(`${d}T00:00`).toDateString()}</label></li>`,
          )
          .join('')}
      </ul>`;
    view.querySelectorAll('input[data-date]').forEach((box) => {
      box.onchange = attempt(async () => {
        try {
          await api.toggleMeal(box.dataset.date, box.checked);
          flash(`Meal turned ${box.checked ? 'on' : 'off'} for ${box.dataset.date}`);
        } catch (err) {
          box.checked = !box.checked;
          throw err;
        }
      });
    });
  },

  async bill(view) {
    view.innerHTML = `<h2>My bill</h2>${monthPicker()}<div id="out"></div>`;
    await onMonthChange(view, async () => {
      const { mealRate, totalMeals, totalExpense, bill } = await api.myBill(month);
      view.querySelector('#out').innerHTML = `
        <dl class="summary">
          <dt>Hall expense</dt><dd>${formatTaka(totalExpense)}</dd>
          <dt>Total meals</dt><dd>${totalMeals}</dd>
          <dt>Meal rate</dt><dd>${formatTaka(mealRate)}</dd>
          <dt>My meals</dt><dd>${bill?.meals ?? 0}</dd>
          <dt>My bill</dt><dd>${formatTaka(bill?.amount)}</dd>
          <dt>Paid</dt><dd>${formatTaka(bill?.paid)}</dd>
          <dt>Due</dt><dd class="due">${formatTaka(bill?.due)}</dd>
        </dl>`;
    });
  },

  async payments(view, user) {
    const manager = user.role === 'manager';
    const members = manager ? await api.members() : [];
    view.innerHTML = `
      <h2>Payments</h2>
      <form id="bkash" class="row">
        <input name="month" type="month" value="${month}" required>
        <input name="amount" type="number" min="1" step="1" placeholder="Amount (৳)" required>
        <button>Pay with bKash</button>
      </form>
      ${
        manager
          ? `<form id="cash" class="row">
              <select name="userId" required>${members.map((m) => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select>
              <input name="month" type="month" value="${month}" required>
              <input name="amount" type="number" min="1" step="1" placeholder="Amount (৳)" required>
              <button>Record cash</button>
            </form>`
          : ''
      }
      <h3>My payments</h3>
      <table><thead><tr><th>Month</th><th>Amount</th><th>Method</th><th>Transaction</th></tr></thead><tbody id="list"></tbody></table>`;

    const showList = async () => {
      view.querySelector('#list').innerHTML = (await api.payments())
        .map((p) => `<tr><td>${p.month}</td><td>${formatTaka(p.amount)}</td><td>${p.method}</td><td>${esc(p.transactionId)}</td></tr>`)
        .join('');
    };
    const submit = (method) =>
      attempt(async (e) => {
        const { userId, month: m, amount } = formData(e.target);
        const payment = await api.pay({ method, month: m, amount: Number(amount), ...(userId && { userId: Number(userId) }) });
        e.target.reset();
        flash(`Payment of ${formatTaka(payment.amount)} recorded (${payment.transactionId})`);
        await showList();
      });
    view.querySelector('#bkash').onsubmit = submit('bkash');
    if (manager) view.querySelector('#cash').onsubmit = submit('cash');
    await showList();
  },

  async notices(view, user) {
    view.innerHTML = `
      <h2>Notices</h2>
      ${
        user.role === 'manager'
          ? `<form id="notice">
              <input name="title" placeholder="Title" required>
              <textarea name="body" placeholder="Details" required></textarea>
              <button>Post notice</button>
            </form>`
          : ''
      }
      <div id="list"></div>`;
    const showList = async () => {
      const notices = await api.notices();
      view.querySelector('#list').innerHTML =
        notices
          .map((n) => `<article class="notice"><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>
            <small>${new Date(n.createdAt).toLocaleString()}</small></article>`)
          .join('') || '<p class="hint">No notices yet.</p>';
    };
    const form = view.querySelector('#notice');
    if (form) {
      form.onsubmit = attempt(async (e) => {
        await api.postNotice(formData(e.target));
        e.target.reset();
        flash('Notice posted');
        await showList();
      });
    }
    await showList();
  },

  async expenses(view) {
    view.innerHTML = `
      <h2>Market expenses</h2>
      <form id="expense" class="row">
        <input name="date" type="date" required>
        <input name="item" placeholder="Item (e.g. Rice 25kg)" required>
        <input name="amount" type="number" min="1" step="1" placeholder="Amount (৳)" required>
        <button>Add</button>
      </form>
      ${monthPicker()}
      <div id="out"></div>`;
    const show = async () => {
      const { total, items } = await api.expenses(month);
      view.querySelector('#out').innerHTML = `
        <p>Total: <strong>${formatTaka(total)}</strong></p>
        <table><thead><tr><th>Date</th><th>Item</th><th>Amount</th></tr></thead><tbody>
          ${items.map((e) => `<tr><td>${e.date}</td><td>${esc(e.item)}</td><td>${formatTaka(e.amount)}</td></tr>`).join('')}
        </tbody></table>`;
    };
    view.querySelector('#expense').onsubmit = attempt(async (e) => {
      const { date, item, amount } = formData(e.target);
      await api.addExpense({ date, item, amount: Number(amount) });
      e.target.reset();
      flash('Expense added');
      await show();
    });
    await onMonthChange(view, show);
  },

  async bills(view) {
    view.innerHTML = `<h2>All bills</h2>${monthPicker()}<div id="out"></div>`;
    await onMonthChange(view, async () => {
      const { totalExpense, totalMeals, mealRate, bills } = await api.allBills(month);
      view.querySelector('#out').innerHTML = `
        <p>Expense ${formatTaka(totalExpense)} · ${totalMeals} meals · rate ${formatTaka(mealRate)}</p>
        <table><thead><tr><th>Member</th><th>Meals</th><th>Bill</th><th>Paid</th><th>Due</th></tr></thead><tbody>
          ${bills
            .map(
              (b) => `<tr><td>${esc(b.name)}</td><td>${b.meals}</td><td>${formatTaka(b.amount)}</td>
                <td>${formatTaka(b.paid)}</td><td class="${b.due > 0 ? 'due' : ''}">${formatTaka(b.due)}</td></tr>`,
            )
            .join('')}
        </tbody></table>`;
    });
  },

  async activity(view) {
    const items = await api.activity();
    view.innerHTML = `<h2>Recent activity</h2><ul class="activity">
      ${items.map((a) => `<li><span class="tag">${esc(a.type)}</span> ${esc(a.message)} <small>${new Date(a.createdAt).toLocaleString()}</small></li>`).join('')}
    </ul>`;
  },
};

function render() {
  const user = api.currentUser();
  if (!user) return renderAuth();

  const tabs = [['meals', 'Meals'], ['bill', 'My bill'], ['payments', 'Payments'], ['notices', 'Notices']];
  if (user.role === 'manager') tabs.push(['expenses', 'Expenses'], ['bills', 'All bills'], ['activity', 'Activity']);
  if (!tabs.some(([id]) => id === tab)) tab = 'meals';

  app.innerHTML = `
    <header>
      <h1>Hall Dining</h1>
      <span>${esc(user.name)} · ${user.role} <button id="logout">Log out</button></span>
    </header>
    <nav>${tabs.map(([id, label]) => `<button data-tab="${id}" class="${id === tab ? 'active' : ''}">${label}</button>`).join('')}</nav>
    <p id="flash" class="flash" role="status"></p>
    <main id="view"></main>`;

  app.querySelector('#logout').onclick = () => {
    api.logout();
    render();
  };
  app.querySelectorAll('[data-tab]').forEach((button) => {
    button.onclick = () => {
      tab = button.dataset.tab;
      render();
    };
  });
  attempt(() => views[tab](app.querySelector('#view'), user))();
}

render();
