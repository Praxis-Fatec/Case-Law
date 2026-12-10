# Stack and deployment

For whoever just joined: what the system is made of, where each part lives in
the repository, and how the pieces are arranged on the server.

The process around all of this — branch, pull request, merge, deploy — is in
[Team process](../team-process.md).

---

## 1. The parts of the system

```mermaid
flowchart LR
    U["Browser"] --> N["nginx<br/>on the VPS"]
    N --> F["Frontend<br/>React, static build"]
    N --> B["Backend<br/>FastAPI"]
    F --> B
    B --> P[("PostgreSQL 17<br/>+ pgvector")]
    L["Pipeline<br/>dlt + SQLMesh"] --> P
```

Three code artefacts and a database:

- **Frontend** — the interface. Compiled to static files and served by an nginx
  inside its own container.
- **Backend** — the API. The only part that talks to the database while the
  system is in use.
- **Pipeline** — the collection load. It runs in batch, off the server, and
  writes to the database. It is not part of what is deployed.
- **PostgreSQL** — with the `pgvector` extension, because searching by meaning
  compares vectors inside the database itself.

---

## 2. The stack

| Part | Language | What it uses | Quality | Tests |
|---|---|---|---|---|
| Backend | Python 3.12 | FastAPI, uvicorn, psycopg 3 with a pool | ruff, mypy | pytest |
| Frontend | TypeScript 5 | React 18, Vite, React Router, Recharts, Phosphor Icons | eslint, prettier, `tsc` | vitest, Testing Library |
| Pipeline | Python 3.12 | dlt for extraction, SQLMesh for transformation | — | pytest |
| Database | — | PostgreSQL 17 with pgvector | — | — |
| Delivery | — | Docker, Docker Compose, GitHub Actions, the `ghcr.io` registry | — | — |
| Network | — | Tailscale, nginx and certbot on the VPS | — | — |

Dependencies worth knowing before you run into them:

| What | What for |
|---|---|
| `argon2-cffi` | Hashing the passwords |
| `pyjwt` | The user's session |
| `playwright` | Renders the exported PDF — which is why CI installs a Chromium |
| `sentence-transformers` and `torch` | Produce the vectors. They sit in an optional group (`embeddings`): whoever does not touch semantic search does not install them |
| `google-adk` | The agent |

The Python package manager is **uv** (`uv sync --locked`, `uv run`); the frontend
one is **npm** (`npm ci`).

---

## 3. Where each thing lives

```
backend/
  app/          the application
    api/        one route per file: decisions, searches, indicators, exports…
    *.sql       the schema: identidade, leitura, qualidade, pesquisa
    main.py     where the routes are mounted
  tests/
  Dockerfile

frontend/
  src/
    api/        the calls to the backend
    pages/      one page per route of the interface
    components/ what is reused across pages
    search/     the search and its filters
    session/    sign-in and session
    tests/
  Dockerfile    built with Vite, served by nginx

pipeline/
  sources/            extraction from each court, with dlt
  transformations/
    models/           the SQLMesh models: raw → treated → core
    audits/           the checks that stop inconsistent data
    seeds/
  tests/

deploy/        docker-compose.dev.yml, docker-compose.prod.yml, release.sh
infra/         nginx (what sits in front) and postgres/init.sql (the extensions)
documentation/
.github/workflows/   ci.yml, deploy-dev.yml, deploy-producao.yml, guard-protected-branches.yml
```

---

## 4. How it is arranged on the VPS

```
                internet
                   │ 443
                   ▼
   ┌───────────────────────────────┐
   │  nginx  (on the VPS itself,   │
   │          outside Docker)      │
   └───┬───────────────────────┬───┘
       │                       │
       │ jurisfonte…           │ dev.jurisfonte…  (password)
       ▼                       ▼
   production, on the      development, on the Raspberry Pi,
   same machine            reached over Tailscale
```

Each environment runs a Compose project with **three containers**:

| Container | Image | Published port | What it is |
|---|---|---|---|
| `postgres` | `pgvector/pgvector:pg17` | none | The database. A `pgdata` volume, and the schema scripts mounted into `docker-entrypoint-initdb.d` |
| `backend` | `ghcr.io/praxis-fatec/case-law-backend` | `8000` | uvicorn. The embedding model comes in through a read-only volume |
| `frontend` | `ghcr.io/praxis-fatec/case-law-frontend` | `8001` → `80` | The static build served by an internal nginx |

Six facts that explain the rest:

**The ports are published on the Tailscale address, not on `0.0.0.0`.**
`BACKEND_BIND` and `FRONTEND_BIND` carry the tailnet address. No container is
reachable from the internet; only the nginx on the VPS, which is what holds a
public address.

**The Raspberry opens no port to the outside.** The nginx on the VPS reaches it
from inside the tailnet.

**The database survives the deploy.** The `pgdata` volume is not recreated —
releasing a new version replaces the application containers, not the data. The
SQL scripts in `docker-entrypoint-initdb.d` only run when the volume is created
for the first time.

**The backend only starts after the database passes its health check.** That is
Compose's `depends_on: condition: service_healthy`.

**The secrets are born on the machine.** On the first deploy, `release.sh` mints
the Postgres password and the `SESSION_SECRET` and writes the `.env` right there.
Neither travels through the repository or the workflow.

**Everything carries `restart: unless-stopped`.** Rebooting the machine brings
the whole stack back up with nobody watching.

---

## 5. What differs between the two environments

| | Development | Production |
|---|---|---|
| Machine | Raspberry Pi | VPS |
| Compose project | `case-law-dev` | `case-law-prod` |
| File | `deploy/docker-compose.dev.yml` | `deploy/docker-compose.prod.yml` |
| Image | the `:dev` tag | the tag of the released commit |
| `ENVIRONMENT` | `development` | `production` |
| Address | `dev.jurisfonte.pedrohenribeiro.com`, behind a password | `jurisfonte.pedrohenribeiro.com` |
| Old images | pruned after the deploy | kept, so a rollback is possible |

Apart from that the two files are identical, deliberately: the development
environment exists to surface at home what would otherwise surface in production.

The API sits under `/api` on the same address as the interface. The browser sees
a single origin and CORS never comes up; the application learns about the prefix
from `ROOT_PATH`, which is what makes Swagger generate the right URLs.

---

## 6. Where you work

| If the task is… | The file is in |
|---|---|
| A new route or a business rule in the API | `backend/app/api/` and `backend/app/` |
| A screen, a chart, a filter | `frontend/src/pages/`, `components/`, `search/` |
| A new court as a source | `pipeline/sources/` |
| A new column or table in the collection | `pipeline/transformations/models/`, with its audit |
| What goes up on the server | `deploy/` |
| nginx, certificates, database extensions | `infra/` |
| CI or deploy | `.github/workflows/` |

---

## 7. The data model

The collection is built in layers: **raw** takes what the court returned
untouched, **treated** cleans and normalises it, and **core** is what the API
reads.

The design of the `core` tables — the fact table, its dimensions and the keys
between them — is in [`case_law.dbml`](../features/case_law.dbml), which opens in
`dbdiagram.io`.
