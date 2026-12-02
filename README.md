# Hall Dining Management System

A web app for running a university hall dining (mess), modelled on how RUET halls sell meal tokens.
Every member has a prepaid dining wallet. They recharge it (bKash, or cash approved by the manager),
then buy tomorrow's meal tokens from it before the night cutoff. The manager sees how many plates to
cook, approves cash recharges, logs market expenses and checks each month's accounts.

## Modules

| Module | What it does |
| --- | --- |
| Users and auth | Register, log in, roles. The first account becomes the manager, the rest are students. |
| Wallet | Balance, bKash recharge (adapter, sandbox client), offline recharge requests (one per day, manager approves or rejects), send money to another member (password required), paged and filtered history. |
| Tokens | Buy tomorrow's meal token (lunch, dinner or both) or a guest token (daily limit), and fest coupons on the day before a fest. Sales close at 10 PM. |
| Kitchen | Manager sees lunch and dinner counts (members, guests, fest) for any date, and a "Today's tokens" list of every token bought that day and by whom. |
| Settings | Manager sets meal rate, guest rate, guest limit and minimum recharge. |
| Expenses | Manager logs market purchases (date, item, amount). |
| Accounts | Monthly token income vs expenses, surplus, money held in wallets, member balances. |
| Notices | Manager posts notices for all members. |
| Activity log | Manager sees a feed of token sales, recharges, transfers, expenses and notices. |

Money only moves through one ledger function that locks the wallet row, so a balance can never go
negative (also enforced by a database check constraint) and two quick purchases cannot both spend
the same taka.

## Stack

- **Frontend:** vanilla JavaScript with Vite
- **Backend:** Node.js, Express 5
- **Database:** PostgreSQL 16, queries and schema with Drizzle ORM
- **Tests:** Vitest (unit, with mocks), Selenium WebDriver (end to end)
- **Containers:** Docker Compose runs Postgres and one app image that serves both the API and the frontend
- **CI:** GitHub Actions

## Running it

With Docker (everything in containers):

```bash
docker compose up --build
```

Open http://localhost:8080. Register once to create the manager account, then register members.

Postgres runs the Drizzle migration in `backend/drizzle/` the first time its data volume is created.
To start over with an empty database: `docker compose down -v`.
If port 5432 is already taken on your machine, run with `DB_PORT=5433 docker compose up --build`.

### The app image

The `Dockerfile` at the repo root is built to be as small as possible (about 33 MB on disk, 21 MB compressed):

- **One image instead of two:** the API serves the built frontend, so there is no nginx image.
- **No `node_modules`:** esbuild bundles the API and its dependencies into one minified ~1 MB file (`npm run build` in `backend/`).
- **`FROM scratch`:** the runtime has no shell, package manager or busybox. It contains only Alpine's
  Node.js binary, exactly the shared libraries it links against (found with `ldd`), and ICU data
  (so `TZ` and `Intl` work without tzdata).
- **UPX:** the Node binary is packed from 49 MB to 11 MB. The cost is about 0.5 s extra startup.
- **Allowlist `.dockerignore`:** only the files the build copies are sent to Docker.
- Runs as the unprivileged user 65534 (`nobody`), and handles `SIGTERM` so `docker stop` is instant.

Because there is no shell in the image, `docker compose exec app sh` does not work. Debug with
`docker compose logs app`, or run the API locally with `npm run dev`.

For development (hot reload), run only the database in Docker:

```bash
docker compose up -d db
cd backend && npm install && npm run dev      # API on :3000
cd frontend && npm install && npm run dev     # web on :5173, proxies /api to :3000
```

### Without Docker

With a local PostgreSQL (for example `brew install postgresql@18`):

```bash
createdb hall_dining
export DATABASE_URL=postgres://$USER@localhost:5432/hall_dining
cd backend && npm install && npm run db:migrate && npm run dev   # API on :3000
cd frontend && npm install && npm run dev                        # web on :5173
```

`npm run db:migrate` applies the same Drizzle migration that Docker loads on first start.
Do not run it against the Docker database, which already has the tables.

### Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://dining:dining@localhost:5432/hall_dining` | Postgres connection |
| `TOKEN_SECRET` | dev value | Secret for signing login tokens. **Set a long random value outside local development.** |
| `MEAL_CUTOFF_HOURS` | `2` | Hours before midnight when token sales for the next day close (`0` keeps them open until midnight) |

Rates, the guest limit and the minimum recharge are not environment variables; the manager changes
them on the Manage tab.

### Changing the schema

Edit `backend/src/db/schema.js`, then run `npm run db:generate` in `backend/` to create a new migration.

## Tests

```bash
cd backend && npm test          # unit tests
cd backend && npm run coverage  # with coverage report
cd frontend && npm test
cd frontend && npm run e2e      # Selenium; needs `docker compose up` and Chrome
```

Unit tests never touch a real database or network: repositories, the bKash client, `fetch`,
`localStorage` and the clock are all replaced with mocks.

## Git workflow

- `main` only receives merges; work happens on short-lived branches.
- Branch names: `feature/<module>`, `fix/<short-description>`, `ci/<topic>`, `docs/<topic>`.
- Commits follow Conventional Commits: `feat`, `fix`, `test`, `chore`, `ci`, `docs`.
- Tests are committed before the code that makes them pass.

See [docs/design.md](docs/design.md) for the design patterns and [docs/development-notes.md](docs/development-notes.md)
for the merge conflict and bugs found during development.
