# Hall Dining Management System

A web app for running a university hall dining (mess). Members turn their daily meals on or off,
the dining manager logs market expenses, and the system splits the month's cost into each
member's bill and tracks who has paid.

## Modules

| Module | What it does |
| --- | --- |
| Users and auth | Register, log in, roles. The first account becomes the manager, the rest are students. |
| Meals | Turn a day's meal on or off. Changes close at 10 PM the night before. |
| Expenses | Manager logs market purchases (date, item, amount). |
| Billing | Meal rate = month's expenses / month's meals. Bill per member, paid and due. |
| Payments | Pay through bKash (adapter, sandbox client) or the manager records cash. |
| Notices | Manager posts notices for all members. |
| Activity log | Manager sees a feed of meals, expenses, payments and notices as they happen. |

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
| `MEAL_CUTOFF_HOURS` | `2` | Hours before midnight when meal changes close |
| `BILLING_STRATEGY` | `per-meal` | `per-meal` or `fixed-plus-meal` |
| `FIXED_CHARGE` | `300` | Fixed charge per member for `fixed-plus-meal` |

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
