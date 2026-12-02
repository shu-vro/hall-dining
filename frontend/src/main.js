import './style.css';
import { createApi } from './api.js';
import { formatTaka, currentMonth, upcomingDays, toISODate, escapeHtml as esc } from './format.js';

const api = createApi();
const app = document.querySelector('#app');
let tab = 'dining';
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

const MEALS = [['lunch', 'Lunch'], ['dinner', 'Dinner'], ['both', 'Both']];
const mealLabel = (t) => [t.lunch && 'Lunch', t.dinner && 'Dinner'].filter(Boolean).join(' + ');
const dayName = (d) => new Date(`${d}T00:00`).toDateString();
const CREDITS = new Set(['recharge', 'transfer_in']);
const signed = (t) => `${CREDITS.has(t.type) ? '+' : '−'}${formatTaka(t.amount)}`;
const typeLabel = (type) => type.replace('_', ' ');

const views = {
  // Like the RUET portal: tokens for tomorrow are bought from the dining wallet before the night cutoff.
  async dining(view) {
    const [{ balance }, status, tokens] = await Promise.all([api.balance(), api.tokenStatus(), api.myTokens()]);
    const mealButtons = (id, disabled) =>
      MEALS.map(([meal, label]) => `<button data-buy="${id}" data-meal="${meal}" ${disabled ? 'disabled' : ''}>${label}</button>`).join(' ');
    const bought = (t) => (t ? `<p>Bought: <strong>${mealLabel(t)}</strong> · ${formatTaka(t.amount)}</p>` : '');
    view.innerHTML = `
      <div class="cards">
        <div class="card"><small>Wallet balance</small><strong>${formatTaka(balance)}</strong></div>
        <div class="card"><small>Token date</small><strong>${dayName(status.date)}</strong></div>
        <div class="card"><small>Sales</small><strong class="${status.open ? '' : 'due'}">${status.open ? 'Open' : 'Closed'}</strong></div>
      </div>
      <p class="hint">Tokens for tomorrow are sold until 10 PM tonight. The price is taken from your wallet.</p>
      <h2>Meal token · ${formatTaka(status.mealRate)} per meal</h2>
      ${status.regular ? bought(status.regular) : `<p>${mealButtons('meal', !status.open)}</p>`}
      <h2>Guest token · ${formatTaka(status.guestRate)} per meal</h2>
      <p class="hint">${status.guestAvailable} of ${status.guestLimit} guest tokens left for tomorrow.</p>
      ${status.guest ? bought(status.guest) : `<p>${mealButtons('guest', !status.open || status.guestAvailable === 0)}</p>`}
      <h2>Fests</h2>
      ${
        status.fests
          .map(
            (f) => `<p><strong>${esc(f.name)}</strong> · ${dayName(f.date)} ${f.meal} · ${formatTaka(f.price)}
              ${f.bought ? '<span class="tag">bought</span>' : f.canBuy ? `<button data-fest="${f.id}">Buy coupon</button>` : `<small>sold on ${f.opensOn}</small>`}</p>`,
          )
          .join('') || '<p class="hint">No upcoming fests.</p>'
      }
      <h2>My tokens</h2>
      <table><thead><tr><th>Date</th><th>Type</th><th>Meals</th><th>Price</th></tr></thead><tbody>
        ${tokens.map((t) => `<tr><td>${t.date}</td><td>${t.kind}</td><td>${mealLabel(t)}</td><td>${formatTaka(t.amount)}</td></tr>`).join('')}
      </tbody></table>`;

    const buy = { meal: api.buyMeal, guest: api.buyGuest };
    view.querySelectorAll('[data-buy]').forEach((b) => {
      b.onclick = attempt(async () => {
        const token = await buy[b.dataset.buy](b.dataset.meal);
        await views.dining(view);
        flash(`Bought ${token.kind} token for ${token.date} (${formatTaka(token.amount)})`);
      });
    });
    view.querySelectorAll('[data-fest]').forEach((b) => {
      b.onclick = attempt(async () => {
        await api.buyFest(b.dataset.fest);
        await views.dining(view);
        flash('Fest coupon bought');
      });
    });
  },

  async wallet(view) {
    const [{ balance }, { minRecharge }] = await Promise.all([api.balance(), api.settings()]);
    view.innerHTML = `
      <div class="cards"><div class="card"><small>Wallet balance</small><strong>${formatTaka(balance)}</strong></div></div>
      <h2>Recharge</h2>
      <p class="hint">Minimum ${formatTaka(minRecharge)}. bKash is credited at once; an offline (cash) request waits for the manager. One offline request per day.</p>
      <form id="recharge" class="row">
        <input name="amount" type="number" min="${minRecharge}" step="1" placeholder="Amount (৳)" required>
        <select name="method"><option value="bkash">bKash</option><option value="offline">Offline (cash to manager)</option></select>
        <input name="note" placeholder="Note (optional)">
        <button>Recharge</button>
      </form>
      <h2>Send money</h2>
      <form id="transfer" class="row">
        <input name="email" type="email" placeholder="Member email" required>
        <input name="amount" type="number" min="1" step="1" placeholder="Amount (৳)" required>
        <input name="note" placeholder="Note (optional)">
        <input name="password" type="password" placeholder="Your password" required autocomplete="current-password">
        <button>Send</button>
      </form>`;
    view.querySelector('#recharge').onsubmit = attempt(async (e) => {
      const { amount, method, note } = formData(e.target);
      const entry = await api.recharge({ amount: Number(amount), method, note });
      await views.wallet(view);
      flash(entry.status === 'pending' ? 'Request sent. The manager will approve it after you pay.' : `${formatTaka(entry.amount)} added to your wallet`);
    });
    view.querySelector('#transfer').onsubmit = attempt(async (e) => {
      const { email, amount, note, password } = formData(e.target);
      await api.transfer({ email, amount: Number(amount), note, password });
      await views.wallet(view);
      flash(`Sent ${formatTaka(amount)} to ${email}`);
    });
  },

  async history(view) {
    const filters = { type: '', status: '', from: '', to: '', page: 1 };
    view.innerHTML = `
      <h2>Transaction history</h2>
      <form id="filters" class="row">
        <select name="type"><option value="">All types</option>
          ${['recharge', 'meal', 'guest', 'fest', 'transfer_in', 'transfer_out'].map((t) => `<option value="${t}">${typeLabel(t)}</option>`).join('')}
        </select>
        <select name="status"><option value="">Any status</option><option>completed</option><option>pending</option><option>rejected</option></select>
        <input name="from" type="date"><input name="to" type="date">
        <button>Filter</button>
      </form>
      <div id="out"></div>`;
    const show = async () => {
      const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
      const { items, page, pages } = await api.history(query);
      view.querySelector('#out').innerHTML = `
        <table><thead><tr><th>Time</th><th>Type</th><th>Amount</th><th>Status</th><th>Balance</th><th>Details</th></tr></thead><tbody>
          ${items
            .map(
              (t) => `<tr><td>${new Date(t.createdAt).toLocaleString()}</td><td><span class="tag">${typeLabel(t.type)}</span></td>
                <td>${signed(t)}</td><td class="${t.status === 'rejected' ? 'due' : ''}">${t.status}</td>
                <td>${t.balanceAfter == null ? '' : formatTaka(t.balanceAfter)}</td><td>${esc(t.note ?? t.reference ?? '')}</td></tr>`,
            )
            .join('')}
        </tbody></table>
        ${items.length ? '' : '<p class="hint">Nothing here yet.</p>'}
        <p>${page > 1 ? '<button id="prev">Previous</button>' : ''} Page ${page} of ${pages} ${page < pages ? '<button id="next">Next</button>' : ''}</p>`;
      const go = (delta) =>
        attempt(async () => {
          filters.page += delta;
          await show();
        });
      view.querySelector('#prev') && (view.querySelector('#prev').onclick = go(-1));
      view.querySelector('#next') && (view.querySelector('#next').onclick = go(1));
    };
    view.querySelector('#filters').onsubmit = attempt(async (e) => {
      Object.assign(filters, formData(e.target), { page: 1 });
      await show();
    });
    await show();
  },

  async kitchen(view) {
    const show = async (date) => {
      const k = await api.kitchen(date);
      const row = (label, m) => `<tr><td>${label}</td><td>${m.members}</td><td>${m.guests}</td><td>${m.fest}</td><td><strong>${m.total}</strong></td></tr>`;
      view.querySelector('#out').innerHTML = `
        <table><thead><tr><th>${dayName(k.date)}</th><th>Members</th><th>Guests</th><th>Fest</th><th>Total</th></tr></thead><tbody>
          ${row('Lunch', k.lunch)}${row('Dinner', k.dinner)}
        </tbody></table>`;
    };
    view.innerHTML = `
      <h2>Kitchen count</h2>
      <p class="hint">How many plates to cook, from the tokens sold. Defaults to tomorrow.</p>
      <label>Date <input type="date" id="date" value="${upcomingDays(1)[0]}"></label>
      <div id="out"></div>`;
    view.querySelector('#date').onchange = attempt((e) => show(e.target.value));
    await show(upcomingDays(1)[0]);
  },

  // Who bought which token today (or on another day), newest first.
  async sold(view) {
    const today = toISODate(new Date());
    view.innerHTML = `
      <h2>Today's tokens</h2>
      <p class="hint">Every token bought on the chosen day and who bought it. The "For" column is the day the meal is served.</p>
      <label>Bought on <input type="date" id="date" value="${today}" max="${today}"></label>
      <div id="out"></div>`;
    const show = async (date) => {
      const { count, total, items } = await api.soldTokens(date);
      view.querySelector('#out').innerHTML = `
        <div class="cards">
          <div class="card"><small>Tokens sold</small><strong>${count}</strong></div>
          <div class="card"><small>Taken from wallets</small><strong>${formatTaka(total)}</strong></div>
        </div>
        <table><thead><tr><th>Time</th><th>Member</th><th>Type</th><th>For</th><th>Meals</th><th>Price</th></tr></thead><tbody>
          ${items
            .map(
              (t) => `<tr><td>${new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td>
                <td>${esc(t.name)}<br><small>${esc(t.email)}</small></td><td><span class="tag">${t.kind}</span></td>
                <td>${t.date}</td><td>${mealLabel(t)}</td><td>${formatTaka(t.amount)}</td></tr>`,
            )
            .join('')}
        </tbody></table>
        ${items.length ? '' : '<p class="hint">No tokens bought on this day.</p>'}`;
    };
    view.querySelector('#date').onchange = attempt((e) => show(e.target.value));
    await show(today);
  },

  async approvals(view) {
    const requests = await api.pendingRecharges();
    view.innerHTML = `
      <h2>Offline recharge requests</h2>
      <p class="hint">Approve after the member has paid you in cash.</p>
      <table><thead><tr><th>Member</th><th>Amount</th><th>Note</th><th>Requested</th><th></th></tr></thead><tbody>
        ${requests
          .map(
            (r) => `<tr><td>${esc(r.name)}<br><small>${esc(r.email)}</small></td><td>${formatTaka(r.amount)}</td><td>${esc(r.note ?? '')}</td>
              <td>${new Date(r.createdAt).toLocaleString()}</td>
              <td><button data-id="${r.id}" data-decision="approve">Approve</button> <button class="danger" data-id="${r.id}" data-decision="reject">Reject</button></td></tr>`,
          )
          .join('')}
      </tbody></table>
      ${requests.length ? '' : '<p class="hint">No pending requests.</p>'}`;
    view.querySelectorAll('[data-decision]').forEach((b) => {
      b.onclick = attempt(async () => {
        await api.reviewRecharge(b.dataset.id, b.dataset.decision);
        await views.approvals(view);
        flash(`Request ${b.dataset.decision === 'approve' ? 'approved' : 'rejected'}`);
      });
    });
  },

  async accounts(view) {
    view.innerHTML = `<h2>Monthly accounts</h2>${monthPicker()}<div id="out"></div>`;
    await onMonthChange(view, async () => {
      const [r, members] = await Promise.all([api.report(month), api.members()]);
      view.querySelector('#out').innerHTML = `
        <dl class="summary">
          <dt>Meal tokens</dt><dd>${formatTaka(r.income.regular)}</dd>
          <dt>Guest tokens</dt><dd>${formatTaka(r.income.guest)}</dd>
          <dt>Fest coupons</dt><dd>${formatTaka(r.income.fest)}</dd>
          <dt>Token income</dt><dd>${formatTaka(r.income.total)}</dd>
          <dt>Meals served</dt><dd>${r.meals.lunch} lunch · ${r.meals.dinner} dinner</dd>
          <dt>Market expenses</dt><dd>${formatTaka(r.expenses)}</dd>
          <dt>Surplus</dt><dd class="${r.surplus < 0 ? 'due' : ''}">${formatTaka(r.surplus)}</dd>
          <dt>Held in wallets now</dt><dd>${formatTaka(r.walletHeld)}</dd>
        </dl>
        <h3>Member balances</h3>
        <table><thead><tr><th>Member</th><th>Email</th><th>Role</th><th>Balance</th></tr></thead><tbody>
          ${members.map((m) => `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${m.role}</td><td>${formatTaka(m.balance)}</td></tr>`).join('')}
        </tbody></table>`;
    });
  },

  async manage(view) {
    const [s, fests] = await Promise.all([api.settings(), api.fests()]);
    const num = (name, label) => `<label>${label} <input name="${name}" type="number" min="1" step="1" value="${s[name]}" required></label>`;
    view.innerHTML = `
      <h2>Rates and limits</h2>
      <form id="settings" class="row">
        ${num('mealRate', 'Meal rate (৳)')}${num('guestRate', 'Guest rate (৳)')}${num('guestDailyLimit', 'Guests per day')}${num('minRecharge', 'Min recharge (৳)')}
        <button>Save</button>
      </form>
      <h2>Fests</h2>
      <p class="hint">Coupons go on sale the day before the fest.</p>
      <form id="fest" class="row">
        <input name="name" placeholder="Name (e.g. Pitha Utsob)" required>
        <input name="date" type="date" required>
        <select name="meal"><option value="lunch">Lunch</option><option value="dinner">Dinner</option></select>
        <input name="price" type="number" min="1" step="1" placeholder="Price (৳)" required>
        <button>Create fest</button>
      </form>
      <table><thead><tr><th>Fest</th><th>Date</th><th>Meal</th><th>Price</th></tr></thead><tbody>
        ${fests.map((f) => `<tr><td>${esc(f.name)}</td><td>${f.date}</td><td>${f.meal}</td><td>${formatTaka(f.price)}</td></tr>`).join('')}
      </tbody></table>`;
    view.querySelector('#settings').onsubmit = attempt(async (e) => {
      await api.updateSettings(Object.fromEntries(Object.entries(formData(e.target)).map(([k, v]) => [k, Number(v)])));
      await views.manage(view);
      flash('Settings saved');
    });
    view.querySelector('#fest').onsubmit = attempt(async (e) => {
      const { name, date, meal, price } = formData(e.target);
      await api.createFest({ name, date, meal, price: Number(price) });
      await views.manage(view);
      flash(`Fest "${name}" created`);
    });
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

  const tabs = [['dining', 'Dining'], ['wallet', 'Wallet'], ['history', 'History'], ['notices', 'Notices']];
  if (user.role === 'manager') {
    tabs.push(['kitchen', 'Kitchen'], ['sold', "Today's tokens"], ['approvals', 'Approvals'], ['expenses', 'Expenses'], ['accounts', 'Accounts'], ['manage', 'Manage'], ['activity', 'Activity']);
  }
  if (!tabs.some(([id]) => id === tab)) tab = 'dining';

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
